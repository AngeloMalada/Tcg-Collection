import { and, asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { editCopies } from './copies.js'
import { db } from './db.js'
import { mutateItems } from './items.js'
import { briefCardsById } from './lists.js'
import { findPrices } from './prices.js'
import { binders, copies, type Game } from './schema.js'

/** Named binders and boxes, so that people know where each card is. The cards in them are in `copies`. */

export const binderSettings = z.object({
  name: z.string().trim().min(1, 'Give it a name.').max(60, 'Names have at most 60 characters.'),
  kind: z.enum(['BINDER', 'BOX']),
})
const MOST = 200

/** The user's binders by name, with how many copies are in each and what those of [game] are worth. */
export async function bindersOf(userId: string, game: Game) {
  const [own, inside] = await Promise.all([
    db.select().from(binders).where(eq(binders.userId, userId)).orderBy(asc(binders.name), asc(binders.createdAt)),
    db.select().from(copies).where(eq(copies.userId, userId)),
  ])
  const kept = inside.filter((c) => c.binderId !== null)
  const cards = await briefCardsById(userId, [...new Set(kept.map((c) => c.cardId))])
  const ofGame = kept.filter((c) => cards.get(c.cardId)?.game === game)
  const prices = await findPrices(game, ofGame.map(({ cardId, foil }) => ({ cardId, foil, name: cards.get(cardId)!.name })))
  return own.map(({ id, name, kind }) => {
    const here = ofGame.flatMap((copy, i) => (copy.binderId === id ? [{ copy, price: prices[i] }] : []))
    return {
      id,
      name,
      kind,
      /** Of this game. */
      copies: here.reduce((sum, { copy }) => sum + copy.quantity, 0),
      worth: Math.round(here.reduce((sum, { copy, price }) => sum + copy.quantity * (price?.amount ?? 0), 0) * 100) / 100,
      /** Of the other one, which would otherwise seem to be gone. */
      others: kept.reduce((sum, c) => (c.binderId === id ? sum + c.quantity : sum), 0) - here.reduce((sum, { copy }) => sum + copy.quantity, 0),
      imageUrl: here.map(({ copy }) => cards.get(copy.cardId)?.imageUrl).find(Boolean) ?? null,
    }
  })
}

type Settings = z.infer<typeof binderSettings>

/** False if the user has too many already. */
export async function addBinder(userId: string, id: string, settings: Settings): Promise<boolean> {
  if ((await db.$count(binders, eq(binders.userId, userId))) >= MOST) return false
  await db.insert(binders).values({ id, userId, ...settings }).onConflictDoNothing()
  return true
}

/** False if the user has no such binder. */
export async function changeBinder(userId: string, id: string, settings: Partial<Settings>): Promise<boolean> {
  if (Object.keys(settings).length === 0) return true
  const { rowCount } = await db.update(binders).set(settings).where(and(eq(binders.id, id), eq(binders.userId, userId)))
  return rowCount === 1
}

/** Deletes a binder. The cards in it stay in the collection. */
export async function deleteBinder(userId: string, id: string) {
  await mutateItems(userId, async (tx) => {
    const inside = await tx.selectDistinct({ cardId: copies.cardId }).from(copies).where(and(eq(copies.userId, userId), eq(copies.binderId, id)))
    if (inside.length > 0) {
      await editCopies(tx, userId, inside.map((c) => c.cardId), (groups) => groups.map((g) => (g.binderId === id ? { ...g, binderId: null } : g)))
    }
    await tx.delete(binders).where(and(eq(binders.id, id), eq(binders.userId, userId)))
    return []
  })
}
