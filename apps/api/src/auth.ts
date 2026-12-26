import { and, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { type Context, Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { createRemoteJWKSet, errors, jwtVerify } from 'jose'
import { db } from './db.js'
import { deletedAccounts, listFollows, listShares, userItems, users } from './schema.js'
import { NEW_ACCOUNT_TIER, type Tier } from './tiers.js'

/*
 * People sign in with Clerk, in the browser or in the Android app, which then send its short-lived
 * session token along. Clerk's public keys are enough to check one, so there is no secret here.
 */

/** Clerk's address for this application, which a publishable key is nothing but an encoding of. */
function clerkIssuer(): string {
  const encoded = process.env.CLERK_PUBLISHABLE_KEY?.split('_')[2]
  if (!encoded) throw new Error('CLERK_PUBLISHABLE_KEY is not set')
  return `https://${Buffer.from(encoded, 'base64').toString().replace(/\$$/, '')}`
}

const issuer = clerkIssuer()
const publicKeys = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`))

/** Who a session token belongs to, or nothing if it is not a valid one. */
async function verify(token: string): Promise<{ clerkId: string; username: string } | undefined> {
  try {
    const { payload } = await jwtVerify(token, publicKeys, { issuer, algorithms: ['RS256'], clockTolerance: 5 })
    // The username is a custom claim, set up in Clerk. A pending session still has a step to complete.
    if (!payload.sub || typeof payload.username !== 'string' || payload.sts === 'pending') return undefined
    return { clerkId: payload.sub, username: payload.username.toLowerCase() }
  } catch (err) {
    const keysUnavailable = err instanceof errors.JWKSTimeout || (err as { code?: string }).code === 'ERR_JOSE_GENERIC'
    // Not the fault of the token: whoever gets a 401 for it would be signed out.
    if (keysUnavailable || !(err instanceof errors.JOSEError)) throw err
    return undefined
  }
}

/** Every session token from before this has expired: they are valid for a minute. */
const TOKENS_EXPIRED = sql`now() - interval '2 minutes'`

type User = { id: string; username: string; tier: Tier }

/** The account of a Clerk user. Made on their first visit, and renamed when they are. Nothing if it was just deleted. */
async function accountOf({ clerkId, username }: { clerkId: string; username: string }): Promise<User | undefined> {
  const columns = { id: users.id, username: users.username, tier: users.tier }
  const [known] = await db.select(columns).from(users).where(eq(users.clerkId, clerkId))
  if (known?.username === username) return known
  return db.transaction(async (tx) => {
    // A first visit is several requests at once, and only one of them can make the account.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`account:${username}`}, 0))`)
    const [deleted] = await tx
      .select()
      .from(deletedAccounts)
      .where(and(eq(deletedAccounts.clerkId, clerkId), gt(deletedAccounts.deletedAt, TOKENS_EXPIRED)))
    if (deleted) return undefined
    // Clerk gives a name to one person at a time, so another account with it was renamed since its last visit.
    await tx
      .update(users)
      .set({ username: sql`${users.id}::text` })
      .where(and(eq(users.username, username), or(isNull(users.clerkId), ne(users.clerkId, clerkId))))
    const [user] = await tx
      .insert(users)
      .values({ clerkId, username, tier: NEW_ACCOUNT_TIER })
      .onConflictDoUpdate({ target: users.clerkId, set: { username } })
      .returning(columns)
    return user!
  })
}

/**
 * Deletes everything about the user whose session token came with the request. The web app deletes the
 * account at Clerk right after. False without a valid token; doing it twice does no harm.
 */
export async function deleteUser(c: Context): Promise<boolean> {
  const session = await sessionOf(c)
  if (!session) return false
  await db.transaction(async (tx) => {
    await tx.delete(deletedAccounts).where(lt(deletedAccounts.deletedAt, TOKENS_EXPIRED))
    await tx
      .insert(deletedAccounts)
      .values({ clerkId: session.clerkId })
      .onConflictDoUpdate({ target: deletedAccounts.clerkId, set: { deletedAt: sql`now()` } })
    const [user] = await tx.select({ id: users.id }).from(users).where(eq(users.clerkId, session.clerkId)).for('update')
    if (!user) return
    const lists = tx
      .select({ id: userItems.key })
      .from(userItems)
      .where(and(eq(userItems.userId, user.id), eq(userItems.kind, 'card_list')))
    await tx.delete(listShares).where(inArray(listShares.listId, lists))
    await tx.delete(listFollows).where(inArray(listFollows.listId, lists))
    await tx.delete(users).where(eq(users.id, user.id)) // and with it all that is theirs
  })
  return true
}

export type AuthEnv = { Variables: { user: User } }

/** The Clerk user whose session token came with the request, if there is a valid one. */
export async function sessionOf(c: Context) {
  const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1]
  return token ? verify(token) : undefined
}

/** The user whose session token came with the request, if there is one. */
export async function findUser(c: Context): Promise<User | undefined> {
  const session = await sessionOf(c)
  return session ? accountOf(session) : undefined
}

export const requireUser = createMiddleware<AuthEnv>(async (c, next) => {
  const user = await findUser(c)
  if (!user) return c.json({ error: 'Please sign in again.' }, 401)
  c.set('user', user)
  return next()
})

/** Version 1.10.1 and older of the Android app sign in with a password here. They show this message. */
export const auth = new Hono().on('POST', ['/login', '/register'], (c) =>
  c.json({ error: 'You now sign in with Google, Discord or Microsoft. Update the app to do so; your cards stay.' }, 410),
)
