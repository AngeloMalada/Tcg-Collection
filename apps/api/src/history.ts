import { asc, eq, sql } from 'drizzle-orm'
import { getBriefCards, getCards } from './catalog.js'
import { db } from './db.js'
import { DAY_MS, dayOf } from './portfolio.js'
import { findPriceAndAverages, findSettledPrices } from './prices.js'
import { cardPrices } from './schema.js'

/*
 * What single cards cost over time. Cardmarket only tells today's prices, and has far more cards than
 * anyone looks at, so a card's price is kept daily from when someone has it, wants it or opens it.
 */

async function keep(prices: { cardId: string; price: number }[]) {
  if (prices.length === 0) return
  await db.execute(sql`
    insert into ${cardPrices} (card_id, day, price)
    select now.card_id, ${dayOf(Date.now())}::date, now.price
    from unnest(${sql.param(prices.map((p) => p.cardId))}::text[], ${sql.param(prices.map((p) => p.price))}::real[]) as now (card_id, price)
    where now.price is distinct from
      (select last.price from ${cardPrices} last where last.card_id = now.card_id order by last.day desc limit 1)
    on conflict (card_id, day) do update set price = excluded.price`)
}

/** Keeps today's prices. Called daily, once there are new ones. */
export async function recordPrices() {
  const { rows } = await db.execute<{ id: string }>(sql`
    select card_id as id from card_prices
    union select key from user_items where kind = 'collection' and data is not null
    union select data->>'cardId' from user_items where kind = 'list_card' and data->>'cardId' is not null`)
  const cards = [...(await getBriefCards(rows.map((r) => r.id))).values()]
  for (const game of ['YUGIOH', 'MTG'] as const) {
    const ofGame = cards.filter((card) => card.game === game)
    for (let i = 0; i < ofGame.length; i += 1000) {
      const part = ofGame.slice(i, i + 1000)
      const prices = await findSettledPrices(game, part.map(({ id, name }) => ({ cardId: id, name, foil: false })))
      await keep(part.flatMap(({ id }, j) => (prices[j] ? [{ cardId: id, price: prices[j].amount }] : [])))
    }
  }
}

/** The price of a card now, its average lately and every day since it was first kept, oldest first. */
export async function priceHistory(cardId: string) {
  const card = (await getCards([cardId])).get(cardId)
  if (!card) return undefined
  const [now, kept] = await Promise.all([
    findPriceAndAverages(card.game, { cardId, name: card.name, foil: false }),
    db.select().from(cardPrices).where(eq(cardPrices.cardId, cardId)).orderBy(asc(cardPrices.day)),
  ])
  if (now) await keep([{ cardId, price: now.amount }])

  const today = dayOf(Date.now())
  const history: { day: string; value: number }[] = []
  kept
    .filter((k) => k.day < today)
    .forEach(({ day, price }, i, earlier) => {
      const until = earlier[i + 1]?.day ?? today
      for (let at = day; at < until; at = dayOf(Date.parse(at) + DAY_MS)) history.push({ day: at, value: price })
    })
  if (now) history.push({ day: today, value: now.amount })
  return {
    price: now && { amount: now.amount, from: now.from },
    /** What it sold for on average in the last 7 and 30 days. */
    week: now?.week ?? null,
    month: now?.month ?? null,
    history,
  }
}
