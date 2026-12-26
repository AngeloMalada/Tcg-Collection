import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { hasBlocked } from './blocks.js'
import { db } from './db.js'
import { publicDecks } from './decks.js'
import { publicListsOf } from './lists.js'
import { users } from './schema.js'

/** A page somebody can share, with their public lists and decks. Nobody has one until they turn it on. */

export const profileSettings = z.object({
  public: z.boolean(),
  about: z.string().trim().max(300, 'Write at most 300 characters.'),
})

export async function profileSettingsOf(userId: string) {
  const [row] = await db.select({ public: users.publicProfile, about: users.about }).from(users).where(eq(users.id, userId))
  return row!
}

export async function setProfile(userId: string, settings: z.infer<typeof profileSettings>) {
  await db.update(users).set({ publicProfile: settings.public, about: settings.about }).where(eq(users.id, userId))
}

/** Null if there is no such person or their page is off; which of the two is not told. */
export async function profileOf(username: string, viewerId?: string) {
  const [user] = await db.select().from(users).where(eq(users.username, username.toLowerCase()))
  if (!user) return null
  const mine = user.id === viewerId
  if (!user.publicProfile && !mine) return null
  if (viewerId && !mine && ((await hasBlocked(db, user.id, viewerId)) || (await hasBlocked(db, viewerId, user.id)))) return null
  const [lists, decks] = await Promise.all([publicListsOf(user), publicDecks(user)])
  return { username: user.username, about: user.about, public: user.publicProfile, mine, lists, decks }
}
