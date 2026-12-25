import { and, asc, countDistinct, desc, eq, getTableColumns, inArray, sql, sum } from 'drizzle-orm'
import { categoryFor, isUniversesBeyond } from './categories.js'
import { expansionNames, marketKey, productsByName, productsInSet, raritiesInOrder } from './cardmarket.js'
import { db } from './db.js'
import { cardNames, type CardRow, cards, type Game, marketExpansions, marketProducts, preconCards, type PreconRow, precons, type SetRow, sets } from './schema.js'
import { nameKey } from './names.js'
import * as scan from './scan.js'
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

/**
 * YGOPRODeck now and then gives a card another number, that of a different artwork. Its ids are in
 * people's collections, so a printing keeps the one we first knew it by, and is never there twice.
 */
async function withKnownIds<T extends { card: CardRow }>(found: T[]): Promise<T[]> {
  if (found.length === 0) return found
  const printingOf = (c: Pick<CardRow, 'setId' | 'collectorNumber' | 'name'>) =>
    `${c.setId}|${c.collectorNumber}|${nameKey(c.name)}`
  const known = await db
    .select({ id: cards.id, setId: cards.setId, collectorNumber: cards.collectorNumber, name: cards.name })
    .from(cards)
    .where(inArray(cards.setId, [...new Set(found.map((f) => f.card.setId))]))
  const idOf = new Map(known.map((c) => [printingOf(c), c.id]))
  const knownIds = new Set(known.map((c) => c.id))
  return found.map((f) => {
    if (knownIds.has(f.card.id)) return f
    const printing = printingOf(f.card)
    if (!idOf.has(printing)) idOf.set(printing, f.card.id)
    return { ...f, card: { ...f.card, id: idOf.get(printing)! } }
  })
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
    refreshMarket(),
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

async function fetchYugiohSet(set: SetRow): Promise<CardRow[]> {
  const found = await withKnownIds((await upstream.fetchYugiohCards(set)).map((card) => ({ card })))
  return [...new Map(found.map(({ card }) => [card.id, card])).values()]
}

/** A set with all its cards, or null if there is no such set. */
export async function getSetWithCards(setId: string): Promise<{ set: CatalogSet; cards: CardRow[] } | null> {
  let [set] = await db.select().from(sets).where(eq(sets.id, setId))
  if (!set) return null
  if (!isLoaded(set)) {
    try {
      const fetched = set.game === 'MTG' ? await upstream.fetchMtgCards(set.code) : await fetchYugiohSet(set)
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

async function allNames(game: Game): Promise<string[]> {
  const [stored] = await db.select().from(cardNames).where(eq(cardNames.game, game))
  return stored?.names ?? (await refreshNames(game).catch((err) => (console.error(err), [])))
}

/** Card names that match [query], best first. Words may be left out, cut short or misspelled. */
export async function searchNames(game: Game, query: string): Promise<string[]> {
  const found = search(await allNames(game), query, (name) => [name]).slice(0, 40)
  if (found.length > 0) return found
  // Perhaps a card that is newer than our names.
  return game === 'MTG' ? upstream.searchMtgNames(query) : upstream.searchYugiohNames(query)
}

/** A card of any version, with one of its pictures. */
export type FoundCard = Pick<CardRow, 'name' | 'cardType' | 'imageUrl'>

/** Cards whose names match [query], best first. [complete] is false if pictures could not be read just now. */
export async function searchCards(game: Game, query: string): Promise<{ cards: FoundCard[]; complete: boolean }> {
  const names = await searchNames(game, query)
  const byName = new Map<string, FoundCard>()
  const add = (rows: CardRow[]) => {
    for (const { name, cardType, imageUrl } of rows) {
      if (!byName.get(nameKey(name))?.imageUrl) byName.set(nameKey(name), { name, cardType, imageUrl })
    }
  }
  add(await getCardsByName(game, names))
  const unknown = names.filter((name) => !byName.has(nameKey(name)))
  let complete = true
  if (unknown.length > 0) {
    try {
      add(await fetchByName(game, unknown))
    } catch (err) {
      console.error('Card search:', err)
      complete = false
    }
  }
  const cards = names.flatMap((name) => {
    const found = byName.get(nameKey(name))
    // One that is in none of our sets has no versions to open.
    return found ? [{ ...found, name }] : complete ? [] : [{ name, cardType: '', imageUrl: null }]
  })
  return { cards, complete }
}

/** Makes cards that are not in the catalog yet part of it. */
export async function fetchByName(game: Game, names: string[]): Promise<CardRow[]> {
  if (game === 'YUGIOH') return saveYugiohPrintings(await upstream.fetchYugiohPrintings(...names))
  return saveMagicCards(await upstream.fetchMtgCardsByName(names))
}

export async function saveMagicCards(found: CardRow[]): Promise<CardRow[]> {
  await upsertCards(found)
  return found
}

export type Printing = { card: CardRow; setName: string; setCode: string; releaseDate: string }

/** Every printing of the card called [name], newest first. */
export async function findPrintings(game: Game, name: string): Promise<Printing[]> {
  const found =
    game === 'MTG' ? await upstream.fetchMtgPrintings(name) : (await yugiohPrintings(name)).map((p) => p.card)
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

/** With the name of the set as printed: several can share the code that is in the card's id. */
async function yugiohPrintings(name: string): Promise<{ card: CardRow; setName: string }[]> {
  return inOurSets(await upstream.fetchYugiohPrintings(name))
}

/** Makes printings of Yu-Gi-Oh! cards part of the catalog, so that lists can show them. */
export async function saveYugiohPrintings(printings: upstream.YugiohPrinting[]): Promise<CardRow[]> {
  const found = (await inOurSets(printings)).map((p) => p.card)
  await upsertCards(found)
  return found
}

async function inOurSets(printings: upstream.YugiohPrinting[]): Promise<{ card: CardRow; setName: string }[]> {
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
  const found = printings.map(({ passcode, setName, ...card }) => {
    const prefix = prefixOf(card.collectorNumber)
    const code = (candidates.find((s) => s.name === setName) ?? candidates.find((s) => s.code === prefix))?.code ?? prefix
    return { card: { ...card, id: `ygo:${code}:${passcode}`, setId: `ygo:${code}` }, setName }
  })
  return withKnownIds(found)
}

// --- Cardmarket ---

export async function refreshMarket() {
  const { singles, sealed, prices } = await upstream.fetchCardmarket('YUGIOH')
  const expansions = [...expansionNames(sealed)].map(([id, names]) => ({ id, names }))
  for (const part of chunk(expansions)) {
    await db
      .insert(marketExpansions)
      .values(part)
      .onConflictDoUpdate({ target: marketExpansions.id, set: { names: sql`excluded.names` } })
  }
  const products = [...productsByName(singles, prices)].map(([key, products]) => ({ nameKey: key, products }))
  for (const part of chunk(products, 2000)) {
    await db
      .insert(marketProducts)
      .values(part)
      .onConflictDoUpdate({
        target: marketProducts.nameKey,
        set: { products: sql`excluded.products` },
        setWhere: sql`${marketProducts.products} is distinct from excluded.products`,
      })
  }
}

/** Everything called [name] on Cardmarket, and what the expansions of those products are called. */
async function marketProductsOf(name: string) {
  const find = () => db.select().from(marketProducts).where(eq(marketProducts.nameKey, marketKey(name)))
  let [row] = await find()
  if (!row && (await db.$count(marketProducts)) === 0) {
    await refreshMarket() // the first question, before any daily refresh
    ;[row] = await find()
  }
  const products = row?.products ?? []
  const rows = await db
    .select()
    .from(marketExpansions)
    .where(inArray(marketExpansions.id, [...new Set(products.map((p) => p.expansion))]))
  return { products, expansions: new Map(rows.map((r) => [r.id, r.names])) }
}

/** A product on Cardmarket that a card may be. */
export type MarketVersion = {
  url: string
  /** Null for Magic, where the card is certain. */
  setName: string | null
  /** The N of Cardmarket's "V.N", when it sells several versions from this set. */
  number: number | null
  /** Null when Cardmarket's list does not tell. */
  rarity: string | null
  /** The trend price in euros. */
  price: number | null
}

/** The pages on Cardmarket for a card of ours, and a search for it in case there are none. */
export async function findOnCardmarket(cardId: string) {
  let card = (await getCards([cardId])).get(cardId)
  if (!card) {
    await loadMissingCards([cardId])
    card = (await getCards([cardId])).get(cardId)
  }
  if (!card) return null
  const site = `https://www.cardmarket.com/en/${card.game === 'MTG' ? 'Magic' : 'YuGiOh'}/Products`
  const versions = card.game === 'MTG' ? await mtgVersions(card, site) : await yugiohVersions(card, site)
  return { name: card.name, searchUrl: `${site}/Search?searchString=${encodeURIComponent(card.name)}`, versions }
}

async function mtgVersions(card: CardRow, site: string): Promise<MarketVersion[]> {
  const product = await upstream.fetchMtgProduct(card.id.slice(card.id.lastIndexOf(':') + 1))
  if (!product) return []
  return [{ url: `${site}?idProduct=${product.id}`, setName: null, number: null, rarity: card.rarity, price: product.price }]
}

async function yugiohVersions(card: CardRow, site: string): Promise<MarketVersion[]> {
  const [{ products, expansions }, printings] = await Promise.all([marketProductsOf(card.name), yugiohPrintings(card.name)])
  const raritiesBySet = new Map<string, string[]>()
  for (const { card: printed, setName } of printings) {
    if (printed.id === card.id) raritiesBySet.set(setName, [...(raritiesBySet.get(setName) ?? []), printed.rarity])
  }
  const versions = new Map<string, MarketVersion>()
  for (const [setName, rarities] of raritiesBySet) {
    const inSet = productsInSet(products, expansions, setName)
    const rarityOf = raritiesInOrder(rarities, inSet.length)
    inSet.forEach(({ id, price }, i) => {
      const url = `${site}?idProduct=${id}`
      if (versions.has(url)) return
      versions.set(url, { url, setName, number: inSet.length > 1 ? i + 1 : null, rarity: rarityOf[i]!, price })
    })
  }
  return [...versions.values()]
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

// --- Scanning ---

export type Scanned = {
  /** Empty when no code was found. */
  name: string
  /** `review` when no code was found. */
  status: 'ready' | 'review'
  /** For app versions up to 1.7, which show it. */
  note: string | null
  printing: Printing | null
}

/** The card whose printed code is among these lines of text. */
export async function identify(game: Game, lines: scan.Line[]): Promise<Scanned> {
  const printing = game === 'YUGIOH' ? await yugiohByCode(lines) : await mtgByCode(lines)
  if (!printing) return { name: '', status: 'review', note: 'No card code found on this photo.', printing: null }
  return { name: printing.card.name, status: 'ready', note: null, printing }
}

/** The English version of a Yu-Gi-Oh! card in any language. */
export async function findEnglish(lines: scan.Line[]): Promise<upstream.EnglishCard | null> {
  for (const passcode of scan.passcodes(lines).slice(0, 3)) {
    const card = await upstream.fetchEnglishCard(passcode)
    if (card) return card
  }
  const found = await yugiohByCode(lines, (code) => !scan.isAsian(code))
  return found && upstream.fetchEnglishCard(Number(found.card.id.split(':').at(-1)))
}

async function yugiohByCode(lines: scan.Line[], accepts = (_: scan.PrintedCode) => true): Promise<Printing | null> {
  const codes = scan.printedCodes(lines).filter(accepts)
  if (codes.length === 0) return null
  const known = await db.select({ id: sets.id, code: sets.code }).from(sets).where(eq(sets.game, 'YUGIOH'))
  for (const code of codes) {
    for (const { id, code: setCode } of scan.alike(known, code.set, (s) => s.code)) {
      let isCertain = false
      const found = await cardsIn([{ id }], (cards) => {
        const match = scan.cardsWithCode(cards, code)
        isCertain = match.isCertain
        return match.cards
      })
      if (isCertain && isOneCard(found)) return found[0]!
      // We store one number per card and set, but some old sets have two.
      const passcode = await upstream
        .fetchYugiohPasscode(scan.englishCode({ ...code, set: setCode }))
        .catch((err) => (console.error(err), null))
      const [exact] = passcode ? await cardsIn([{ id }], (cards) => cards.filter((c) => c.id === `${id}:${passcode}`)) : []
      if (exact) return exact
      if (isOneCard(found)) return found[0]!
    }
  }
  return null
}

async function mtgByCode(lines: scan.Line[]): Promise<Printing | null> {
  const setCodes = scan.printedSets(lines)
  if (setCodes.length === 0) return null
  const inSets = await db
    .select({ id: sets.id })
    .from(sets)
    .where(and(eq(sets.game, 'MTG'), inArray(sql`upper(${sets.code})`, setCodes)))
    .limit(3)
  const numbers = new Set(scan.printedNumbers(lines))
  const found = await cardsIn(inSets, (cards) => cards.filter((c) => numbers.has(scan.plainNumber(c.collectorNumber))))
  return isOneCard(found) ? found[0]! : null
}

const isOneCard = (found: Printing[]) => new Set(found.map((p) => p.card.name)).size === 1

async function cardsIn(inSets: { id: string }[], pick: (cards: CardRow[]) => CardRow[]): Promise<Printing[]> {
  const found: Printing[] = []
  for (const { id } of inSets) {
    const opened = await getSetWithCards(id)
    if (!opened) continue
    const { name: setName, code: setCode, releaseDate } = opened.set
    found.push(...pick(opened.cards).map((card) => ({ card, setName, setCode, releaseDate })))
  }
  return found
}
