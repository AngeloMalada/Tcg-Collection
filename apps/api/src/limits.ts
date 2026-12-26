import { createHash } from 'node:crypto'
import { lt, sql } from 'drizzle-orm'
import type { Context } from 'hono'
import { createMiddleware } from 'hono/factory'
import { sessionOf } from './auth.js'
import { db } from './db.js'
import { rateLimits } from './schema.js'

/*
 * Keeps one person or program from using up the server, or the card databases behind it. Counted in the
 * database, because requests are spread over servers that share nothing else. Answers that come from
 * Vercel's CDN do not count.
 */

const thisMinute = () => Math.floor(Date.now() / 60_000)

/** Vercel sets this header itself, so nobody can pretend to be someone else. Missing when run locally. */
function addressOf(c: Context): string | undefined {
  const ip = c.req.header('x-real-ip')
  if (!ip?.includes(':')) return ip
  // One IPv6 connection has at least all addresses that start with the same four groups.
  const [head, tail] = ip.split('::') as [string, string?]
  const groups = head.split(':')
  const missing = tail === undefined ? 0 : 8 - groups.length - tail.split(':').length
  return [...groups, ...Array<string>(Math.max(0, missing)).fill('0'), ...(tail?.split(':') ?? [])].slice(0, 4).map((g) => g || '0').join(':')
}

/** Whoever is signed in counts by account: the web app asks for all its visitors from the same addresses. */
async function visitorOf(c: Context): Promise<string | undefined> {
  const session = c.req.header('Authorization') ? await sessionOf(c) : undefined
  const visitor = session?.clerkId ?? addressOf(c)
  return visitor && createHash('sha256').update(visitor).digest('base64url')
}

async function count(key: string): Promise<number> {
  const minute = thisMinute()
  const [row] = await db
    .insert(rateLimits)
    .values({ key, minute, requests: 1 })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: { minute, requests: sql`case when ${rateLimits.minute} = ${minute} then ${rateLimits.requests} + 1 else 1 end` },
    })
    .returning({ requests: rateLimits.requests })
  return row!.requests
}

/** Answers 429 to whoever asks for more than [most] of what is called [name] in a minute. */
export const limit = (name: string, most: number) =>
  createMiddleware(async (c, next) => {
    const visitor = await visitorOf(c)
    // Better no limit than no answer.
    const requests = visitor ? await count(`${name}:${visitor}`).catch((err) => (console.error('Rate limit:', err), 0)) : 0
    if (requests > most) return c.json({ error: 'That was a lot at once. Please wait a minute.' }, 429, { 'Retry-After': '60' })
    return next()
  })

export const forgetLimits = () => db.delete(rateLimits).where(lt(rateLimits.minute, thisMinute() - 1))
