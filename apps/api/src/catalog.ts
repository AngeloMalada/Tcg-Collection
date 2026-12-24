import { and, asc, countDistinct, desc, eq, getTableColumns, inArray, sql, sum } from 'drizzle-orm'
import { categoryFor, isUniversesBeyond } from './categories.js'
import { expansionNames, marketKey, productsByName, productsInSet, raritiesInOrder } from './cardmarket.js'
import { db } from './db.js'
import { cardNames, type CardRow, cards, type Game, marketExpansions, marketProducts, preconCards, type PreconRow, precons, type SetRow, sets } from './schema.js'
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
    return { card: { ...card, id: `ygo:${code}:${passcode}`, setId: `ygo:${code}` }, setName }
  })
}

// --- Cardmarket ---

async function refreshMarket() {
  const { singles, sealed, prices } = await upstream.fetchYugiohProducts()
  const expansions = [...expansionNames(sealed)].map(([id, names]) => ({ id, names }))
  for (const part of chunk(expansions)) {
    await db
      .insert(marketExpansions)
      .values(part)
      .onConflictDoUpdate({ target: marketExpansions.id, set: { names: sql`excluded.names` } })
  }
  const products = [...productsByName(singles, prices)].map(([nameKey, products]) => ({ nameKey, products }))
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
  /** Empty when nothing on the photo looks like a card. */
  name: string
  /**
   * `ready` when card and printing are certain, `version` when the printing has to be picked, and
   * `review` when the name is a guess.
   */
  status: 'ready' | 'version' | 'review'
  /** Why it needs a look, for the user. */
  note: string | null
  printing: Printing | null
}

/** Below this the title is a guess. */
const SURE = 80

/** Works out which card has these lines of text on it, and which printing of it. */
export async function identify(game: Game, lines: scan.Line[]): Promise<Scanned> {
  const title = scan.matchTitle(game, lines, await allNames(game))
  const sure = title.confidence >= SURE
  // Magic cards only show a set and a number, and that takes the whole set to look up.
  let numbered = game === 'YUGIOH' || !sure ? await printingsByNumber(game, lines) : []

  const same = numbered.find((p) => p.card.name === title.name)
  if (same) return { name: title.name, status: 'ready', note: null, printing: same }

  const passcodeName = game === 'YUGIOH' ? await nameByPasscode(lines) : null
  if (passcodeName && numbered.some((p) => p.card.name === passcodeName)) {
    numbered = numbered.filter((p) => p.card.name === passcodeName)
  }
  const names = [...new Set([...numbered.map((p) => p.card.name), ...(passcodeName ? [passcodeName] : [])])]
  const byNumber = names
    .map((name) => ({ name, similarity: scan.titleSimilarity(name, lines) }))
    .sort((a, b) => b.similarity - a.similarity)[0]
  const printingOf = async (name: string) => {
    const printing = numbered.find((p) => p.card.name === name)
    if (printing) return printing
    // Without the printings, the name is still worth having.
    const all = await findPrintings(game, name).catch((err) => (console.error(`No printings of ${name}:`, err), []))
    return pickPrinting(game, lines, all)
  }

  if (byNumber && (byNumber.name === title.name || byNumber.similarity >= 75)) {
    const printing = await printingOf(byNumber.name)
    return { name: byNumber.name, status: printing ? 'ready' : 'version', note: null, printing }
  }
  if (sure) {
    const printing = await printingOf(title.name)
    if (byNumber) {
      const note = `The number on the card belongs to ${byNumber.name}.`
      return { name: title.name, status: 'review', note, printing }
    }
    return { name: title.name, status: printing ? 'ready' : 'version', note: null, printing }
  }
  if (byNumber) {
    const printing = await printingOf(byNumber.name)
    // A Yu-Gi-Oh! set code belongs to one card, so the title is not needed: it may be in another language.
    if (game === 'YUGIOH' && names.length === 1 && numbered.length > 0) {
      return { name: byNumber.name, status: 'ready', note: null, printing }
    }
    const note = 'Found by its number; the title could not be read.'
    return { name: byNumber.name, status: 'review', note, printing }
  }
  if (title.confidence < 50) return { name: '', status: 'review', note: 'No card found on this photo.', printing: null }
  const printing = await printingOf(title.name)
  return { name: title.name, status: 'review', note: 'The title was hard to read.', printing }
}

/** The printings whose set and number are on the card. */
async function printingsByNumber(game: Game, lines: scan.Line[]): Promise<Printing[]> {
  const codes = scan.printedCodes(lines)
  const setCodes = game === 'YUGIOH' ? codes.map((c) => c.set) : scan.printedSets(lines)
  if (setCodes.length === 0) return []
  const known = await db
    .select()
    .from(sets)
    .where(and(eq(sets.game, game), inArray(sql`upper(${sets.code})`, setCodes)))
    .limit(3)
  const wanted = new Set(
    game === 'YUGIOH' ? codes.map((c) => `${c.set}-${c.number}`) : scan.printedNumbers(lines),
  )
  const keyOf = game === 'YUGIOH' ? scan.codeKey : scan.plainNumber
  const found: Printing[] = []
  for (const { id } of known) {
    const opened = await getSetWithCards(id).catch((err) => (console.error(`Could not load ${id}:`, err), null))
    if (!opened) continue
    const { name: setName, code: setCode, releaseDate } = opened.set
    for (const card of opened.cards) {
      if (wanted.has(keyOf(card.collectorNumber))) found.push({ card, setName, setCode, releaseDate })
    }
  }
  return found
}

async function nameByPasscode(lines: scan.Line[]): Promise<string | null> {
  for (const passcode of scan.printedPasscodes(lines).slice(0, 2)) {
    const name = await upstream.fetchYugiohNameByPasscode(passcode).catch((err) => (console.error(err), null))
    if (name) return name
  }
  return null
}

/** Which of a card's printings the photo shows, or null if that is not clear. */
function pickPrinting(game: Game, lines: scan.Line[], printings: Printing[]): Printing | null {
  if (printings.length === 1) return printings[0]!
  if (game === 'YUGIOH') {
    // The number was not found as it was read, so take the one of this card that is most like it.
    const read = scan.printedCodes(lines).map((c) => `${c.set}-${c.number}`)
    const likeness = (p: Printing) => Math.max(0, ...read.map((c) => scan.ratio(c, scan.codeKey(p.card.collectorNumber))))
    return scan.clearBest(printings, likeness, 80) ?? null
  }
  const setCodes = new Set(scan.printedSets(lines))
  const inSet = printings.filter((p) => setCodes.has(p.setCode.toUpperCase()))
  if (inSet.length === 1) return inSet[0]!
  const numbers = new Set(scan.printedNumbers(lines))
  const numbered = inSet.filter((p) => numbers.has(scan.plainNumber(p.card.collectorNumber)))
  return numbered.length === 1 ? numbered[0]! : null
}
