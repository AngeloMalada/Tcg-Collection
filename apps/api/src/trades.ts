import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { z } from 'zod'
import { type CopyGroup, CONDITIONS, type Condition, editCopies, type Language, LANGUAGES, withCopies } from './copies.js'
import { db, type Tx } from './db.js'
import { mutateItems } from './items.js'
import { briefCardsById } from './lists.js'
import { findPrices, findSettledPrices } from './prices.js'
import { dayOf } from './portfolio.js'
import { cardPrices, purchases, trades } from './schema.js'

/*
 * Trades and sales. Recording one changes the collection, and keeps what every card was worth that day,
 * so that it can be told later whether it was a good one, both then and at today's prices. Cards that
 * were bought take what they cost along; what comes in counts as bought at its price of that day.
 */

export type TradedCard = {
  cardId: string
  name: string
  foil: boolean
  condition: Condition
  language: Language
  quantity: number
  /** Of one copy on that day, in euros; null when it was not known. */
  price: number | null
  /** What [paidCopies] of the copies given away had cost, if they were bought. */
  paid?: number
  paidCopies?: number
  /** Copies that were in the collection, and so go back when the trade is undone. */
  taken?: number
}

const traded = z.object({
  cardId: z.string().min(1).max(500),
  foil: z.boolean().default(false),
  condition: z.enum(CONDITIONS).default('NM'),
  language: z.enum(LANGUAGES).default('EN'),
  quantity: z.number().int().min(1).max(10_000),
})
const money = z.number().min(0, 'Money cannot be negative.').max(1_000_000, 'That is too much money.').default(0)
export const newTrade = z
  .object({
    game: z.enum(['YUGIOH', 'MTG']),
    partner: z.string().trim().max(100).default(''),
    note: z.string().trim().max(1000).default(''),
    day: z.iso.date(),
    given: z.array(traded).max(500),
    received: z.array(traded).max(500),
    moneyIn: money,
    moneyOut: money,
  })
  .refine((t) => t.given.length + t.received.length > 0, 'Add at least one card.')
type NewTrade = z.infer<typeof newTrade>
type Trade = typeof trades.$inferSelect

const cents = (amount: number) => Math.round(amount * 100) / 100
const sum = <T>(items: T[], of: (item: T) => number) => items.reduce((total, item) => total + of(item), 0)

/** Takes up to [quantity] copies of a card away: those as described first, then others that are as foil. */
function take(groups: CopyGroup[], card: z.infer<typeof traded>, quantity: number): { groups: CopyGroup[]; taken: number } {
  const fits = (g: CopyGroup) => (g.condition === card.condition && g.language === card.language ? 0 : 1)
  const order = groups.filter((g) => g.foil === card.foil).sort((a, b) => fits(a) - fits(b) || Number(a.binderId !== null) - Number(b.binderId !== null))
  let left = quantity
  let rest = groups
  for (const group of order) {
    const copies = Math.min(left, group.quantity)
    rest = withCopies(rest, group, -copies)
    left -= copies
  }
  return { groups: rest, taken: quantity - left }
}

/** Takes [copies] of a card out of what was bought, the oldest first, and says what they cost. */
async function takePurchases(tx: Tx, userId: string, cardId: string, copies: number) {
  const bought = await tx.select().from(purchases).where(and(eq(purchases.userId, userId), eq(purchases.cardId, cardId))).orderBy(asc(purchases.id))
  let left = copies
  let paid = 0
  for (const purchase of bought) {
    const taken = Math.min(left, purchase.copies)
    if (taken === 0) break
    left -= taken
    paid += taken * purchase.price
    if (taken === purchase.copies) await tx.delete(purchases).where(eq(purchases.id, purchase.id))
    else await tx.update(purchases).set({ copies: purchase.copies - taken }).where(eq(purchases.id, purchase.id))
  }
  return { paid: cents(paid), paidCopies: copies - left }
}

/** What cards cost on a day before today, of those whose price was kept then (see history.ts). */
async function pricesOn(day: string, cardIds: string[]) {
  if (day >= dayOf(Date.now()) || cardIds.length === 0) return new Map<string, number>()
  const rows = await db
    .selectDistinctOn([cardPrices.cardId], { cardId: cardPrices.cardId, price: cardPrices.price })
    .from(cardPrices)
    .where(and(inArray(cardPrices.cardId, cardIds), lte(cardPrices.day, day)))
    .orderBy(cardPrices.cardId, desc(cardPrices.day))
  return new Map(rows.map((r) => [r.cardId, cents(r.price)]))
}

export async function recordTrade(userId: string, trade: NewTrade): Promise<number> {
  const all = [...trade.given, ...trade.received]
  const cards = await briefCardsById(userId, [...new Set(all.map((c) => c.cardId))])
  if (all.some((c) => cards.get(c.cardId)?.game !== trade.game)) throw new HTTPException(404, { message: 'No such card.' })
  const prices = await findSettledPrices(trade.game, all.map(({ cardId, foil }) => ({ cardId, foil, name: cards.get(cardId)!.name })))
  const earlier = await pricesOn(trade.day, all.filter((c) => !c.foil).map((c) => c.cardId))
  const priced = all.map((card, i): TradedCard => {
    const price = (card.foil ? undefined : earlier.get(card.cardId)) ?? prices[i]?.amount ?? null
    return { ...card, name: cards.get(card.cardId)!.name, price }
  })
  const [given, received] = [priced.slice(0, trade.given.length), priced.slice(trade.given.length)]
  let id = 0
  await mutateItems(userId, async (tx) => {
    const { changes } = await editCopies(tx, userId, all.map((c) => c.cardId), (groups, cardId) => {
      let next = groups
      for (const card of given.filter((c) => c.cardId === cardId)) {
        const result = take(next, card, card.quantity)
        card.taken = result.taken
        next = result.groups
      }
      for (const { foil, condition, language, quantity } of received.filter((c) => c.cardId === cardId)) {
        next = withCopies(next, { foil, condition, language, binderId: null }, quantity)
      }
      return next
    })
    const short = given.find((c) => c.taken! < c.quantity)
    if (short) throw new HTTPException(400, { message: `You have only ${short.taken} ${short.foil ? 'foil ' : ''}copies of ${short.name}.` })
    for (const card of given) Object.assign(card, await takePurchases(tx, userId, card.cardId, card.quantity))
    const [row] = await tx.insert(trades).values({ userId, ...trade, given, received }).returning({ id: trades.id })
    id = row!.id
    const bought = received.flatMap(({ cardId, quantity, price }) => (price === null ? [] : [{ userId, cardId, copies: quantity, price, tradeId: id }]))
    if (bought.length > 0) await tx.insert(purchases).values(bought)
    return changes
  })
  return id
}

/** Deletes a trade. With [undo] the cards go back to where they were, and so does what they had cost. */
export async function deleteTrade(userId: string, id: number, undo: boolean): Promise<boolean> {
  let found = false
  await mutateItems(userId, async (tx) => {
    const own = and(eq(trades.id, id), eq(trades.userId, userId))
    const [trade] = await tx.select().from(trades).where(own)
    if (!trade) return []
    found = true
    // Without undoing it, what came in stays bought.
    if (!undo) await tx.update(purchases).set({ tradeId: null }).where(eq(purchases.tradeId, id))
    await tx.delete(trades).where(own)
    if (!undo) return []
    const all = [...trade.given, ...trade.received]
    const { changes } = await editCopies(tx, userId, all.map((c) => c.cardId), (groups, cardId) => {
      let next = groups
      for (const card of trade.received.filter((c) => c.cardId === cardId)) next = take(next, card, card.quantity).groups
      for (const { foil, condition, language, taken = 0 } of trade.given.filter((c) => c.cardId === cardId)) {
        next = withCopies(next, { foil, condition, language, binderId: null }, taken)
      }
      return next
    })
    const bought = trade.given.flatMap(({ cardId, paid = 0, paidCopies = 0 }) => (paidCopies > 0 ? [{ userId, cardId, copies: paidCopies, price: cents(paid / paidCopies) }] : []))
    if (bought.length > 0) await tx.insert(purchases).values(bought)
    return changes
  })
  return found
}

/** The value of what came in and went out, money included, and the difference. */
function balance(trade: Trade, priceOf: (card: TradedCard) => number | null) {
  const worth = (cards: TradedCard[]) => cents(sum(cards, (c) => c.quantity * (priceOf(c) ?? 0)))
  const [gave, got] = [worth(trade.given), worth(trade.received)]
  return { gave, got, result: cents(got + trade.moneyIn - gave - trade.moneyOut) }
}

/** What a trade brought beyond what the cards given away had cost; null unless that is known of all of them. */
function realised(trade: Trade): number | null {
  const isKnown = trade.given.length > 0 && trade.given.every((c) => c.paidCopies === c.quantity)
  if (!isKnown) return null
  return cents(balance(trade, (c) => c.price).got + trade.moneyIn - trade.moneyOut - sum(trade.given, (c) => c.paid ?? 0))
}

/** All trades of a game, the latest first, with how they turned out. */
export async function tradesOf(userId: string, game: Trade['game']) {
  const rows = await db.select().from(trades).where(and(eq(trades.userId, userId), eq(trades.game, game))).orderBy(desc(trades.day), desc(trades.id))
  const all = rows.flatMap((t) => [...t.given, ...t.received])
  const cards = await briefCardsById(userId, [...new Set(all.map((c) => c.cardId))])
  const found = await findPrices(game, all.map(({ cardId, foil, name }) => ({ cardId, foil, name })))
  const today = new Map(all.map((card, i) => [card, found[i]?.amount ?? null]))
  const shown = (card: TradedCard) => ({
    cardId: card.cardId,
    name: card.name,
    foil: card.foil,
    condition: card.condition,
    language: card.language,
    quantity: card.quantity,
    price: card.price,
    now: today.get(card) ?? null,
    imageUrl: cards.get(card.cardId)?.imageUrl ?? null,
  })
  const results = rows.map((trade) => ({
    id: trade.id,
    partner: trade.partner,
    note: trade.note,
    day: trade.day,
    moneyIn: trade.moneyIn,
    moneyOut: trade.moneyOut,
    given: trade.given.map(shown),
    received: trade.received.map(shown),
    /** At the prices of that day. */
    then: balance(trade, (c) => c.price),
    /** At today's prices; of a card without one now, that of the day of the trade. */
    now: balance(trade, (c) => today.get(c) ?? c.price),
    realised: realised(trade),
    /** Cards whose price was not known, which count as nothing. */
    unpriced: sum([...trade.given, ...trade.received].filter((c) => c.price === null), (c) => c.quantity),
  }))
  return {
    trades: results,
    totals: {
      then: cents(sum(results, (t) => t.then.result)),
      now: cents(sum(results, (t) => t.now.result)),
      realised: results.some((t) => t.realised !== null) ? cents(sum(results, (t) => t.realised ?? 0)) : null,
    },
  }
}

/** What was gained on cards that were bought and have been traded or sold; null if there are none. */
export async function realisedProfit(userId: string, game: Trade['game']): Promise<number | null> {
  const rows = await db.select().from(trades).where(and(eq(trades.userId, userId), eq(trades.game, game)))
  const known = rows.map(realised).filter((r) => r !== null)
  return known.length > 0 ? cents(sum(known, (r) => r)) : null
}
