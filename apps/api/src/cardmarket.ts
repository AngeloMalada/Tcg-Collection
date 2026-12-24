import { nameKey } from './names.js'

/*
 * Matches Yu-Gi-Oh! cards to the products of Cardmarket's public product list. That list does not say which
 * rarity a product is, nor what an expansion is called, so both are worked out here.
 */

export type Product = { idProduct: number; name: string; idExpansion: number }
export type Price = { idProduct: number; trend: number | null; avg30: number | null; low: number | null }

/** A product as stored: its id, the id of its expansion and its price in euros. */
export type MarketProduct = { id: number; expansion: number; price: number | null }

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

/** The singles by the name they are looked up with, in the order Cardmarket numbers versions. */
export function productsByName(singles: Product[], prices: Price[]): Map<string, MarketProduct[]> {
  const priceOf = new Map(prices.map((p) => [p.idProduct, p.trend || p.avg30 || p.low || null]))
  const found = new Map<string, MarketProduct[]>()
  for (const { idProduct: id, name, idExpansion: expansion } of singles.toSorted((a, b) => a.idProduct - b.idProduct)) {
    const key = marketKey(name)
    const products = found.get(key) ?? []
    products.push({ id, expansion, price: priceOf.get(id) ?? null })
    found.set(key, products)
  }
  return found
}

export const marketKey = (cardName: string) => words(cardName).join(' ')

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
]

/** Which rarity each of a card's [count] products in one set is, or nulls when that is unclear. */
export function raritiesInOrder(rarities: string[], count: number): (string | null)[] {
  const unique = [...new Map(rarities.map((r) => [r.toLowerCase(), r])).entries()]
  const known = unique.every(([key]) => RARITY_ORDER.includes(key))
  if (unique.length !== count || (count > 1 && !known)) return Array<null>(count).fill(null)
  return unique.toSorted(([a], [b]) => RARITY_ORDER.indexOf(a) - RARITY_ORDER.indexOf(b)).map(([, rarity]) => rarity)
}
