import { and, desc, eq, gt, inArray, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { db, type Tx } from './db.js'
import { blocks, friendships, listShares, messages, reports, userItems, users } from './schema.js'

/*
 * For people who are bothered by someone. Whoever is blocked is not told: they stop being friends, and
 * a new request of theirs seems to stay unanswered, as a declined one does.
 */

/** Of the messages of a reported person, the last ones go along with the report. */
const KEPT_MESSAGES = 30
/** Reports one person can make in a day. */
const MOST_REPORTS = 20

/** Whether [userId] blocked [otherId]. */
export async function hasBlocked(tx: Tx | typeof db, userId: string, otherId: string) {
  const [row] = await tx.select().from(blocks).where(and(eq(blocks.userId, userId), eq(blocks.blockedId, otherId)))
  return row !== undefined
}

/** SQL for "this user has blocked, or is blocked by, [userId]". */
export const isBlockedFor = (userId: string) => sql`exists (
  select 1 from ${blocks} b where (b.user_id = ${userId} and b.blocked_id = ${users.id}) or (b.user_id = ${users.id} and b.blocked_id = ${userId}))`

async function idOf(username: string) {
  const [user] = await db.select({ id: users.id }).from(users).where(eq(users.username, username.toLowerCase()))
  return user?.id
}

export async function blockedNames(userId: string): Promise<string[]> {
  const blocked = alias(users, 'blocked')
  const rows = await db
    .select({ username: blocked.username })
    .from(blocks)
    .innerJoin(blocked, eq(blocked.id, blocks.blockedId))
    .where(eq(blocks.userId, userId))
    .orderBy(blocked.username)
  return rows.map((r) => r.username)
}

/** False if there is no such person to block. */
export async function block(userId: string, username: string): Promise<boolean> {
  const otherId = await idOf(username)
  if (!otherId || otherId === userId) return false
  const sharedBy = (ownerId: string, viewerId: string) =>
    and(
      eq(listShares.userId, viewerId),
      inArray(
        listShares.listId,
        db.select({ id: userItems.key }).from(userItems).where(and(eq(userItems.userId, ownerId), eq(userItems.kind, 'card_list'))),
      ),
    )
  await db.transaction(async (tx) => {
    // The same lock as addFriend().
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${[userId, otherId].sort().join()}))`)
    await tx.insert(blocks).values({ userId, blockedId: otherId }).onConflictDoNothing()
    const [mine, theirs] = [
      and(eq(friendships.fromId, userId), eq(friendships.toId, otherId)),
      and(eq(friendships.fromId, otherId), eq(friendships.toId, userId)),
    ]
    await tx.update(friendships).set({ state: 'DECLINED' }).where(and(theirs, eq(friendships.state, 'SENT')))
    await tx.delete(friendships).where(or(mine, and(theirs, eq(friendships.state, 'ACCEPTED'))))
    await tx.delete(listShares).where(or(sharedBy(userId, otherId), sharedBy(otherId, userId)))
  })
  return true
}

export async function unblock(userId: string, username: string) {
  const otherId = await idOf(username)
  if (otherId) await db.delete(blocks).where(and(eq(blocks.userId, userId), eq(blocks.blockedId, otherId)))
}

/** Keeps a report about [username], with what they last wrote to the user. */
export async function report(userId: string, username: string, reason: string): Promise<'ok' | 'missing' | 'too many'> {
  const reportedId = await idOf(username)
  if (!reportedId || reportedId === userId) return 'missing'
  const lately = await db.$count(reports, and(eq(reports.reporterId, userId), gt(reports.reportedAt, sql`now() - interval '1 day'`)))
  if (lately >= MOST_REPORTS) return 'too many'
  const written = await db
    .select({ text: messages.text, sentAt: messages.sentAt })
    .from(messages)
    .where(and(eq(messages.fromId, reportedId), eq(messages.toId, userId)))
    .orderBy(desc(messages.id))
    .limit(KEPT_MESSAGES)
  await db.insert(reports).values({ reporterId: userId, reportedId, reason, messages: written.reverse() })
  return 'ok'
}
