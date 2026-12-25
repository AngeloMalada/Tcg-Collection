import { nameKey } from './names.js'

/*
 * Matches Yu-Gi-Oh! cards to the products of Cardmarket's public product list. That list does not say which
 * rarity a product is, nor what an expansion is called, so both are worked out here.
 */

export type Product = { idProduct: number; name: string; idExpansion: number }
export type Price = { idProduct: number; trend: number | null; avg7?: number | null; avg30: number | null; low: number | null }
export type MagicPrice = Price & Partial<Record<'trend-foil' | 'avg7-foil' | 'avg30-foil' | 'low-foil', number | null>>

/** What a product sold for on average in the last 7 and 30 days. */
export type Averages = { week: number | null; month: number | null }

/** A product as stored: its id, the id of its expansion and its prices in euros. */
export type MarketProduct = { id: number; expansion: number; price: number | null } & Partial<Averages>

const PACKAGING = / (?:Booster Box|Booster|Card Pack|Bundle|Display)$/

/** Expansions are only named by their sealed products, of which some are called something else entirely. */
export function expansionNames(sealed: Product[]): Map<number, string[]> {
  const names = new Map<number, Set<string>>()
  for (const { idExpansion, name } of sealed) {
    const bare = name.replace(/ \((?:\d+ [^)]*|non-sealed)\)$/, '').replace(PACKAGING, '')
    names.set(idExpansion, (names.get(idExpansion) ?? new Set()).add(bare))
  }
  return new Map([...names].map(([id, all]) => [id, [...all]]))
}

/** The trend price, unless it is missing or a glitch: a few are a hundredth of what the card sells for. */
function fairPrice(trend?: number | null, average?: number | null, low?: number | null): number | null {
  const isGlitch = trend && average && Math.max(trend / average, average / trend) > 5
  return (isGlitch ? average : trend) || average || low || null
}

/** The singles by the name they are looked up with, in the order Cardmarket numbers versions. */
export function productsByName(singles: Product[], prices: Price[]): Map<string, MarketProduct[]> {
  const pricesOf = new Map(
    prices.map((p) => [p.idProduct, { price: fairPrice(p.trend, p.avg30, p.low), week: p.avg7 || null, month: p.avg30 || null }]),
  )
  const found = new Map<string, MarketProduct[]>()
  for (const { idProduct: id, name, idExpansion: expansion } of singles.toSorted((a, b) => a.idProduct - b.idProduct)) {
    const key = marketKey(name)
    const products = found.get(key) ?? []
    products.push({ id, expansion, ...(pricesOf.get(id) ?? { price: null }) })
    found.set(key, products)
  }
  return found
}

/** Names that Cardmarket spells another way than our catalog, as it spells them. */
const SPELT: Record<string, string> = {
  'crimson dragon quetzalcoatl': 'crimson dragon quetzacoatl',
  'machine lord ur': 'machine lord ür',
  'marina princess of sunflowers': 'mariña princess of sunflowers',
  'reeshaddoll wendikurhu': 'reeshaddoll wendikuruhu',
  'sorciere de fleur': 'sorcière de fleur',
  'zenet mose nekhbet': 'zenet mose nehkbet',
}

/** What a card is looked up with. Cardmarket writes "Live☆Twin" as one word. */
export function marketKey(cardName: string) {
  const key = words(cardName.replace(/[★☆]/g, '')).join(' ')
  return SPELT[key] ?? key
}

const words = (text: string) =>
  nameKey(text)
    .replace(/['’"]/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)

/** Words that one side adds to a set's name and the other leaves out. */
const FILLER = new Set(['box', 'set', 'volume', 'booster', 'mini', 'the', 'tcg', 'por', 'mega', 'pack', 'tin', 'tins', 'yu', 'gi', 'oh'])
/** Not the English print, which is the one in our catalog. */
const FOREIGN = /\((?:Japanese|OCG|Korean|Chinese|SDP)\b/i
const isNumber = (word: string) => /^\d+$/.test(word)

/** Whether an expansion has no English print. Those that Cardmarket does not name may have one. */
export const isForeign = (names: string[] | undefined) => names !== undefined && names.every((name) => FOREIGN.test(name))

/** Our catalog knows some sets by the name of a promo or reprint with the same code. */
const REPRINT = /(?: Premiere! promotional card| Sneak Peek Participation Cards?|: Super Edition| \(25th Anniversary Edition\))$/i
export const originalSetName = (setName: string) => setName.replace(REPRINT, '')

/** Magic products that look like a card but may not be played, and would often be its cheapest version. */
const NOT_PLAYABLE = /^(?:WCD|Pro Tour 1996|Collectors' Edition|International Edition|30th Anniversary Edition|Oversized)\b/

/** Magic singles as stored (see schema.ts). */
export function magicSingles(singles: Product[], sealed: Product[], prices: MagicPrice[]) {
  const notPlayable = new Set(sealed.filter((p) => NOT_PLAYABLE.test(p.name)).map((p) => p.idExpansion))
  const priceOf = new Map(prices.map((p) => [p.idProduct, p]))
  return singles.map(({ idProduct: id, name, idExpansion }) => {
    const p = priceOf.get(id)
    const isFoilOnly = !p?.trend && !!p?.['trend-foil']
    return {
      id,
      // Without a trend price it is too rare to compare, or an oversized card in a normal expansion.
      nameKey: notPlayable.has(idExpansion) || !(p?.trend || isFoilOnly) ? null : marketKey(name.replace(' / ', ' // ')),
      price: isFoilOnly ? null : fairPrice(p?.trend, p?.avg30, p?.low),
      // Cards without a foil version have foil prices too, from sales that were listed wrongly.
      foilPrice: isFoilOnly || p?.['low-foil'] ? fairPrice(p?.['trend-foil'], p?.['avg30-foil'], p?.['low-foil']) : null,
      week: (isFoilOnly ? p?.['avg7-foil'] : p?.avg7) || null,
      month: (isFoilOnly ? p?.['avg30-foil'] : p?.avg30) || null,
    }
  })
}

/** How well an expansion's name fits a set's, 0–100. */
function fit(set: string, expansion: string): number {
  const [a, b] = [set, expansion].map(words) as [string[], string[]]
  if (a.join() === b.join()) return 100
  if (FOREIGN.test(expansion) && !FOREIGN.test(set)) return 0
  // The same words in another order: "HERO Strike Structure Deck", "Structure Deck: HERO Strike".
  if (a.toSorted().join() === b.toSorted().join()) return 99
  const [setWords, expansionWords] = [a, b].map((w) => w.filter((word) => !FILLER.has(word)).toSorted()) as [string[], string[]]
  if (setWords.length === 0 || expansionWords.length === 0) return 0
  const isTelling = setWords.length >= 2 || /^\d{4}$/.test(setWords[0]!)
  if (isTelling && setWords.join() === expansionWords.join()) return 98 - Math.abs(a.length - b.length)
  // A numbered series without its subtitle: "Hidden Arsenal 4: Trishula's Triumph", "Hidden Arsenal 4".
  const isSeries = expansionWords.length >= 3 && expansionWords.some(isNumber) && !isNumber(b[0]!)
  if (isSeries && expansionWords.every((w) => setWords.includes(w))) return 90
  // One extra word on Cardmarket's side. A number is another set, unless the rest is distinctive enough.
  const extra = expansionWords.filter((w) => !setWords.includes(w))
  const missing = setWords.filter((w) => !expansionWords.includes(w))
  const mayBeNumber = setWords.length >= 4 && !setWords.some(isNumber)
  if (setWords.length >= 2 && missing.length === 0 && extra.length === 1 && (mayBeNumber || !isNumber(extra[0]!))) return 80
  return 0
}

/** The products of a card that are from the set called [setName], given what the expansions are called. */
export function productsInSet(products: MarketProduct[], expansions: Map<number, string[]>, setName: string): MarketProduct[] {
  const scored = [...new Set(products.map((p) => p.expansion))].map((id) => ({
    id,
    score: Math.max(0, ...(expansions.get(id) ?? []).map((name) => fit(setName, name))),
  }))
  const best = Math.max(0, ...scored.map((s) => s.score))
  const fitting = scored.filter((s) => s.score === best)
  // Equally good expansions are different sets, so it is not clear which one is meant.
  return best > 0 && fitting.length === 1 ? products.filter((p) => p.expansion === fitting[0]!.id) : []
}

/**
 * The order in which Cardmarket numbers the rarities of a card in one set, as on
 * https://www.cardmarket.com/en/YuGiOh/Cards/Ash-Blossom-Joyous-Spring/Versions.
 */
const RARITY_ORDER = [
  'common',
  'duel terminal normal parallel rare',
  'rare',
  'super rare',
  'ultra rare',
  'extended art ultra rare',
  'secret rare',
  'starfoil rare',
  'mosaic rare',
  'shatterfoil rare',
  'prismatic secret rare',
  'platinum secret rare',
  'quarter century secret rare',
  'starlight rare',
  "collector's rare",
  'ultimate rare',
  'ghost rare',
  'grand master rare',
]

/** The most common rarity first; those we do not know last. */
export function byRarity(a: { rarity: string }, b: { rarity: string }) {
  const [x, y] = [a, b].map(({ rarity }) => RARITY_ORDER.indexOf(rarity.toLowerCase())) as [number, number]
  return (x < 0 ? RARITY_ORDER.length : x) - (y < 0 ? RARITY_ORDER.length : y)
}

/** Rarities that cost more than any without a number here, each more than those with a lower one. */
const CHASE: Record<string, number> = { 'quarter century secret rare': 1, 'starlight rare': 1, 'ghost rare': 1, 'grand master rare': 2 }
/** These are often worth more than the usual rarities too, but not always. */
const SPECIAL = ["collector's rare", 'ultimate rare']
const USUAL = ['common', 'rare', 'super rare', 'ultra rare', 'secret rare']
const chaseOf = (rarity: string | null) => CHASE[rarity?.toLowerCase() ?? ''] ?? 0

/**
 * Which rarity each of a card's [products] in one set is, or null where that is unclear. Cardmarket
 * numbers them from the most common rarity to the rarest, except in some sets, where the prices tell.
 */
export function raritiesOf(rarities: string[], products: { price: number | null }[]): (string | null)[] {
  const unique = [...new Map(rarities.map((r) => [r.toLowerCase(), r])).entries()]
  const known = unique.every(([key]) => RARITY_ORDER.includes(key))
  const none = Array<null>(products.length).fill(null)
  if (products.length > 1 && !known) return none
  if (products.length === unique.length + 1) return chaseRarities(unique.map(([, rarity]) => rarity), products)
  if (products.length !== unique.length) return none

  const found = unique.toSorted(([a], [b]) => RARITY_ORDER.indexOf(a) - RARITY_ORDER.indexOf(b)).map(([, rarity]) => rarity)
  const price = (i: number) => products[i]!.price
  const swapIf = (isRarer: (a: string, b: string) => boolean, factor: number) => {
    for (let i = 0; i < found.length; i++) {
      // The dearest product that is said to be of a lesser rarity.
      const [dearest] = found
        .flatMap((rarity, j) => (isRarer(found[i]!, rarity) && price(j) ? [j] : []))
        .sort((a, b) => price(b)! - price(a)!)
      if (dearest === undefined || !price(i) || price(dearest)! <= price(i)! * factor) continue
      ;[found[i], found[dearest]] = [found[dearest]!, found[i]!]
    }
  }
  swapIf((a, b) => SPECIAL.includes(a.toLowerCase()) && USUAL.includes(b.toLowerCase()), 3)
  // Collector's and Ultimate Rares can be dearer than all but the rarest.
  swapIf((a, b) => chaseOf(a) > chaseOf(b) && (chaseOf(a) === 2 || !SPECIAL.includes(b.toLowerCase())), 1.5)
  return found
}

/** With one product too many, only the rarest versions stand out: by costing at least twice as much as the next. */
function chaseRarities(rarities: string[], products: { price: number | null }[]): (string | null)[] {
  const found = Array<string | null>(products.length).fill(null)
  if (products.some((p) => !p.price)) return found
  const dearest = products.map((p, i) => ({ i, price: p.price! })).sort((a, b) => b.price - a.price)
  const chase = rarities.filter((r) => chaseOf(r) > 0).sort((a, b) => chaseOf(b) - chaseOf(a))
  if (new Set(chase.map(chaseOf)).size < chase.length) return found
  for (const [n, rarity] of chase.entries()) {
    if (dearest[n]!.price < 2 * dearest[n + 1]!.price) break
    found[dearest[n]!.i] = rarity
  }
  return found
}
