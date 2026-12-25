import { waitUntil } from '@vercel/functions'
import { and, count, inArray, isNull, min, sql } from 'drizzle-orm'
import { type Averages, isForeign, magicSingles, type MarketProduct, marketKey, originalSetName, productsInSet, raritiesOf } from './cardmarket.js'
import { refreshMarket } from './catalog.js'
import { db } from './db.js'
import { cards, type Game, magicProductIds, magicProducts, marketExpansions, marketProducts, sets } from './schema.js'
import * as upstream from './upstream.js'

/*
 * What cards cost on Cardmarket: its trend prices, which it publishes once a day.
 */

/** A printing, or any version of the card called [name] when [cardId] is null. */
export type Wanted = { cardId: string | null; name: string; foil: boolean }

/** In euros. [from] when it is the cheapest of several versions. */
export type CardPrice = { amount: number; from: boolean }

/** The prices of [wanted], in the same order; null when Cardmarket has none or it is not known yet. */
export async function findPrices(game: Game, wanted: Wanted[]): Promise<(CardPrice | null)[]> {
  return (await findAllPrices(game, wanted)).map((price) => price && { amount: price.amount, from: price.from })
}

/** The same, waiting for prices that have to be downloaded first. */
export async function findSettledPrices(game: Game, wanted: Wanted[]) {
  const prices = await findPrices(game, wanted)
  if (!pricesPending()) return prices
  await pricesSettled()
  return findPrices(game, wanted)
}

/** The price of one card, with what it sold for on average lately. */
export const findPriceAndAverages = async (game: Game, wanted: Wanted) => (await findAllPrices(game, [wanted], true))[0]!

type FullPrice = CardPrice & Averages

/** Products as short as can be, because popular cards have dozens: [id, expansion, price], and the averages if [full]. */
const shortProducts = (full: boolean) => sql<(number | null)[][]>`(
  select jsonb_agg(jsonb_build_array(p->'id', p->'expansion', p->'price'${full ? sql`, p->'week', p->'month'` : sql``}) order by i)
  from jsonb_array_elements(${marketProducts.products}) with ordinality as t (p, i))`
const fromShort = ([id, expansion, price, week, month]: (number | null)[]): MarketProduct => ({
  id: id!, expansion: expansion!, price: price ?? null, week: week ?? null, month: month ?? null,
})

async function findAllPrices(game: Game, wanted: Wanted[], averages = false): Promise<(FullPrice | null)[]> {
  if (wanted.length === 0) return []
  // Cards of a deck someone typed in are only known by name.
  const cards = wanted.map((w) => (w.cardId?.startsWith('custom:') ? { ...w, cardId: null } : w))
  return game === 'MTG' ? magicPrices(cards) : yugiohPrices(cards, averages)
}

const cheapest = (products: MarketProduct[]): FullPrice | null => {
  const [best] = products.filter((p) => p.price !== null).sort((a, b) => a.price! - b.price!)
  return best ? { amount: best.price!, from: products.length > 1, week: best.week ?? null, month: best.month ?? null } : null
}

/** Work that would keep the visitor waiting; prices show up on a later visit. One at a time. */
const running = new Map<string, Promise<void>>()
function inBackground(name: string, work: () => Promise<unknown>) {
  if (running.has(name)) return
  const job = work().then(
    () => {},
    (err) => console.error(`${name}:`, err),
  )
  running.set(name, job.finally(() => running.delete(name)))
  waitUntil(job)
}

/** Whether some prices are still being downloaded, so that those just found may lack some. */
export const pricesPending = () => running.size > 0
export const pricesSettled = () => Promise.all(running.values())

// --- Yu-Gi-Oh! ---

/** A printing can have several prices too, when it is not clear which product is of which rarity. */
async function yugiohPrices(wanted: Wanted[], averages: boolean) {
  const setIdOf = (cardId: string) => cardId.slice(0, cardId.lastIndexOf(':'))
  const setIds = [...new Set(wanted.flatMap((w) => (w.cardId ? [setIdOf(w.cardId)] : [])))]
  const names = [...new Set(wanted.flatMap((w) => (w.cardId ? [w.name] : [])))]
  const [found, setRows, printings] = await Promise.all([
    db
      .select({ nameKey: marketProducts.nameKey, products: shortProducts(averages) })
      .from(marketProducts)
      .where(inArray(marketProducts.nameKey, [...new Set(wanted.map((w) => marketKey(w.name)))])),
    db
      .select({ id: sets.id, name: sets.name })
      .from(sets)
      .where(inArray(sets.id, setIds)),
    db
      .select({ id: cards.id, setId: cards.setId, name: cards.name, rarity: cards.rarity, product: cards.product })
      .from(cards)
      .where(and(inArray(cards.setId, setIds), sql`${cards.name} = any(${sql.param(names)}::text[])`)),
  ])
  const productsOf = new Map(found.map((r) => [r.nameKey, (r.products ?? []).map(fromShort)]))
  const expansionIds = [...new Set([...productsOf.values()].flat().map((p) => p.expansion))]
  const named = await db.select().from(marketExpansions).where(inArray(marketExpansions.id, expansionIds))
  if (named.length === 0 && (await db.$count(marketExpansions)) === 0) inBackground('Yu-Gi-Oh! prices', refreshMarket)
  const expansions = new Map(named.map((r) => [r.id, r.names]))
  const setNames = new Map(setRows.map((s) => [s.id, s.name]))
  const printingOf = new Map(printings.map((c) => [c.id, c]))
  const alike = Map.groupBy(printings, (c) => `${c.setId}|${c.name}`)
  return wanted.map(({ cardId, name }) => {
    const products = productsOf.get(marketKey(name)) ?? []
    if (!cardId) return cheapest(products.filter((p) => !isForeign(expansions.get(p.expansion))))
    const card = printingOf.get(cardId)
    const setName = card?.product ?? setNames.get(setIdOf(cardId))
    if (!setName) return null
    const exact = productsInSet(products, expansions, setName)
    const inSet = exact.length > 0 ? exact : productsInSet(products, expansions, originalSetName(setName))
    // Cardmarket sells many promos as another version of the card in the set itself.
    const isOwn = (c: { product: string | null }) => exact.length === 0 || c.product === card?.product
    const rarities = raritiesOf((card ? alike.get(`${card.setId}|${card.name}`)! : []).filter(isOwn).map((c) => c.rarity), inSet)
    const ofRarity = inSet.filter((_, i) => rarities[i] && rarities[i] === card?.rarity)
    // Not the price of what is known to be another rarity.
    const unclear = inSet.filter((_, i) => !rarities[i])
    return cheapest(ofRarity.length > 0 ? ofRarity : unclear.length > 0 ? unclear : inSet)
  })
}

// --- Magic ---

async function magicPrices(wanted: Wanted[]) {
  const scryfallId = (cardId: string) => cardId.slice(cardId.lastIndexOf(':') + 1)
  const productIds = await findProductIds([...new Set(wanted.flatMap((w) => (w.cardId ? [scryfallId(w.cardId)] : [])))])
  const [printings, byName] = await Promise.all([
    db.select().from(magicProducts).where(inArray(magicProducts.id, [...productIds.values()])),
    db
      .select({
        nameKey: magicProducts.nameKey,
        price: min(magicProducts.price),
        foilPrice: min(magicProducts.foilPrice),
        versions: count(magicProducts.price),
        foils: count(magicProducts.foilPrice),
      })
      .from(magicProducts)
      .where(inArray(magicProducts.nameKey, [...new Set(wanted.filter((w) => !w.cardId).map((w) => marketKey(w.name)))]))
      .groupBy(magicProducts.nameKey),
  ])
  if (printings.length === 0 && byName.length === 0 && (await db.$count(magicProducts)) === 0) {
    inBackground('Magic prices', refreshMagicPrices) // before any daily refresh
  }
  const byId = new Map(printings.map((p) => [p.id, { ...p, versions: 1, foils: 1 }]))
  const cheapestOf = new Map(byName.map((p) => [p.nameKey, { ...p, week: null, month: null }]))
  return wanted.map(({ cardId, name, foil }) => {
    const found = cardId ? byId.get(productIds.get(scryfallId(cardId)) ?? 0) : cheapestOf.get(marketKey(name))
    if (!found) return null
    // Some cards exist in foil only, without anyone marking them as such.
    const [amount, versions] = foil || found.price === null ? [found.foilPrice, found.foils] : [found.price, found.versions]
    if (amount === null) return null
    // These are of the version that is not foil, unless there is no such version.
    const { week, month } = foil && found.price !== null ? { week: null, month: null } : found
    return { amount, from: versions > 1, week, month }
  })
}

const PER_REQUEST = 75
/** As many as can be looked up while someone waits: about a second. */
const AT_ONCE = 4 * PER_REQUEST

/** The Cardmarket products of cards by Scryfall id. */
async function findProductIds(scryfallIds: string[]): Promise<Map<string, number>> {
  if (scryfallIds.length === 0) return new Map()
  const rows = await db
    .select()
    .from(magicProductIds)
    .where(sql`${magicProductIds.scryfallId} = any(${sql.param(scryfallIds)}::text[])`)
  const found = new Map(rows.map((r) => [r.scryfallId, r.productId]))
  const missing = scryfallIds.filter((id) => !found.has(id) && /^[0-9a-f-]{36}$/.test(id))
  const looked = await lookUpProductIds(missing.slice(0, AT_ONCE)).catch((err) => (console.error('Scryfall:', err), []))
  for (const [id, product] of looked) found.set(id, product)
  if (missing.length > AT_ONCE) inBackground('Cardmarket ids', () => lookUpProductIds(missing.slice(AT_ONCE)))
  return new Map([...found].filter((entry): entry is [string, number] => entry[1] !== null))
}

async function lookUpProductIds(scryfallIds: string[]) {
  const found: [string, number | null][] = []
  for (let i = 0; i < scryfallIds.length; i += PER_REQUEST) {
    if (i > 0) await new Promise((r) => setTimeout(r, 100)) // Scryfall asks for 50–100 ms between requests
    const part = [...(await upstream.fetchMtgProductIds(scryfallIds.slice(i, i + PER_REQUEST)))]
    await db
      .insert(magicProductIds)
      .values(part.map(([scryfallId, productId]) => ({ scryfallId, productId })))
      .onConflictDoNothing()
    found.push(...part)
  }
  return found
}

/** Downloads the prices of all Magic cards. */
export async function refreshMagicPrices() {
  const { singles, sealed, prices } = await upstream.fetchCardmarket('MTG')
  const rows = magicSingles(singles, sealed, prices)
  for (let i = 0; i < rows.length; i += 5000) {
    await db
      .insert(magicProducts)
      .values(rows.slice(i, i + 5000))
      .onConflictDoUpdate({
        target: magicProducts.id,
        set: { nameKey: sql`excluded.name_key`, price: sql`excluded.price`, foilPrice: sql`excluded.foil_price`, week: sql`excluded.week`, month: sql`excluded.month` },
        setWhere: sql`(${magicProducts.nameKey}, ${magicProducts.price}, ${magicProducts.foilPrice}, ${magicProducts.week}, ${magicProducts.month}) is distinct from (excluded.name_key, excluded.price, excluded.foil_price, excluded.week, excluded.month)`,
      })
  }
  // Cards that Cardmarket did not have may be there by now.
  await db.delete(magicProductIds).where(isNull(magicProductIds.productId))
}
