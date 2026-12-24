import { waitUntil } from '@vercel/functions'
import { eq, sql } from 'drizzle-orm'
import { HTTPException } from 'hono/http-exception'
import { db } from './db.js'
import { saveYugiohPrintings } from './catalog.js'
import { countBy, nameKey } from './names.js'
import { type CardRow, metaPages } from './schema.js'
import * as upstream from './upstream.js'

/*
 * The decks that do well in Yu-Gi-Oh! tournaments, from YGOPRODeck. Everything is read at most once
 * a day and kept, so that there is something to show when it cannot be read again.
 */

const DAY = 24 * 3600_000
/** The ranking is renewed by the daily cron job, which does not run at exactly the same time each day. */
const RANKING_AGE = DAY + 2 * 3600_000

export type Ranking = Awaited<ReturnType<typeof upstream.fetchTopArchetypes>>
export type MetaDeck = Awaited<ReturnType<typeof upstream.fetchArchetypeDecks>>[number]
/** With one of the printings of the card, if there are any yet. */
export type MetaCard = upstream.MetaCard & { card: CardRow | null }

async function saved<T>(key: string) {
  const [row] = await db.select().from(metaPages).where(eq(metaPages.key, key))
  return row && { data: row.data as T, age: Date.now() - row.fetchedAt.getTime() }
}

async function renew<T>(key: string, fetch: () => Promise<T>): Promise<T> {
  const data = await fetch()
  const row = { data, fetchedAt: new Date() }
  await db.insert(metaPages).values({ key, ...row }).onConflictDoUpdate({ target: metaPages.key, set: row })
  return data
}

/** What is saved under [key]. When that is older than [maxAge], it is renewed for the next time. */
async function page<T>(key: string, maxAge: number, fetch: () => Promise<T>): Promise<T> {
  const found = await saved<T>(key)
  if (!found) return renew(key, fetch)
  if (found.age > maxAge) {
    waitUntil(renew(key, fetch).catch((err) => console.error('Tournament decks:', err)))
  }
  return found.data
}

export const refreshRanking = () => renew('ranking', upstream.fetchTopArchetypes)

/** The archetypes by their number of top places since the current format began. */
export const ranking = () => page<Ranking>('ranking', RANKING_AGE, upstream.fetchTopArchetypes)

/** Recent tournament decks of an archetype in the ranking, or null when it is not in there. */
export async function archetypeDecks(archetype: string): Promise<MetaDeck[] | null> {
  const key = `archetype:${archetype}`
  const { since, archetypes } = await ranking()
  // One that has just left the ranking may still be open somewhere.
  if (!archetypes.some((a) => a.name === archetype)) return (await saved<MetaDeck[]>(key))?.data ?? null
  return page(key, DAY, () => upstream.fetchArchetypeDecks(archetype, since))
}

/** A tournament deck with its cards, or null when it is not one of those listed. */
export async function findMetaDeck(id: string) {
  const key = `deck:${id}`
  const known = await saved<MetaDeck & { cards: MetaCard[] }>(key)
  if (known) return { ...known.data, url: upstream.deckUrl(id) }
  const [list] = await db
    .select()
    .from(metaPages)
    .where(sql`${metaPages.key} like 'archetype:%' and ${metaPages.data} @> ${JSON.stringify([{ id }])}::jsonb`)
    .limit(1)
  const deck = (list?.data as MetaDeck[] | undefined)?.find((d) => d.id === id)
  if (!deck) return null
  // A decklist from a tournament does not change.
  const full = await renew(key, async () => {
    const { cards, printings } = await upstream.fetchDeckCards(id)
    const byName = new Map((await saveYugiohPrintings(printings)).map((card) => [card.name, card]))
    return { ...deck, cards: cards.map((c): MetaCard => ({ ...c, card: byName.get(c.name) ?? null })) }
  }).catch((err) => {
    console.error('Tournament decks:', err)
    throw new HTTPException(502, { message: 'This decklist could not be read from YGOPRODeck. Please try again later.' })
  })
  return { ...full, url: upstream.deckUrl(id) }
}

/**
 * Hands out the owned copies of each card, of any version, over the places it has in a deck. The
 * Android app does the same in MetaDecks.kt.
 */
export function withOwned<T extends { name: string; quantity: number }>(cards: T[], owned: Map<string, number>) {
  const left = new Map(owned)
  return cards.map((card) => {
    const name = nameKey(card.name)
    const have = Math.min(card.quantity, left.get(name) ?? 0)
    left.set(name, (left.get(name) ?? 0) - have)
    return { ...card, owned: have }
  })
}

/** The cards for a list made from a deck: all of them, or the copies the user does not own yet. */
export function listFromDeck(cards: MetaCard[], owned: Map<string, number>, missingOnly: boolean) {
  const wanted = withOwned(cards, owned).map((c) => ({
    name: c.name,
    quantity: missingOnly ? c.quantity - c.owned : c.quantity,
  }))
  const totals = countBy(wanted, (c) => c.name, (c) => c.quantity)
  const names = new Map(wanted.map((c) => [nameKey(c.name), c.name]))
  return [...totals].flatMap(([key, quantity]) => (quantity > 0 ? [{ name: names.get(key)!, quantity }] : []))
}
