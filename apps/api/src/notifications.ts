import { and, desc, eq, inArray, lt } from 'drizzle-orm'
import { db } from './db.js'
import { type Notification, pushTo } from './push.js'
import { notifications } from './schema.js'

/*
 * Everything somebody is told goes on the list behind the bell, and to the browsers that show
 * notifications. The Android app shows the same list, and asks for what is new by itself (news.ts).
 */

const SHOWN = 100
const KEPT_MS = 90 * 24 * 3600_000

/** Notes [message] for the user and shows it in their browsers. A new one takes the place of an unseen one with the same tag. */
export async function notify(userId: string, message: Notification) {
  await db.transaction(async (tx) => {
    await tx.delete(notifications).where(and(eq(notifications.userId, userId), eq(notifications.tag, message.tag), eq(notifications.seen, false)))
    await tx.insert(notifications).values({ userId, ...message, sentAt: Date.now() })
  })
  await pushTo(userId, message)
}

/** The latest first. */
export async function notificationsOf(userId: string) {
  const [rows, unseen] = await Promise.all([
    db.select().from(notifications).where(eq(notifications.userId, userId)).orderBy(desc(notifications.id)).limit(SHOWN),
    countUnseen(userId),
  ])
  return { notifications: rows.map(({ userId: _, ...shown }) => shown), unseen }
}

export const countUnseen = (userId: string) => db.$count(notifications, and(eq(notifications.userId, userId), eq(notifications.seen, false)))

/** Marks the notifications up to the one with id [last] as seen. */
export async function markSeen(userId: string, last: number) {
  await db
    .update(notifications)
    .set({ seen: true })
    .where(and(eq(notifications.userId, userId), eq(notifications.seen, false), lt(notifications.id, last + 1)))
}

/** Whoever saw what a notification is about need not be told any more. */
export async function markTagSeen(userId: string, tag: string) {
  await db.update(notifications).set({ seen: true }).where(and(eq(notifications.userId, userId), eq(notifications.tag, tag), eq(notifications.seen, false)))
}

/** Takes back what was told about something that is over, such as a withdrawn request. */
export async function forgetTag(userId: string, tag: string) {
  await db.delete(notifications).where(and(eq(notifications.userId, userId), eq(notifications.tag, tag)))
}

export async function clearNotifications(userId: string, ids?: number[]) {
  await db.delete(notifications).where(and(eq(notifications.userId, userId), ids ? inArray(notifications.id, ids) : undefined))
}

export const forgetNotifications = () => db.delete(notifications).where(lt(notifications.sentAt, Date.now() - KEPT_MS))
