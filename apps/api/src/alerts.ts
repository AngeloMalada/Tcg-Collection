import { and, desc, eq, gt, isNotNull, lt, or } from 'drizzle-orm'
import { db } from './db.js'
import { readItems } from './items.js'
import { briefCardsById, cardsById, cardStates, setNames, wantedCards } from './lists.js'
import { DAY_MS, dayOf } from './portfolio.js'
import { findSettledPrices } from './prices.js'
import { notify } from './notifications.js'
import type { Notification } from './push.js'
import { type AlertSource, type Game, priceAlerts, priceWatches, users } from './schema.js'
import { checkTargets } from './targets.js'

/*
 * Tells people when a card they have or want has become cheaper or dearer by a percentage of their
 * choice. A price is compared with that of the last alert, so that a slow change is noticed too, and
 * none is told twice.
 */

/** In euros. A card that went from 2 to 4 cents doubled, but that is no news. */
export const SMALLEST_CHANGE = 0.5
const KEPT_DAYS = 90
const SHOWN = 100

const SOURCES = ['COLLECTION', 'WANTS'] as const
type Percentages = { collection: number | null; wants: number | null }
type Watched = { key: string; game: Game; cardId: string | null; name: string; foil: boolean }
type Alert = typeof priceAlerts.$inferSelect

async function watchedCards(userId: string, source: AlertSource): Promise<Watched[]> {
  if (source === 'WANTS') {
    const cards = (await wantedCards(userId)).map(
      ({ entryKey, foil, game, cardId, cardName }): Watched => ({ key: `${foil ? 'foil ' : ''}${entryKey}`, game, cardId, name: cardName, foil }),
    )
    return [...new Map(cards.map((card) => [card.key, card])).values()] // some are on several lists
  }
  const owned = await readItems(userId, 'collection')
  const cards = await briefCardsById(userId, [...owned.keys()])
  return [...cards.values()].flatMap(({ id, game, name }) => {
    const { quantity, foilQuantity } = owned.get(id)!
    const card = { game, cardId: id, name }
    return [
      ...(quantity > foilQuantity ? [{ ...card, key: id, foil: false }] : []),
      ...(foilQuantity > 0 ? [{ ...card, key: `foil ${id}`, foil: true }] : []),
    ]
  })
}

async function pricesOf(watched: Watched[]): Promise<Map<Watched, number>> {
  const found = new Map<Watched, number>()
  for (const game of ['YUGIOH', 'MTG'] as const) {
    const cards = watched.filter((card) => card.game === game)
    const prices = await findSettledPrices(game, cards)
    cards.forEach((card, i) => prices[i] && found.set(card, prices[i].amount))
  }
  return found
}

/** Notes what the watched cards cost now, and returns those that changed by [percent] or more. */
async function check(userId: string, source: AlertSource, percent: number) {
  const watched = await watchedCards(userId, source)
  const prices = await pricesOf(watched)
  return db.transaction(async (tx) => {
    const where = and(eq(priceWatches.userId, userId), eq(priceWatches.source, source))
    const [row] = await tx.select().from(priceWatches).where(where).for('update')
    const before = row?.prices ?? {}
    const next: Record<string, number> = {}
    const changed: (typeof priceAlerts.$inferInsert)[] = []
    for (const card of watched) {
      const from = before[card.key]
      const to = prices.get(card)
      const kept = from ?? to
      if (kept !== undefined) next[card.key] = kept // also while there is no price
      if (from === undefined || to === undefined) continue
      // A cent of rounding must not make 9.99% of 10%.
      if (Math.abs(to - from) < SMALLEST_CHANGE || Math.abs(to / from - 1) * 100 < percent - 1e-6) continue
      next[card.key] = to
      const { game, cardId, name: cardName, foil } = card
      changed.push({ userId, day: dayOf(Date.now()), source, game, cardId, cardName, foil, from, to })
    }
    await tx
      .insert(priceWatches)
      .values({ userId, source, prices: next })
      .onConflictDoUpdate({ target: [priceWatches.userId, priceWatches.source], set: { prices: next } })
    return changed.length > 0 ? tx.insert(priceAlerts).values(changed).returning() : []
  })
}

/** Looks for changes in everyone's cards. Called daily, once there are new prices. */
export async function sendAlerts() {
  await db.delete(priceAlerts).where(lt(priceAlerts.day, dayOf(Date.now() - KEPT_DAYS * DAY_MS)))
  const people = await db.select().from(users).where(or(isNotNull(users.alertCollection), isNotNull(users.alertWants)))
  for (const user of people) {
    const found: Alert[] = []
    if (user.alertCollection) found.push(...(await check(user.id, 'COLLECTION', user.alertCollection)))
    if (user.alertWants) found.push(...(await check(user.id, 'WANTS', user.alertWants)))
    const message = describe(found)
    if (message) await notify(user.id, message)
  }
  await checkTargets()
}

const euros = (amount: number) => `€${amount.toFixed(2)}`
const shareOf = ({ from, to }: Alert) => Math.abs(to / from - 1)
const percentOf = (alert: Alert) => `${Math.round(shareOf(alert) * 100)}%`

/** One notification about all [alerts], those that changed most first. */
function describe(alerts: Alert[]): Notification | null {
  // A card can be both in the collection and on a list.
  const cards = [...new Map(alerts.map((a) => [`${a.cardId ?? a.cardName} ${a.foil}`, a])).values()].sort((a, b) => shareOf(b) - shareOf(a))
  const [first] = cards
  if (!first) return null
  const url = `/app/${first.game === 'MTG' ? 'mtg' : 'yugioh'}/value`
  const tag = 'prices'
  if (cards.length === 1) {
    const where = first.source === 'WANTS' ? 'on your want list' : 'in your collection'
    return {
      title: `${first.cardName} is ${first.to > first.from ? 'up' : 'down'} ${percentOf(first)}`,
      body: `${euros(first.from)} → ${euros(first.to)}, ${where}`,
      url,
      tag,
    }
  }
  const lines = cards.slice(0, 4).map((a) => `${a.to > a.from ? '▲' : '▼'} ${percentOf(a)} ${a.cardName}, now ${euros(a.to)}`)
  return { title: `${cards.length} of your cards changed in price`, body: lines.join('\n'), url, tag }
}

export async function alertsOf(userId: string) {
  const [[user], alerts] = await Promise.all([
    db.select({ collection: users.alertCollection, wants: users.alertWants }).from(users).where(eq(users.id, userId)),
    db.select().from(priceAlerts).where(eq(priceAlerts.userId, userId)).orderBy(desc(priceAlerts.id)).limit(SHOWN),
  ])
  const ids = [...new Set(alerts.flatMap((a) => a.cardId ?? []))]
  const [cards, stateOf] = await Promise.all([cardsById(userId, ids), cardStates(userId, ids)])
  const setName = await setNames(userId, cards.values())
  return {
    ...user!,
    /** The newest first. */
    alerts: alerts.map(({ userId: _, cardId, ...alert }) => {
      const card = cardId === null ? undefined : cards.get(cardId)
      /** The printing it is about; null for any version. */
      return { ...alert, card: card ? { ...card, ...setName(card.setId), ...stateOf(card.id) } : null }
    }),
  }
}

export async function setAlerts(userId: string, { collection, wants }: Percentages) {
  await db.update(users).set({ alertCollection: collection, alertWants: wants }).where(eq(users.id, userId))
  const percentages = { COLLECTION: collection, WANTS: wants }
  const watches = await db.select({ source: priceWatches.source }).from(priceWatches).where(eq(priceWatches.userId, userId))
  for (const source of SOURCES) {
    const isWatching = watches.some((w) => w.source === source)
    if (percentages[source] === null) {
      await db.delete(priceWatches).where(and(eq(priceWatches.userId, userId), eq(priceWatches.source, source)))
    } else if (!isWatching) await check(userId, source, percentages[source]) // from today's prices on
  }
}

/** A notification about the alerts after the one with id [after], and the id of the last. */
export async function alertNews(userId: string, after: number) {
  const alerts = await db
    .select()
    .from(priceAlerts)
    .where(and(eq(priceAlerts.userId, userId), gt(priceAlerts.id, after)))
    .orderBy(desc(priceAlerts.id))
    .limit(SHOWN)
  return { last: alerts[0]?.id ?? after, notification: describe(alerts) }
}
