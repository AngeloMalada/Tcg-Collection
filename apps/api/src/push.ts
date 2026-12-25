import { and, eq } from 'drizzle-orm'
import * as webpush from 'web-push'
import { z } from 'zod'
import { db } from './db.js'
import { pushSubscriptions, serverKeys } from './schema.js'

/*
 * Notifications in browsers, and in the web app on a home screen. The browser's maker delivers them,
 * and cannot read them. The Android app asks for its news instead (GET /v1/me/alerts/news).
 */

/** The only servers messages are sent to: those of Chrome and Edge, Firefox, Safari, and Edge on Windows. */
const DELIVERERS = /^https:\/\/(?:fcm\.googleapis\.com|[\w.-]+\.push\.services\.mozilla\.com|[\w.-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)\//

export const pushTarget = z.object({
  endpoint: z.string().max(2000).regex(DELIVERERS, 'This browser cannot get notifications from us.'),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
})

export type Notification = { title: string; body: string; url: string; /** A newer notification takes the place of one with the same tag. */ tag: string }

type Keys = { publicKey: string; privateKey: string }

/** The pair that shows deliverers all messages are from the same sender. Made when it is first needed. */
async function pushKeys(): Promise<Keys> {
  const find = async () => (await db.select().from(serverKeys).where(eq(serverKeys.name, 'push')))[0]?.data as Keys | undefined
  const known = await find()
  if (known) return known
  await db.insert(serverKeys).values({ name: 'push', data: webpush.generateVAPIDKeys() }).onConflictDoNothing()
  return (await find())!
}

export const publicPushKey = async () => (await pushKeys()).publicKey

export async function subscribe(userId: string, { endpoint, keys }: z.infer<typeof pushTarget>) {
  const target = { userId, ...keys }
  // Whoever signed in last in a browser gets its notifications.
  await db.insert(pushSubscriptions).values({ endpoint, ...target }).onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: target })
}

export async function unsubscribe(userId: string, endpoint: string) {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, endpoint), eq(pushSubscriptions.userId, userId)))
}

/** Shows [message] in all of the user's browsers. */
export async function notify(userId: string, message: Notification) {
  const targets = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId))
  if (targets.length === 0) return
  const vapidDetails = { subject: 'https://tcg-collection-web.vercel.app', ...(await pushKeys()) }
  await Promise.all(
    targets.map(({ endpoint, p256dh, auth }) =>
      webpush
        .sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), { vapidDetails, TTL: 24 * 3600, timeout: 10_000 })
        .catch(async (err: unknown) => {
          const status = (err as { statusCode?: number }).statusCode
          // The browser does not want them any more.
          if (status === 404 || status === 410) await unsubscribe(userId, endpoint)
          else console.error('Push:', status ?? err)
        }),
    ),
  )
}
