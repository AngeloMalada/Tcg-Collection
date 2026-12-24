import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { eq, sql } from 'drizzle-orm'
import { type Context, Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { z } from 'zod'
import { db } from './db.js'
import { sessions, users } from './schema.js'
import { validate } from './validate.js'

/*
 * Deliberately small: a username and password buy an opaque bearer token that lasts until the
 * user signs out. Passwords are stored as salted scrypt hashes, tokens as SHA-256 hashes.
 */

const MAX_FAILED_LOGINS = 10
const LOCK_MINUTES = 15

const scryptAsync = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16)
  const hash = await scryptAsync(password, salt, 32)
  return `${salt.toString('base64')}:${hash.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(':').map((part) => Buffer.from(part, 'base64'))
  return timingSafeEqual(await scryptAsync(password, salt!, 32), hash!)
}

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex')

async function createSession(userId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url')
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId })
  return token
}

export type AuthEnv = { Variables: { user: { id: string; username: string }; tokenHash: string } }

/** The user whose session token came with the request, if there is one. */
export async function findUser(c: Context) {
  const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1]
  if (!token) return undefined
  const tokenHash = hashToken(token)
  const [user] = await db
    .select({ id: users.id, username: users.username })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.tokenHash, tokenHash))
  return user && { user, tokenHash }
}

export const requireUser = createMiddleware<AuthEnv>(async (c, next) => {
  const session = await findUser(c)
  if (!session) return c.json({ error: 'Please sign in again.' }, 401)
  c.set('user', session.user)
  c.set('tokenHash', session.tokenHash)
  return next()
})

const username = z.string().trim().toLowerCase()
const registration = z.object({
  username: username.regex(/^[a-z0-9_.-]{3,32}$/, 'Usernames are 3–32 letters, digits, dots, dashes or underscores.'),
  password: z.string().min(8, 'Passwords need at least 8 characters.').max(200),
})
const credentials = z.object({ username: username.max(100), password: z.string().max(200) })

export const auth = new Hono<AuthEnv>()
  .post('/register', validate('json', registration), async (c) => {
    const { username, password } = c.req.valid('json')
    const [user] = await db
      .insert(users)
      .values({ username, passwordHash: await hashPassword(password) })
      .onConflictDoNothing()
      .returning({ id: users.id })
    if (!user) return c.json({ error: 'That username is taken.' }, 409)
    return c.json({ token: await createSession(user.id), user: { id: user.id, username } }, 201)
  })
  .post('/login', validate('json', credentials), async (c) => {
    const { username, password } = c.req.valid('json')
    const [user] = await db.select().from(users).where(eq(users.username, username))
    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      return c.json({ error: `Too many attempts. Try again in ${LOCK_MINUTES} minutes.` }, 429)
    }
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      if (user) {
        const limitReached = sql`${users.failedLogins} + 1 >= ${MAX_FAILED_LOGINS}`
        await db
          .update(users)
          .set({
            failedLogins: sql`case when ${limitReached} then 0 else ${users.failedLogins} + 1 end`,
            lockedUntil: sql`case when ${limitReached} then now() + make_interval(mins => ${LOCK_MINUTES}) end`,
          })
          .where(eq(users.id, user.id))
      }
      return c.json({ error: 'Wrong username or password.' }, 401)
    }
    if (user.failedLogins > 0) {
      await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, user.id))
    }
    return c.json({ token: await createSession(user.id), user: { id: user.id, username } }, 200)
  })
  .post('/logout', requireUser, async (c) => {
    await db.delete(sessions).where(eq(sessions.tokenHash, c.get('tokenHash')))
    return c.json({ ok: true }, 200)
  })
