import { and, asc, countDistinct, desc, eq, getTableColumns, inArray, sql, sum } from 'drizzle-orm'
import { categoryFor, isUniversesBeyond } from './categories.js'
import { db } from './db.js'
import { cardNames, type CardRow, cards, type Game, preconCards, type PreconRow, precons, type SetRow, sets } from './schema.js'
import { search } from './search.js'
import * as upstream from './upstream.js'

/*
 * The shared catalog. Set and precon lists are refreshed daily; the cards of a set or precon are
 * downloaded the first time anyone asks for them and served from our database afterwards.
 */

/** Boxed products MTGJSON has no decklist for. */
const EXTRA_PRECONS: upstream.NewPrecon[] = [
  {
    id: 'precon:mtg:fdn-starter-collection',
    game: 'MTG',
    name: 'Foundations Starter Collection',
    category: 'Box Set',
    releaseYear: 2024,
    setCode: 'FDN',
    description:
      'Complete Foundations Starter Collection box with all 380+ staple cards, Commander staples, and lands.',
    deckFileName: 'StarterCollection_FDN',
  },
  {
    id: 'precon:mtg:fdn-beginner-box',
    game: 'MTG',
    name: 'Foundations Beginner Box',
    category: 'Beginner Box',
    releaseYear: 2024,
    setCode: 'FDN',
    description: 'Guided Foundations Beginner Box featuring Jumpstart-style half-decks and iconic reprints.',
    deckFileName: null,
  },
]
const PRECON_QUERIES: Record<string, string> = {
  'precon:mtg:fdn-beginner-box': 'set:fdn cn>=488 cn<=564',
}

export type CatalogSet = ReturnType<typeof toCatalogSet>
export type CatalogPrecon = ReturnType<typeof toCatalogPrecon>

export const toCatalogSet = (s: SetRow) => ({
  id: s.id,
  game: s.game,
  code: s.code,
  name: s.name,
  releaseDate: s.releaseDate,
  cardCount: isLoaded(s) ? s.loadedCount! : s.officialCount,
  setType: s.setType,
  iconUrl: s.iconUrl,
  category: categoryFor(s.game, s.setType, s.name),
  universesBeyond: isUniversesBeyond(s.game, s.code, s.name),
})

const toCatalogPrecon = ({ cardsLoaded: _, ...precon }: PreconRow) => precon

/** Cards are downloaded again when the upstream announces more of them, e.g. late promos. */
const isLoaded = (s: SetRow) => s.loadedOfficialCount === s.officialCount

const chunk = <T>(rows: T[], size = 1000) =>
  Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size))

async function upsertCards(rows: CardRow[]) {
  const unique = [...new Map(rows.map((r) => [r.id, r])).values()]
  for (const part of chunk(unique)) {
    await db
      .insert(cards)
      .values(part)
      .onConflictDoUpdate({
        target: cards.id,
        set: {
          name: sql`excluded.name`,
          collectorNumber: sql`excluded.collector_number`,
          rarity: sql`excluded.rarity`,
          cardType: sql`excluded.card_type`,
          manaOrStats: sql`excluded.mana_or_stats`,
          description: sql`excluded.description`,
          imageUrl: sql`coalesce(excluded.image_url, ${cards.imageUrl})`,
        },
      })
  }
}

/** Updates the set and precon lists. Each source is independent: one being down does not stop the rest. */
export async function refreshCatalog() {
  const results = await Promise.allSettled([
    upstream.fetchMtgSets().then(saveSets),
    upstream.fetchMtgPrecons().then((p) => savePrecons([...EXTRA_PRECONS, ...p])),
    upstream.fetchYugiohSets().then(async (ygo) => {
      await saveSets(ygo.sets)
      await savePrecons(ygo.precons)
    }),
    refreshNames('MTG'),
    refreshNames('YUGIOH'),
  ])
  const errors = results.filter((r) => r.status === 'rejected').map((r) => String(r.reason))
  for (const error of errors) console.error('Catalog refresh:', error)
  return { errors }
}

async function saveSets(rows: upstream.NewSet[]) {
  for (const part of chunk(rows)) {
    await db
      .insert(sets)
      .values(part)
      .onConflictDoUpdate({
        target: sets.id,
        set: {
          name: sql`excluded.name`,
          releaseDate: sql`excluded.release_date`,
          officialCount: sql`excluded.official_count`,
          setType: sql`excluded.set_type`,
          iconUrl: sql`coalesce(excluded.icon_url, ${sets.iconUrl})`,
          // Yu-Gi-Oh! cards are looked up by set name, so a renamed set has to be downloaded again.
          loadedOfficialCount: sql`case when ${sets.name} = excluded.name then ${sets.loadedOfficialCount} end`,
        },
      })
  }
}

async function savePrecons(rows: upstream.NewPrecon[]) {
  for (const part of chunk(rows)) await db.insert(precons).values(part).onConflictDoNothing()
}

export async function listSets(game?: Game): Promise<CatalogSet[]> {
  const rows = await db
    .select()
    .from(sets)
    .where(game && eq(sets.game, game))
    .orderBy(desc(sets.releaseDate), asc(sets.name))
  return rows.map(toCatalogSet)
}

export async function listPrecons(game?: Game): Promise<CatalogPrecon[]> {
  const rows = await db
    .select()
    .from(precons)
    .where(game && eq(precons.game, game))
    .orderBy(desc(precons.releaseYear), asc(precons.name))
  return rows.map(toCatalogPrecon)
}

/** A set with all its cards, or null if there is no such set. */
export async function getSetWithCards(setId: string): Promise<{ set: CatalogSet; cards: CardRow[] } | null> {
  let [set] = await db.select().from(sets).where(eq(sets.id, setId))
  if (!set) return null
  if (!isLoaded(set)) {
    try {
      const fetched = set.game === 'MTG' ? await upstream.fetchMtgCards(set.code) : await upstream.fetchYugiohCards(set)
      await upsertCards(fetched)
      ;[set] = await db
        .update(sets)
        .set({ loadedOfficialCount: set.officialCount, loadedCount: fetched.length || set.officialCount })
        .where(eq(sets.id, setId))
        .returning()
    } catch (err) {
      if (set!.loadedCount == null) throw err
      console.error(`Serving stored cards of ${setId}:`, err) // an outdated set beats none
    }
  }
  const rows = await db.select().from(cards).where(eq(cards.setId, setId)).orderBy(asc(cards.collectorNumber), asc(cards.name))
  return { set: toCatalogSet(set!), cards: rows }
}

/** A precon with its decklist, or null if there is no such precon. */
export async function getPreconWithCards(
  preconId: string,
): Promise<{ precon: CatalogPrecon; cards: { card: CardRow; quantity: number }[] } | null> {
  const [precon] = await db.select().from(precons).where(eq(precons.id, preconId))
  if (!precon) return null
  if (!precon.cardsLoaded) {
    const deck = await fetchDeck(precon)
    if (deck.length > 0) {
      await upsertCards(deck.map((d) => d.card))
      await db
        .insert(preconCards)
        .values(deck.map((d) => ({ preconId, cardId: d.card.id, quantity: d.quantity })))
        .onConflictDoNothing()
      await db.update(precons).set({ cardsLoaded: true }).where(eq(precons.id, preconId))
    }
  }
  const rows = await db
    .select({ card: getTableColumns(cards), quantity: preconCards.quantity })
    .from(preconCards)
    .innerJoin(cards, eq(cards.id, preconCards.cardId))
    .where(eq(preconCards.preconId, preconId))
    .orderBy(asc(cards.name))
  return { precon: toCatalogPrecon(precon), cards: rows }
}

async function fetchDeck(precon: PreconRow): Promise<upstream.DeckCard[]> {
  if (precon.deckFileName) return upstream.fetchMtgDeck(precon.deckFileName, precon.setCode)
  const query = PRECON_QUERIES[precon.id]
  if (query) return (await upstream.fetchMtgCards(precon.setCode, query)).map((card) => ({ card, quantity: 1 }))
  // Yu-Gi-Oh! decks are sold as sets of their own.
  const set = await getSetWithCards(`ygo:${precon.setCode}`)
  return (set?.cards ?? []).map((card) => ({ card, quantity: 1 }))
}

async function refreshNames(game: Game): Promise<string[]> {
  const fetched = game === 'MTG' ? await upstream.fetchMtgNames() : await upstream.fetchYugiohNames()
  const names = [...new Set(fetched)]
  await db.insert(cardNames).values({ game, names }).onConflictDoUpdate({ target: cardNames.game, set: { names } })
  return names
}

/** Card names that match [query], best first. Words may be left out, cut short or misspelled. */
export async function searchNames(game: Game, query: string): Promise<string[]> {
  const [stored] = await db.select().from(cardNames).where(eq(cardNames.game, game))
  const names = stored?.names ?? (await refreshNames(game).catch((err) => (console.error(err), [])))
  const found = search(names, query, (name) => [name]).slice(0, 40)
  if (found.length > 0) return found
  // Perhaps a card that is newer than our names.
  return game === 'MTG' ? upstream.searchMtgNames(query) : upstream.searchYugiohNames(query)
}

/** Every printing of the card called [name], newest first. */
export async function findPrintings(game: Game, name: string) {
  const found = game === 'MTG' ? await upstream.fetchMtgPrintings(name) : await yugiohPrintings(name)
  const unique = [...new Map(found.map((c) => [c.id, c])).values()]
  if (unique.length === 0) return []
  await upsertCards(unique) // so lists and collections can show them
  const setRows = await db
    .select()
    .from(sets)
    .where(inArray(sets.id, [...new Set(unique.map((c) => c.setId))]))
  const setById = new Map(setRows.map((s) => [s.id, s]))
  return unique
    .map((card) => {
      const set = setById.get(card.setId)
      const code = card.setId.slice(card.setId.indexOf(':') + 1).toUpperCase()
      return { card, setName: set?.name ?? code, setCode: set?.code ?? code, releaseDate: set?.releaseDate ?? '' }
    })
    .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate) || a.setCode.localeCompare(b.setCode))
}

async function yugiohPrintings(name: string): Promise<CardRow[]> {
  const printings = await upstream.fetchYugiohPrintings(name)
  if (printings.length === 0) return []
  const prefixOf = (number: string) => number.split('-')[0]!.toUpperCase()
  const candidates = await db
    .select()
    .from(sets)
    .where(
      and(
        eq(sets.game, 'YUGIOH'),
        sql`(${inArray(sets.code, printings.map((p) => prefixOf(p.collectorNumber)))} or ${inArray(sets.name, printings.map((p) => p.setName))})`,
      ),
    )
  return printings.map(({ passcode, setName, ...card }) => {
    const prefix = prefixOf(card.collectorNumber)
    const code = (candidates.find((s) => s.name === setName) ?? candidates.find((s) => s.code === prefix))?.code ?? prefix
    return { ...card, id: `ygo:${code}:${passcode}`, setId: `ygo:${code}` }
  })
}

/** The set part of a card id: `ygo:LOB:89631139` belongs to `ygo:LOB`. */
export const setIdOfCard = (cardId: string) => cardId.slice(0, cardId.lastIndexOf(':'))

export async function getCards(ids: string[]): Promise<Map<string, CardRow>> {
  if (ids.length === 0) return new Map()
  const rows = await db.select().from(cards).where(sql`${cards.id} = any(${sql.param(ids)}::text[])`)
  return new Map(rows.map((c) => [c.id, c]))
}

/**
 * Downloads the sets behind cards a device uploaded that we have never served, so the web app can
 * show them. One at a time, to stay within the card databases' rate limits.
 */
export async function loadMissingCards(cardIds: string[]) {
  const official = cardIds.filter((id) => !id.startsWith('custom:'))
  const known = await getCards(official)
  const setIds = new Set(official.filter((id) => !known.has(id)).map(setIdOfCard))
  for (const setId of setIds) {
    try {
      await getSetWithCards(setId)
    } catch (err) {
      console.error(`Could not load ${setId}:`, err)
    }
  }
}

/** Every known printing of the cards with these names. */
export async function getCardsByName(game: Game, names: string[]): Promise<CardRow[]> {
  if (names.length === 0) return []
  const keys = [...new Set(names.map((n) => n.toLowerCase()))]
  return db
    .select()
    .from(cards)
    .where(and(eq(cards.game, game), sql`lower(${cards.name}) = any(${sql.param(keys)}::text[])`))
}

/** How many differently named cards each downloaded set has. */
export async function countNames(game: Game): Promise<Map<string, number>> {
  const rows = await db
    .select({ id: sets.id, names: countDistinct(cards.name) })
    .from(sets)
    .innerJoin(cards, eq(cards.setId, sets.id))
    .where(and(eq(sets.game, game), eq(sets.loadedOfficialCount, sets.officialCount)))
    .groupBy(sets.id)
  return new Map(rows.map((r) => [r.id, r.names]))
}

/** How many cards each downloaded decklist has. */
export async function countPreconCards(): Promise<Map<string, number>> {
  const rows = await db
    .select({ id: preconCards.preconId, size: sum(preconCards.quantity).mapWith(Number) })
    .from(preconCards)
    .groupBy(preconCards.preconId)
  return new Map(rows.map((r) => [r.id, r.size]))
}

type PrintingRef = { setCode: string | null; collectorNumber: string | null }

/** Links from phones may be long; whatever is not found by then keeps its number as name. */
const LOOKUP_MS = 45_000

/** Looks up printings by set code and collector number, downloading sets we have never served. */
export async function findByNumber(game: Game, refs: PrintingRef[]) {
  const upper = (s: string | null) => (s ?? '').toUpperCase()
  const codes = [...new Set(refs.map((r) => upper(r.setCode)))]
  const found = new Map<string, CardRow>()
  // The Android app also accepts numbers without their leading zeros.
  const find = ({ setCode, collectorNumber }: PrintingRef) =>
    found.get(`${upper(setCode)}|${upper(collectorNumber)}`) ??
    found.get(`${upper(setCode)}|${upper(collectorNumber).padStart(3, '0')}`)
  if (codes.length === 0) return find

  const wanted = await db
    .select()
    .from(sets)
    .where(and(eq(sets.game, game), inArray(sql`upper(${sets.code})`, codes)))
  const numbers = [...new Set(refs.flatMap((r) => [upper(r.collectorNumber), upper(r.collectorNumber).padStart(3, '0')]))]
  const codeOf = new Map(wanted.map((s) => [s.id, upper(s.code)]))
  const lookUp = async (setIds: string[]) => {
    if (setIds.length === 0) return
    const rows = await db
      .select()
      .from(cards)
      .where(
        and(inArray(cards.setId, setIds), sql`upper(${cards.collectorNumber}) = any(${sql.param(numbers)}::text[])`),
      )
    for (const card of rows) found.set(`${codeOf.get(card.setId)}|${upper(card.collectorNumber)}`, card)
  }
  await lookUp([...codeOf.keys()])

  const missing = new Set(refs.filter((r) => !find(r)).map((r) => upper(r.setCode)))
  const downloads = wanted.filter((s) => missing.has(upper(s.code)) && !isLoaded(s))
  const deadline = Date.now() + LOOKUP_MS
  for (const set of downloads) {
    if (Date.now() > deadline) break
    await getSetWithCards(set.id).catch((err) => console.error(`Could not load ${set.id}:`, err))
  }
  await lookUp(downloads.map((s) => s.id))
  return find
}

export type SharedLine = { name: string; setCode: string | null; collectorNumber: string | null }

/** Fills in what lines from a share link leave out: they may only say which printing they are. */
export async function nameLines(game: Game, lines: SharedLine[]) {
  const found = await findByNumber(game, lines.filter((l) => !l.name))
  return lines.map((line) => {
    const card = line.name ? undefined : found(line)
    return {
      name: line.name || (card?.name ?? `${line.setCode} #${line.collectorNumber}`),
      setCode: line.setCode,
      collectorNumber: card?.collectorNumber ?? line.collectorNumber,
      imageUrl: card?.imageUrl ?? null,
    }
  })
}
