import { and, asc, eq } from 'drizzle-orm'
import { getCards } from './catalog.js'
import { db } from './db.js'
import { readItems } from './items.js'
import { findPrices } from './prices.js'
import { purchases } from './schema.js'

/*
 * What people paid for their cards, and what they gained or lost since. Purchases do not change how many
 * copies someone has. Someone who has fewer than they bought sold some, and it is not known which:
 * those that are left count at the average of what they paid.
 */

type Purchase = { copies: number; price: number }
const cents = (amount: number) => Math.round(amount * 100) / 100

/** What the bought copies among [quantity] cost, and are worth at [price]; null if there are none or that is unknown. */
export function profitOf(bought: Purchase[], quantity: number, price: number | undefined) {
  const copies = bought.reduce((sum, p) => sum + p.copies, 0)
  const left = Math.min(copies, quantity)
  if (left <= 0 || price === undefined) return null
  const paid = cents((bought.reduce((sum, p) => sum + p.copies * p.price, 0) * left) / copies)
  const worth = cents(left * price)
  return { copies: left, paid, worth, change: cents(worth - paid) }
}

/** Everything a user bought, by card. */
export async function purchasesOf(userId: string) {
  const byCard = new Map<string, Purchase[]>()
  for (const p of await db.select().from(purchases).where(eq(purchases.userId, userId))) {
    byCard.set(p.cardId, [...(byCard.get(p.cardId) ?? []), p])
  }
  return byCard
}

/** The purchases of one card, oldest first, and what they brought. */
export async function cardPurchases(userId: string, cardId: string) {
  const [bought, owned, cards] = await Promise.all([
    db
      .select({ id: purchases.id, copies: purchases.copies, price: purchases.price })
      .from(purchases)
      .where(and(eq(purchases.userId, userId), eq(purchases.cardId, cardId)))
      .orderBy(asc(purchases.id)),
    readItems(userId, 'collection', { keys: [cardId] }),
    getCards([cardId]),
  ])
  const card = cards.get(cardId)
  if (!card) return undefined
  const [price] = bought.length > 0 ? await findPrices(card.game, [{ cardId, name: card.name, foil: false }]) : []
  return { purchases: bought, profit: profitOf(bought, owned.get(cardId)?.quantity ?? 0, price?.amount) }
}

export async function addPurchase(userId: string, cardId: string, { copies, price }: Purchase) {
  await db.insert(purchases).values({ userId, cardId, copies, price: cents(price) })
}

export async function removePurchase(userId: string, id: number) {
  await db.delete(purchases).where(and(eq(purchases.userId, userId), eq(purchases.id, id)))
}
