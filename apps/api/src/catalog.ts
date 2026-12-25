import { and, asc, countDistinct, desc, eq, getTableColumns, inArray, isNotNull, sql, sum } from 'drizzle-orm'
import { categoryFor, isUniversesBeyond, yugiohBox, yugiohPreconType } from './categories.js'
import { byRarity, expansionNames, marketKey, productsByName, productsInSet, raritiesOf } from './cardmarket.js'
import { db } from './db.js'
import { cardNames, type CardRow, cards, type Game, marketExpansions, marketProducts, preconCards, type PreconRow, precons, type SetRow, sets, userItems } from './schema.js'
import { changeOwnedDecks } from './items.js'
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
          product: sql`excluded.product`,
          copies: sql`excluded.copies`,
        },
      })
  }
}

/**
 * Gives the rarities of a card in one set an id each. One of them has that of the card alone,
 * `ygo:BPRO:73819701`; the others name their rarity too, `ygo:BPRO:73819701-starlight-rare`.
 *
 * Ids are in people's collections, so they stay what they are: the id without a rarity is of the one it
 * was first stored with, from before there were others, and it stays when YGOPRODeck gives a card another
 * number, that of a different artwork. In a deck it is of the card as it is in the deck, because that is
 * what people have who added the deck.
 */
async function withRarityIds(found: CardRow[]): Promise<CardRow[]> {
  if (found.length === 0) return found
  const known = await db
    .select({ id: cards.id, setId: cards.setId, collectorNumber: cards.collectorNumber, name: cards.name, rarity: cards.rarity })
    .from(cards)
    .where(inArray(cards.setId, [...new Set(found.map((c) => c.setId))]))
  const setNames = await db.select({ id: sets.id, name: sets.name }).from(sets).where(inArray(sets.id, found.map((c) => c.setId)))
  const decks = new Set(setNames.filter((s) => yugiohPreconType(s.name)).map((s) => s.id))
  const firstOnes = known.filter((c) => !setlessId(c.id).includes('-'))
  const byId = new Map(firstOnes.map((c) => [c.id, c]))
  const printingOf = (c: Pick<CardRow, 'setId' | 'collectorNumber' | 'name'>) =>
    `${c.setId}|${c.collectorNumber}|${nameKey(c.name)}`
  const byPrinting = new Map(firstOnes.map((c) => [printingOf(c), c]))
  return [...Map.groupBy(found, (c) => `${c.setId}|${nameKey(c.name)}`).values()].flatMap((group) => {
    const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
    const first = byId.get(group[0]!.id) ?? group.map((c) => byPrinting.get(printingOf(c))).find((c) => c !== undefined)
    const rarities = [...Map.groupBy(group, (c) => c.rarity.toLowerCase()).values()].map(
      // From the set itself rather than another product of it, and by the number we know it by.
      (alike) => {
        const fromSet = alike.filter((c) => c.product === null)
        const choice = fromSet.length > 0 ? fromSet : alike
        return choice.find((c) => c.collectorNumber === first?.collectorNumber) ?? choice[0]!
      },
    )
    const isDeck = decks.has(group[0]!.setId)
    rarities.sort((a, b) => (isDeck ? Number(a.product !== null) - Number(b.product !== null) : 0) || byRarity(a, b))
    const plain = (!isDeck && rarities.find((c) => first && same(c.rarity, first.rarity))) || rarities[0]!
    const id = first?.id ?? plain.id
    return rarities.map((c) => ({ ...c, id: c === plain ? id : `${id}-${c.rarity.toLowerCase().replace(/[^a-z0-9]+/g, '-')}` }))
  })
}

const setlessId = (cardId: string) => cardId.slice(cardId.lastIndexOf(':') + 1)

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
          products: sql`excluded.products`,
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

export async function setsById(ids: string[]) {
  if (ids.length === 0) return []
  return db.select({ id: sets.id, name: sets.name, code: sets.code }).from(sets).where(inArray(sets.id, ids))
}

export async function listPrecons(game?: Game): Promise<CatalogPrecon[]> {
  const rows = await db
    .select()
    .from(precons)
    .where(game && eq(precons.game, game))
    .orderBy(desc(precons.releaseYear), asc(precons.name))
  return rows.map(toCatalogPrecon)
}

const fetchYugiohSet = async (set: SetRow) => withRarityIds(await upstream.fetchYugiohCards(set))

/** Sets from before their products were kept have to be told those before their first download. */
async function withProducts(set: SetRow): Promise<SetRow> {
  if (set.game === 'MTG' || set.products.length > 0) return set
  await saveSets((await upstream.fetchYugiohSets()).sets)
  return (await db.select().from(sets).where(eq(sets.id, set.id)))[0]!
}

/** A set with all its cards, or null if there is no such set. */
export async function getSetWithCards(setId: string): Promise<{ set: CatalogSet; cards: CardRow[] } | null> {
  let [set] = await db.select().from(sets).where(eq(sets.id, setId))
  if (!set) return null
  if (!isLoaded(set)) {
    try {
      set = await withProducts(set)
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
  const rows = await db.select().from(cards).where(eq(cards.setId, setId)).orderBy(asc(cards.collectorNumber), asc(cards.name), asc(cards.id))
  return { set: toCatalogSet(set!), cards: rows }
}

/** Downloads sets and decks again that are outdated and have cards someone owns, as far as there is time. Their prices depend on it. */
export async function reloadOwnedSets(milliseconds = 60_000) {
  const { rows } = await db.execute<{ id: string }>(sql`
    select distinct s.id from ${sets} s
    join user_items i on i.kind = 'collection' and i.data is not null and i.key like s.id || ':%'
    where s.loaded_count is not null and s.loaded_official_count is distinct from s.official_count`)
  const deadline = Date.now() + milliseconds
  for (const { id } of rows) {
    if (Date.now() > deadline) return
    await getSetWithCards(id)
  }
  const decks = await db
    .selectDistinct({ id: precons.id })
    .from(precons)
    .innerJoin(userItems, and(eq(userItems.kind, 'precon_owned'), eq(userItems.key, precons.id), isNotNull(userItems.data)))
    .where(eq(precons.cardsLoaded, false))
  for (const { id } of decks) {
    if (Date.now() > deadline) return
    await getPreconWithCards(id)
  }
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
      await saveDeck(preconId, new Map(deck.map((d) => [d.card.id, d.quantity])))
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

/**
 * New decks come with a few random extra copies of cards that are in the deck too: Secret Rares, or with luck
 * Starlight or Quarter Century Secret Rares. A Secret Rare without such a version is part of the deck.
 */
function withoutBonus(versions: CardRow[]): CardRow[] {
  const isLucky = (c: CardRow) => /starlight|quarter century/i.test(c.rarity)
  if (!versions.some(isLucky)) return versions
  const inDeck = versions.filter((c) => !isLucky(c) && c.rarity !== 'Secret Rare')
  return inDeck.length > 0 ? inDeck : versions.slice(0, 1)
}

/** Speed Duel boxes have a few Secret Rares at random. Those of cards that are not in the box otherwise are always there. */
function withoutRandom(versions: CardRow[]): CardRow[] {
  const commons = versions.filter((c) => c.rarity === 'Common')
  return commons.length > 0 ? commons : versions
}

/** Stores what is in a deck. Whoever added it when we knew less about its contents gets the difference. */
async function saveDeck(preconId: string, contents: Map<string, number>) {
  await db.transaction(async (tx) => {
    const [precon] = await tx.select().from(precons).where(eq(precons.id, preconId)).for('update')
    if (!precon || precon.cardsLoaded) return // another request was faster
    const before = await tx.delete(preconCards).where(eq(preconCards.preconId, preconId)).returning()
    await tx.insert(preconCards).values([...contents].map(([cardId, quantity]) => ({ preconId, cardId, quantity })))
    await tx.update(precons).set({ cardsLoaded: true }).where(eq(precons.id, preconId))
    if (before.length === 0) return
    const difference = new Map(contents)
    for (const { cardId, quantity } of before) difference.set(cardId, (contents.get(cardId) ?? 0) - quantity)
    for (const [cardId, delta] of difference) if (delta === 0) difference.delete(cardId)
    await changeOwnedDecks(tx, preconId, difference)
  })
}

async function fetchDeck(precon: PreconRow): Promise<upstream.DeckCard[]> {
  if (precon.deckFileName) return upstream.fetchMtgDeck(precon.deckFileName, precon.setCode)
  const query = PRECON_QUERIES[precon.id]
  if (query) return (await upstream.fetchMtgCards(precon.setCode, query)).map((card) => ({ card, quantity: 1 }))
  // Yu-Gi-Oh! decks are sold as sets of their own.
  const set = await getSetWithCards(`ygo:${precon.setCode}`)
  // Not from what was known before, if the set could not be downloaded again.
  const [row] = await db.select().from(sets).where(eq(sets.id, `ygo:${precon.setCode}`))
  if (!row || row.loadedOfficialCount === null) return []
  const inDeck = (set?.cards ?? []).filter((card) => card.product === null)
  const pick = !yugiohBox(row.name) ? withoutBonus : upstream.isSpeedDuelBox(row.name) ? withoutRandom : (versions: CardRow[]) => versions
  return [...Map.groupBy(inDeck, (card) => card.name).values()].flatMap(pick).map((card) => ({ card, quantity: card.copies }))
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
    game === 'MTG' ? await upstream.fetchMtgPrintings(name) : await inOurSets(await upstream.fetchYugiohPrintings(name))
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

/** Makes printings of Yu-Gi-Oh! cards part of the catalog, so that lists can show them. */
export async function saveYugiohPrintings(printings: upstream.YugiohPrinting[]): Promise<CardRow[]> {
  const found = await inOurSets(printings)
  await upsertCards(found)
  return found
}

async function inOurSets(printings: upstream.YugiohPrinting[]): Promise<CardRow[]> {
  return withRarityIds((await placeInSets(printings)).map((p) => p.card))
}

/** Which sets of ours printings are from. Several sets can share the code that is in the id. */
async function placeInSets(printings: upstream.YugiohPrinting[]): Promise<{ card: CardRow; setName: string }[]> {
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
    const listed = candidates.find((s) => s.name === setName)
    const set = listed ?? candidates.find((s) => s.code === prefix)
    const code = set?.code ?? prefix
    const product = set && set.name !== setName ? setName : null
    return { card: { ...card, id: `ygo:${code}:${passcode}`, setId: `ygo:${code}`, product }, setName }
  })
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

/**
 * The pages on Cardmarket for a card of ours, and a search for it in case there are none. Those of all
 * rarities in its set, because a scanned code does not tell the rarity, unless only the [exact] one is wanted.
 */
export async function findOnCardmarket(cardId: string, exact = false) {
  let card = (await getCards([cardId])).get(cardId)
  if (!card) {
    await loadMissingCards([cardId])
    card = (await getCards([cardId])).get(cardId)
  }
  if (!card) return null
  const site = `https://www.cardmarket.com/en/${card.game === 'MTG' ? 'Magic' : 'YuGiOh'}/Products`
  const versions = card.game === 'MTG' ? await mtgVersions(card, site) : await yugiohVersions(card, site)
  const ofRarity = exact ? versions.filter((v) => v.rarity?.toLowerCase() === card.rarity.toLowerCase()) : []
  return {
    name: card.name,
    searchUrl: `${site}/Search?searchString=${encodeURIComponent(card.name)}`,
    versions: ofRarity.length > 0 ? ofRarity : versions,
  }
}

async function mtgVersions(card: CardRow, site: string): Promise<MarketVersion[]> {
  const product = await upstream.fetchMtgProduct(card.id.slice(card.id.lastIndexOf(':') + 1))
  if (!product) return []
  return [{ url: `${site}?idProduct=${product.id}`, setName: null, number: null, rarity: card.rarity, price: product.price }]
}

async function yugiohVersions(card: CardRow, site: string): Promise<MarketVersion[]> {
  const [{ products, expansions }, printings] = await Promise.all([
    marketProductsOf(card.name),
    upstream.fetchYugiohPrintings(card.name).then(placeInSets),
  ])
  const raritiesBySet = new Map<string, string[]>()
  for (const { card: printed, setName } of printings) {
    if (printed.setId === card.setId) raritiesBySet.set(setName, [...(raritiesBySet.get(setName) ?? []), printed.rarity])
  }
  const versions = new Map<string, MarketVersion>()
  for (const [setName, rarities] of raritiesBySet) {
    const inSet = productsInSet(products, expansions, setName)
    const rarityOf = raritiesOf(rarities, inSet)
    inSet.forEach(({ id, price }, i) => {
      const url = `${site}?idProduct=${id}`
      if (versions.has(url)) return
      versions.set(url, { url, setName, number: inSet.length > 1 ? i + 1 : null, rarity: rarityOf[i] ?? null, price })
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

/** A card without its text, which is most of it and only shown once a card is opened. */
export type BriefCard = Omit<CardRow, 'description'> & { description?: string }

const { description: _, ...BRIEF } = getTableColumns(cards)

export async function getBriefCards(ids: string[]): Promise<Map<string, BriefCard>> {
  if (ids.length === 0) return new Map()
  const rows = await db.select(BRIEF).from(cards).where(sql`${cards.id} = any(${sql.param(ids)}::text[])`)
  return new Map(rows.map((c) => [c.id, c]))
}

/**
 * Downloads the sets behind cards a device uploaded that we have never served, so the web app can
 * show them. One at a time, to stay within the card databases' rate limits.
 */
export async function loadMissingCards(cardIds: string[]) {
  const official = cardIds.filter((id) => !id.startsWith('custom:'))
  const known = await getBriefCards(official)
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
  /** The rarities the card has under this code, if there are several: the code does not tell which it is. */
  rarities: Printing[]
}

/** The card whose printed code is among these lines of text. */
export async function identify(game: Game, lines: scan.Line[]): Promise<Scanned> {
  const found = game === 'YUGIOH' ? await yugiohByCode(lines) : (await mtgByCode(lines)).slice(0, 1)
  const [printing] = found
  if (!printing) return { name: '', status: 'review', note: 'No card code found on this photo.', printing: null, rarities: [] }
  return { name: printing.card.name, status: 'ready', note: null, printing, rarities: found.length > 1 ? found : [] }
}

/** The English version of a Yu-Gi-Oh! card in any language. */
export async function findEnglish(lines: scan.Line[]): Promise<upstream.EnglishCard | null> {
  for (const passcode of scan.passcodes(lines).slice(0, 3)) {
    const card = await upstream.fetchEnglishCard(passcode)
    if (card) return card
  }
  const [found] = await yugiohByCode(lines, (code) => !scan.isAsian(code))
  return found ? upstream.fetchEnglishCard(Number.parseInt(setlessId(found.card.id), 10)) : null
}

/** The card with one of the codes in [lines], in each of its rarities. */
async function yugiohByCode(lines: scan.Line[], accepts = (_: scan.PrintedCode) => true): Promise<Printing[]> {
  const codes = scan.printedCodes(lines).filter(accepts)
  if (codes.length === 0) return []
  const known = await db.select({ id: sets.id, code: sets.code }).from(sets).where(eq(sets.game, 'YUGIOH'))
  for (const code of codes) {
    for (const { id, code: setCode } of scan.alike(known, code.set, (s) => s.code)) {
      let isCertain = false
      const found = await cardsIn([{ id }], (cards) => {
        const match = scan.cardsWithCode(cards, code)
        isCertain = match.isCertain
        return match.cards
      })
      if (isCertain && isOneCard(found)) return found
      // We store one number per card, set and rarity, but some old sets have two.
      const passcode = await upstream
        .fetchYugiohPasscode(scan.englishCode({ ...code, set: setCode }))
        .catch((err) => (console.error(err), null))
      const exact = passcode ? await cardsIn([{ id }], (cards) => cards.filter((c) => c.id.split('-')[0] === `${id}:${passcode}`)) : []
      if (exact.length > 0) return exact
      if (isOneCard(found)) return found
    }
  }
  return []
}

async function mtgByCode(lines: scan.Line[]): Promise<Printing[]> {
  const setCodes = scan.printedSets(lines)
  if (setCodes.length === 0) return []
  const inSets = await db
    .select({ id: sets.id })
    .from(sets)
    .where(and(eq(sets.game, 'MTG'), inArray(sql`upper(${sets.code})`, setCodes)))
    .limit(3)
  const numbers = new Set(scan.printedNumbers(lines))
  const found = await cardsIn(inSets, (cards) => cards.filter((c) => numbers.has(scan.plainNumber(c.collectorNumber))))
  return isOneCard(found) ? found : []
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
