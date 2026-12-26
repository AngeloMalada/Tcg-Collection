import { and, eq, inArray, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { blockedNames, hasBlocked } from './blocks.js'
import { db } from './db.js'
import { friendTag } from './news.js'
import { forgetTag } from './notifications.js'
import { friendships, users } from './schema.js'

/*
 * Friends: one asks, the other accepts. Whoever declines is not asked by the same person again, and
 * that person is not told: to them the request stays unanswered.
 */

type User = { id: string; username: string }

/** Requests one person can leave unanswered at a time, so that nobody asks everyone. */
const MOST_SENT = 100

const asker = alias(users, 'asker')
const asked = alias(users, 'asked')

const between = (a: string, b: string) =>
  or(
    and(eq(friendships.fromId, a), eq(friendships.toId, b)),
    and(eq(friendships.fromId, b), eq(friendships.toId, a)),
  )

async function findByName(username: string): Promise<User | undefined> {
  const [user] = await db.select({ id: users.id, username: users.username }).from(users).where(eq(users.username, username.toLowerCase()))
  return user
}

/** The usernames of the user's friends, of people with an unanswered request to or from the user, and of those they blocked. */
export async function friendsOf(userId: string) {
  const [blocked, rows] = await Promise.all([blockedNames(userId), db
    .select({ fromId: friendships.fromId, state: friendships.state, from: asker.username, to: asked.username })
    .from(friendships)
    .innerJoin(asker, eq(asker.id, friendships.fromId))
    .innerJoin(asked, eq(asked.id, friendships.toId))
    .where(or(eq(friendships.fromId, userId), eq(friendships.toId, userId)))])
  const names = (of: typeof rows) => of.map((r) => (r.fromId === userId ? r.to : r.from)).sort((a, b) => a.localeCompare(b))
  return {
    friends: names(rows.filter((r) => r.state === 'ACCEPTED')),
    received: names(rows.filter((r) => r.state === 'SENT' && r.fromId !== userId)),
    sent: names(rows.filter((r) => (r.state === 'SENT' || r.state === 'DECLINED') && r.fromId === userId)),
    blocked,
  }
}

/** The user called [username] if they are a friend of [userId]. */
export async function findFriend(userId: string, username: string): Promise<User | undefined> {
  const friend = await findByName(username)
  if (!friend) return undefined
  const [row] = await db.select().from(friendships).where(between(userId, friend.id))
  return row?.state === 'ACCEPTED' ? friend : undefined
}

/** Asks [username] to be a friend, or accepts their request. [tell] is whoever should hear of it. */
export async function addFriend(
  userId: string,
  username: string,
): Promise<{ state: 'sent' | 'friends'; username: string; tell?: string } | 'missing' | 'self' | 'blocked' | 'too many'> {
  const other = await findByName(username)
  if (!other) return 'missing'
  if (other.id === userId) return 'self'
  const result = (state: 'sent' | 'friends', isNews: boolean) => ({ state, username: other.username, tell: isNews ? other.id : undefined })
  return db.transaction(async (tx) => {
    // Two people who ask each other at the same moment take turns.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${[userId, other.id].sort().join()}))`)
    if (await hasBlocked(tx, userId, other.id)) return 'blocked'
    const isUnwanted = await hasBlocked(tx, other.id, userId)
    const [row] = await tx.select().from(friendships).where(between(userId, other.id))
    if (!row) {
      const waiting = await tx.$count(friendships, and(eq(friendships.fromId, userId), inArray(friendships.state, ['SENT', 'DECLINED'])))
      if (waiting >= MOST_SENT) return 'too many'
      await tx.insert(friendships).values({ fromId: userId, toId: other.id, state: isUnwanted ? 'DECLINED' : 'SENT', changedAt: Date.now() })
      return result('sent', !isUnwanted)
    }
    if (row.state === 'ACCEPTED') return result('friends', false)
    if (row.fromId === userId) {
      if (row.state === 'WITHDRAWN') await tx.update(friendships).set({ state: 'DECLINED' }).where(between(userId, other.id))
      return result('sent', false)
    }
    if (row.state === 'WITHDRAWN' || isUnwanted) {
      // Nothing to accept any more, so this is a request of its own.
      await tx.update(friendships).set({ fromId: userId, toId: other.id, state: isUnwanted ? 'DECLINED' : 'SENT', changedAt: Date.now() }).where(between(userId, other.id))
      return result('sent', !isUnwanted)
    }
    await tx.update(friendships).set({ state: 'ACCEPTED', changedAt: Date.now() }).where(between(userId, other.id))
    return result('friends', true)
  })
}

/** Ends a friendship, declines a request, or takes one back. */
export async function removeFriend({ id: userId, username: ownName }: User, username: string) {
  const other = await findByName(username)
  if (!other) return
  await Promise.all([forgetTag(userId, friendTag(other.username)), forgetTag(other.id, friendTag(ownName))])
  const sent = and(eq(friendships.fromId, userId), eq(friendships.toId, other.id))
  const received = and(eq(friendships.fromId, other.id), eq(friendships.toId, userId))
  await db.transaction(async (tx) => {
    await tx.delete(friendships).where(and(between(userId, other.id), eq(friendships.state, 'ACCEPTED')))
    await tx.delete(friendships).where(and(sent, eq(friendships.state, 'SENT')))
    await tx.update(friendships).set({ state: 'WITHDRAWN' }).where(and(sent, eq(friendships.state, 'DECLINED')))
    await tx.update(friendships).set({ state: 'DECLINED' }).where(and(received, eq(friendships.state, 'SENT')))
  })
}
