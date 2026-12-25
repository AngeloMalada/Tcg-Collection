import { and, asc, eq, gt, max, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { alertNews } from './alerts.js'
import { db } from './db.js'
import { type Notification, notify } from './push.js'
import { chatReads, friendships, messages, priceAlerts, users } from './schema.js'

/*
 * What people are notified of besides prices, and all of it for the Android app, which cannot be sent a
 * push message: it asks now and then for what is new since it asked before.
 */

const SHORT = 200
const shorten = (text: string) => (text.length > SHORT ? `${text.slice(0, SHORT)}…` : text)
const chatUrl = (name: string) => `/app/yugioh/friends/${encodeURIComponent(name)}/chat`

/** Notifications with the same tag take each other's place. */
const aboutMessages = (from: string, texts: string[]): Notification => ({
  title: texts.length === 1 ? from : `${from} (${texts.length} messages)`,
  body: shorten(texts.at(-1)!),
  url: chatUrl(from),
  tag: `chat:${from}`,
})
const aboutFriend = (name: string, state: 'sent' | 'friends'): Notification => ({
  title: state === 'friends' ? `${name} is your friend now` : `${name} wants to be your friend`,
  body: state === 'friends' ? 'See which cards you could trade.' : 'Open the app to accept or decline.',
  url: '/app/yugioh/friends',
  tag: `friend:${name}`,
})

export const tellOfMessage = (userId: string, from: string, text: string) => notify(userId, aboutMessages(from, [text]))
export const tellOfFriend = (userId: string, name: string, state: 'sent' | 'friends') => notify(userId, aboutFriend(name, state))

/** The last alert, message and change among friends that somebody knows of. */
type Seen = { alert: number; message: number; friend: number }
const cursorOf = ({ alert, message, friend }: Seen) => [alert, message, friend].join('.')
export const CURSOR = /^\d{1,10}\.\d{1,10}\.\d{1,15}$/
function parseCursor(cursor: string): Seen {
  const [alert, message, friend] = cursor.split('.').map(Number)
  return { alert: alert!, message: message!, friend: friend! }
}

async function latest(userId: string): Promise<Seen> {
  const [[alert], [message], [friend]] = await Promise.all([
    db.select({ id: max(priceAlerts.id) }).from(priceAlerts).where(eq(priceAlerts.userId, userId)),
    db.select({ id: max(messages.id) }).from(messages).where(eq(messages.toId, userId)),
    db.select({ at: max(friendships.changedAt) }).from(friendships).where(or(eq(friendships.fromId, userId), eq(friendships.toId, userId))),
  ])
  return { alert: alert?.id ?? 0, message: message?.id ?? 0, friend: friend?.at ?? 0 }
}

/** The notifications since [cursor], which came with the answer before; without one there are none yet. */
export async function news(userId: string, cursor?: string): Promise<{ cursor: string; notifications: Notification[] }> {
  if (!cursor) return { cursor: cursorOf(await latest(userId)), notifications: [] }
  const seen = parseCursor(cursor)
  const [alerts, unread, changes] = await Promise.all([alertNews(userId, seen.alert), unreadSince(userId, seen.message), friendsSince(userId, seen.friend)])
  const bySender = Map.groupBy(unread, (m) => m.from)
  return {
    cursor: cursorOf({
      alert: alerts.last,
      message: Math.max(seen.message, ...unread.map((m) => m.id)),
      friend: Math.max(seen.friend, ...changes.map((c) => c.at)),
    }),
    notifications: [
      ...(alerts.notification ? [alerts.notification] : []),
      ...changes.map((c) => aboutFriend(c.name, c.state)),
      ...[...bySender].map(([from, sent]) => aboutMessages(from, sent.map((m) => m.text))),
    ],
  }
}

/** Unread messages after [id] from friends. */
const unreadSince = (userId: string, id: number) =>
  db
    .select({ id: messages.id, from: users.username, text: messages.text })
    .from(messages)
    .innerJoin(users, eq(users.id, messages.fromId))
    .innerJoin(
      friendships,
      and(
        eq(friendships.state, 'ACCEPTED'),
        or(
          and(eq(friendships.fromId, messages.fromId), eq(friendships.toId, messages.toId)),
          and(eq(friendships.fromId, messages.toId), eq(friendships.toId, messages.fromId)),
        ),
      ),
    )
    .leftJoin(chatReads, and(eq(chatReads.userId, messages.toId), eq(chatReads.friendId, messages.fromId)))
    .where(and(eq(messages.toId, userId), gt(messages.id, id), sql`${messages.id} > coalesce(${chatReads.last}, 0)`))
    .orderBy(asc(messages.id))
    .limit(500)

/** Who asked the user to be friends after the time [at], and who accepted. */
async function friendsSince(userId: string, at: number) {
  const [asker, asked] = [alias(users, 'asker'), alias(users, 'asked')]
  const rows = await db
    .select({ state: friendships.state, at: friendships.changedAt, from: asker.username, to: asked.username })
    .from(friendships)
    .innerJoin(asker, eq(asker.id, friendships.fromId))
    .innerJoin(asked, eq(asked.id, friendships.toId))
    .where(
      and(
        gt(friendships.changedAt, at),
        or(
          and(eq(friendships.toId, userId), eq(friendships.state, 'SENT')),
          and(eq(friendships.fromId, userId), eq(friendships.state, 'ACCEPTED')),
        ),
      ),
    )
    .limit(20)
  return rows.map((r) => (r.state === 'SENT' ? { at: r.at, name: r.from, state: 'sent' as const } : { at: r.at, name: r.to, state: 'friends' as const }))
}
