import { and, desc, eq, gt, lt, sql } from 'drizzle-orm'
import { db } from './db.js'
import { chatReads, friendships, messages, users } from './schema.js'

/*
 * Messages between friends. They stay until their writer deletes them or either account is deleted;
 * people who are no longer friends cannot write to each other, or see what they wrote.
 */

export const LONGEST_MESSAGE = 2000
const PAGE = 50
/** Messages a person can send in a minute. */
const MOST_SENT = 30

type Row = typeof messages.$inferSelect

const between = (a: string, b: string) => {
  const [first, second] = [a, b].sort()
  return sql`least(${messages.fromId}, ${messages.toId}) = ${first} and greatest(${messages.fromId}, ${messages.toId}) = ${second}`
}

const shown = ({ id, fromId, text, sentAt }: Row, userId: string) => ({ id, mine: fromId === userId, text, sentAt })

/** The latest messages with [friendId], or those before the one with id [before]; oldest first. */
export async function readMessages(userId: string, friendId: string, before?: number) {
  const rows = await db
    .select()
    .from(messages)
    .where(and(between(userId, friendId), before ? lt(messages.id, before) : undefined))
    .orderBy(desc(messages.id))
    .limit(PAGE + 1)
  return {
    messages: rows.slice(0, PAGE).reverse().map((row) => shown(row, userId)),
    /** Whether there are older ones. */
    more: rows.length > PAGE,
  }
}

export async function sendMessage(userId: string, friendId: string, text: string) {
  const lately = await db.$count(messages, and(eq(messages.fromId, userId), gt(messages.sentAt, Date.now() - 60_000)))
  if (lately >= MOST_SENT) return undefined
  const [row] = await db.insert(messages).values({ fromId: userId, toId: friendId, text, sentAt: Date.now() }).returning()
  return shown(row!, userId)
}

/** Deletes a message the user wrote, for both. */
export async function deleteMessage(userId: string, id: number) {
  await db.delete(messages).where(and(eq(messages.id, id), eq(messages.fromId, userId)))
}

/** Remembers that the user has seen what [friendId] wrote, up to the message with id [last]. */
export async function markRead(userId: string, friendId: string, last: number) {
  await db
    .insert(chatReads)
    .values({ userId, friendId, last })
    .onConflictDoUpdate({ target: [chatReads.userId, chatReads.friendId], set: { last: sql`greatest(${chatReads.last}, ${last})` } })
}

/** With whom the user has written: the last message and how many are unread, the latest first. */
export async function chatsOf(userId: string) {
  const { rows } = await db.execute<{ name: string; id: number; text: string; mine: boolean; sentAt: string; unread: number }>(sql`
    select u.username as name, m.id, m.text, m.from_id = ${userId} as mine, m.sent_at as "sentAt",
      (select count(*)::int from ${messages} n
        where n.from_id = f.id and n.to_id = ${userId}
          and n.id > coalesce((select last from ${chatReads} r where r.user_id = ${userId} and r.friend_id = f.id), 0)) as unread
    from (
      select case when from_id = ${userId} then to_id else from_id end as id
      from ${friendships} where state = 'ACCEPTED' and (from_id = ${userId} or to_id = ${userId})
    ) f
    join ${users} u on u.id = f.id
    cross join lateral (
      select * from ${messages} l
      where least(l.from_id, l.to_id) = least(f.id, ${userId}::uuid) and greatest(l.from_id, l.to_id) = greatest(f.id, ${userId}::uuid)
      order by l.id desc limit 1
    ) m
    order by m.id desc`)
  return rows.map(({ id: _, ...chat }) => ({ ...chat, sentAt: Number(chat.sentAt) }))
}
