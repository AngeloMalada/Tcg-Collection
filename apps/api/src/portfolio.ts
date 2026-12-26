import { waitUntil } from '@vercel/functions'
import { and, asc, eq, isNotNull, sql } from 'drizzle-orm'
import * as catalog from './catalog.js'
import { db } from './db.js'
import { findHeld, type Held as HeldCard, kindsOf, shownPrice, worthOf } from './holdings.js'
import { readItems } from './items.js'
import { briefCardsById, cardStates, setNames } from './lists.js'
import { pricesPending, pricesSettled } from './prices.js'
import { profitOf, purchasesOf } from './purchases.js'
import { type Game, portfolioDays, userItems } from './schema.js'
import { realisedProfit } from './trades.js'

/*
 * What a collection is worth over time. Cardmarket only tells today's prices, so every day we keep
 * how many copies a user has of each card and what one costs. From two such days follows how much
 * of the difference comes from prices, and how much from cards that came or went.
 */

export const DAY_MS = 24 * 3600_000
/** Of the cards that gained or lost most. */
const SHOWN = 5

export const dayOf = (time: number) => new Date(time).toISOString().slice(0, 10)
const cents = (amount: number) => Math.round(amount * 100) / 100

type Held = HeldCard<catalog.BriefCard>

async function valueNow(userId: string, game: Game) {
  const owned = await readItems(userId, 'collection')
  const cards = await briefCardsById(userId, [...owned.keys()])
  const missing = [...owned.keys()].filter((id) => !cards.has(id))
  if (missing.length > 0) waitUntil(catalog.loadMissingCards(missing))
  const mine = [...cards.values()].filter((card) => card.game === game)
  const held: Held[] = await findHeld(game, mine, owned)
  return {
    held,
    value: cents(held.reduce((sum, h) => sum + worthOf(h).worth, 0)),
    copies: held.reduce((sum, h) => sum + h.quantity, 0),
    /** Not while cards or prices are still being downloaded: the value would seem to jump later. */
    complete: missing.length === 0 && !pricesPending(),
  }
}

/** Keeps [now] as the value of today, in place of an earlier one. */
async function keep(userId: string, game: Game, { held, value, copies }: Awaited<ReturnType<typeof valueNow>>) {
  const cards = Object.fromEntries(
    held.flatMap(kindsOf).flatMap(({ key, copies, price }): [string, [number, number]][] => (price ? [[key, [copies, price.amount]]] : [])),
  )
  const today = { value, copies, cards }
  await db
    .insert(portfolioDays)
    .values({ userId, game, day: dayOf(Date.now()), ...today })
    .onConflictDoUpdate({ target: [portfolioDays.userId, portfolioDays.game, portfolioDays.day], set: today })
}

/** Keeps what every collection is worth today. Called daily, once there are new prices. */
export async function recordPortfolios() {
  const people = await db
    .selectDistinct({ id: userItems.userId })
    .from(userItems)
    .where(and(eq(userItems.kind, 'collection'), isNotNull(userItems.data)))
  for (const { id } of people) {
    for (const game of ['YUGIOH', 'MTG'] as const) {
      let now = await valueNow(id, game)
      if (!now.complete) {
        await pricesSettled()
        now = await valueNow(id, game)
      }
      if (now.copies > 0 && now.complete) await keep(id, game, now)
    }
  }
}

/** The value of a collection now and in the last [days], or since it was first recorded. At most [shownTop] of the cards worth most. */
export async function portfolio(userId: string, game: Game, days?: number, shownTop = Infinity) {
  const [now, bought, realised, recorded] = await Promise.all([
    valueNow(userId, game),
    purchasesOf(userId),
    realisedProfit(userId, game),
    db
      .select({ day: portfolioDays.day, value: portfolioDays.value })
      .from(portfolioDays)
      .where(and(eq(portfolioDays.userId, userId), eq(portfolioDays.game, game)))
      .orderBy(asc(portfolioDays.day)),
  ])
  if (now.complete && (now.copies > 0 || recorded.length > 0)) await keep(userId, game, now)

  const today = dayOf(Date.now())
  const earlier = recorded.filter((r) => r.day < today)
  const from = days ? dayOf(Date.now() - days * DAY_MS) : ''
  // The value at the start of the period is the last one recorded by then.
  const start = earlier.findLast((r) => r.day <= from) ?? earlier[0]
  const history = [...(start ? earlier.filter((r) => r.day >= start.day) : []), { day: today, value: now.value }]

  const before = start ? await cardsOn(userId, game, start.day) : {}
  const changes = now.held.flatMap((held) => {
    // Only copies held all the time gained or lost anything.
    const kept = kindsOf(held).flatMap(({ key, copies, price }) => {
      const then = before[key]
      return then && price ? [{ copies: Math.min(copies, then[0]), from: then[1], to: price.amount }] : []
    })
    const copies = kept.reduce((sum, k) => sum + k.copies, 0)
    if (copies === 0) return []
    /** Of one copy, on average when some are foil. */
    const each = (of: 'from' | 'to') => (kept.length === 1 ? kept[0]![of] : cents(kept.reduce((sum, k) => sum + k.copies * k[of], 0) / copies))
    return [{ card: held.card, from: each('from'), to: each('to'), change: cents(kept.reduce((sum, k) => sum + k.copies * (k.to - k.from), 0)) }]
  })
  const byPrice = cents(changes.reduce((sum, c) => sum + c.change, 0))
  const difference = start ? cents(now.value - start.value) : 0

  const gained = changes.filter((c) => c.change > 0).sort((a, b) => b.change - a.change).slice(0, SHOWN)
  const lost = changes.filter((c) => c.change < 0).sort((a, b) => a.change - b.change).slice(0, SHOWN)
  const worth = (h: Held) => worthOf(h).worth
  const top = now.held.filter((h) => h.quantity > 0).sort((a, b) => worth(b) - worth(a) || a.card.name.localeCompare(b.card.name))

  const profits = now.held
    .flatMap((held) => {
      const profit = profitOf(bought.get(held.card.id) ?? [], held.quantity, worthOf(held).each)
      return profit ? [{ card: held.card, ...profit }] : []
    })
    .sort((a, b) => b.change - a.change || a.card.name.localeCompare(b.card.name))
  const total = (of: 'copies' | 'paid' | 'worth' | 'change') => cents(profits.reduce((sum, p) => sum + p[of], 0))

  const shownFirst = top.slice(0, shownTop)
  const shown = [...new Set([...gained, ...lost, ...profits, ...shownFirst].map((c) => c.card.id))]
  const [stateOf, setName] = await Promise.all([cardStates(userId, shown), setNames(userId, now.held.map((h) => h.card))])
  const prices = new Map(now.held.map((h) => [h.card.id, shownPrice(h)]))
  const full = (card: catalog.BriefCard) => ({ ...card, ...setName(card.setId), ...stateOf(card.id), price: prices.get(card.id)! })
  const mover = ({ card, ...prices }: (typeof changes)[number]) => ({ card: full(card), ...prices })
  return {
    value: now.value,
    copies: now.copies,
    /** Copies whose price is not known; they count as nothing. */
    unpriced: now.held.reduce((sum, h) => sum + worthOf(h).unpriced, 0),
    /** Oldest first, at most one a day; the last one is now. */
    history,
    /** Since the first day of [history]; null when that is today. */
    change: start ? { total: difference, prices: byPrice, cards: cents(difference - byPrice) } : null,
    gained: gained.map(mover),
    lost: lost.map(mover),
    /** Of the copies the user said they paid something for, the greatest gain first; null if there are none. */
    profit:
      profits.length > 0
        ? {
            copies: total('copies'),
            paid: total('paid'),
            worth: total('worth'),
            change: total('change'),
            cards: profits.map(({ card, ...profit }) => ({ card: full(card), ...profit })),
          }
        : null,
    /** Gained on bought cards that are gone, in trades and sales; null if there are none. */
    realised,
    /** How many different cards there are. */
    different: top.length,
    /** The cards by what their copies are worth; those without a price come last. */
    top: shownFirst.map((h) => ({ card: full(h.card), worth: cents(worth(h)) })),
  }
}

async function cardsOn(userId: string, game: Game, day: string) {
  const [row] = await db
    .select({ cards: portfolioDays.cards })
    .from(portfolioDays)
    .where(sql`${portfolioDays.userId} = ${userId} and ${portfolioDays.game} = ${game} and ${portfolioDays.day} = ${day}`)
  return row?.cards ?? {}
}
