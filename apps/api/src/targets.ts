import { and, desc, eq, isNull } from 'drizzle-orm'
import { z } from 'zod'
import { getCards } from './catalog.js'
import { db } from './db.js'
import { briefCardsById } from './lists.js'
import { notify } from './notifications.js'
import { dayOf } from './portfolio.js'
import { findPrices, findSettledPrices } from './prices.js'
import { type Game, priceTargets } from './schema.js'

/** Prices people wait for: they are told once a card costs that much, or as little. */

export const priceTarget = z.object({
  foil: z.boolean().default(false),
  direction: z.enum(['BELOW', 'ABOVE']),
  price: z.number().min(0.01, 'Enter at least €0.01.').max(1_000_000, 'That price is too high.'),
})
const MOST = 500
type Target = typeof priceTargets.$inferSelect

const isReached = ({ direction, price }: Pick<Target, 'direction' | 'price'>, now: number) => (direction === 'BELOW' ? now <= price : now >= price)
const euros = (amount: number) => `€${amount.toFixed(2)}`

/** The targets of a user, for one card or all of a game, the newest first, with what the cards cost now. */
export async function targetsOf(userId: string, { game, cardId }: { game?: Game; cardId?: string }) {
  const rows = await db
    .select()
    .from(priceTargets)
    .where(and(eq(priceTargets.userId, userId), game ? eq(priceTargets.game, game) : undefined, cardId ? eq(priceTargets.cardId, cardId) : undefined))
    .orderBy(desc(priceTargets.id))
  const cards = await briefCardsById(userId, [...new Set(rows.map((r) => r.cardId))])
  const prices = new Map<number, number>()
  for (const [of, targets] of Map.groupBy(rows, (r) => r.game)) {
    const found = await findPrices(of, targets.map(({ cardId, foil }) => ({ cardId, foil, name: cards.get(cardId)?.name ?? '' })))
    targets.forEach((t, i) => found[i] && prices.set(t.id, found[i].amount))
  }
  return rows.flatMap(({ userId: _, ...target }) => {
    const card = cards.get(target.cardId)
    return card ? [{ ...target, cardName: card.name, imageUrl: card.imageUrl, collectorNumber: card.collectorNumber, now: prices.get(target.id) ?? null }] : []
  })
}

/** Starts to wait for a price. Says if the card costs that already, and then does not wait. */
export async function addTarget(userId: string, cardId: string, target: z.infer<typeof priceTarget>): Promise<'ok' | 'missing' | 'too many' | { now: number }> {
  const card = (await getCards([cardId])).get(cardId)
  if (!card) return 'missing'
  if ((await db.$count(priceTargets, eq(priceTargets.userId, userId))) >= MOST) return 'too many'
  const [price] = await findSettledPrices(card.game, [{ cardId, name: card.name, foil: target.foil }])
  if (price && isReached(target, price.amount)) return { now: price.amount }
  const same = and(eq(priceTargets.userId, userId), eq(priceTargets.cardId, cardId), eq(priceTargets.foil, target.foil), eq(priceTargets.direction, target.direction), eq(priceTargets.price, target.price), isNull(priceTargets.reachedPrice))
  if ((await db.$count(priceTargets, same)) > 0) return 'ok'
  await db.insert(priceTargets).values({ userId, cardId, game: card.game, ...target })
  return 'ok'
}

export async function removeTarget(userId: string, id: number) {
  await db.delete(priceTargets).where(and(eq(priceTargets.userId, userId), eq(priceTargets.id, id)))
}

/** Tells everyone whose price was reached. Called daily, once there are new prices. */
export async function checkTargets() {
  for (const game of ['YUGIOH', 'MTG'] as const) {
    const waiting = await db.select().from(priceTargets).where(and(isNull(priceTargets.reachedPrice), eq(priceTargets.game, game)))
    if (waiting.length === 0) continue
    const cards = await getCards([...new Set(waiting.map((t) => t.cardId))])
    const prices = await findSettledPrices(game, waiting.map(({ cardId, foil }) => ({ cardId, foil, name: cards.get(cardId)?.name ?? '' })))
    const reached = waiting.flatMap((target, i) => {
      const now = prices[i]?.amount
      return now !== undefined && isReached(target, now) ? [{ target, now }] : []
    })
    for (const [userId, found] of Map.groupBy(reached, (r) => r.target.userId)) {
      for (const { target, now } of found) {
        await db.update(priceTargets).set({ reachedPrice: now, reachedOn: dayOf(Date.now()) }).where(eq(priceTargets.id, target.id))
        await notify(userId, {
          title: `${cards.get(target.cardId)!.name} now costs ${euros(now)}`,
          body: `You wanted to know when ${target.foil ? 'the foil version' : 'it'} is ${target.direction === 'BELOW' ? 'at most' : 'at least'} ${euros(target.price)}.`,
          url: `/app/${game === 'MTG' ? 'mtg' : 'yugioh'}/card/${encodeURIComponent(target.cardId)}`,
          tag: `target:${target.id}`,
        })
      }
    }
  }
}
