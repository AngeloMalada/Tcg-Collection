import type { Game } from './games'
import type { CardPrice, OwnedCard } from './types'

/** A card as shown; [versions] when it stands for several printings ("Unique cards only"). */
export type ShownCard = OwnedCard & { versions?: OwnedCard[]; price?: CardPrice | null }

const collator = new Intl.Collator('en', { sensitivity: 'base' })
const naturalNumber = (card: Pick<OwnedCard, 'collectorNumber'>) => Number(/\d+/.exec(card.collectorNumber)?.[0] ?? Infinity)
const compare = <T extends string | number>(a: T, b: T) => (a < b ? -1 : a > b ? 1 : 0)

const byNumber = (a: OwnedCard, b: OwnedCard) =>
  compare(naturalNumber(a), naturalNumber(b)) || compare(a.collectorNumber, b.collectorNumber) || compare(a.id, b.id)

/**
 * Condenses every printing of a card within a set into one entry showing the base printing (the
 * lowest number) and the owned copies of all of them.
 */
export function condense(cards: OwnedCard[]): ShownCard[] {
  return [...Map.groupBy(cards, (card) => `${card.setId}|${card.name}`).values()].map((versions) => {
    if (versions.length === 1) return versions[0]!
    const base = versions.toSorted(byNumber)[0]!
    const total = (of: (card: OwnedCard) => number) => versions.reduce((sum, v) => sum + of(v), 0)
    return { ...base, quantity: total((v) => v.quantity), foilQuantity: total((v) => v.foilQuantity), versions }
  })
}

/** The cheapest of [prices], for an entry that stands for all of them. */
export function cheapest(prices: (CardPrice | null)[]): CardPrice | null {
  const known = prices.filter((p) => p !== null)
  if (known.length === 0) return null
  return { amount: Math.min(...known.map((p) => p.amount)), from: prices.length > 1 || known[0]!.from }
}

/** The kinds of copies there can be of a card; without one, those that are not foil go first. */
export type CopyKind = 'foil' | 'regular'
export const copiesOf = (card: Pick<OwnedCard, 'quantity' | 'foilQuantity'>, kind?: CopyKind) =>
  kind === 'foil' ? card.foilQuantity : kind === 'regular' ? card.quantity - card.foilQuantity : card.quantity
/** What [card] has with [delta] more copies. */
export function withCopies<C extends Pick<OwnedCard, 'quantity' | 'foilQuantity'>>(card: C, delta: number, foil = false): C {
  const quantity = Math.max(0, card.quantity + delta)
  return { ...card, quantity, foilQuantity: Math.min(quantity, Math.max(0, card.foilQuantity + (foil ? delta : 0))) }
}

/** Which printing to take a copy from: the one shown if it is owned, else the highest-numbered owned one. */
export function idToRemove(card: ShownCard, kind?: CopyKind): string {
  const owned = card.versions?.filter((v) => copiesOf(v, kind) > 0) ?? []
  return (owned.find((v) => v.id === card.id) ?? owned.toSorted(byNumber).at(-1) ?? card).id
}

function rarityRank(rarity: string): number {
  const has = (...words: string[]) => words.some((w) => rarity.toLowerCase().includes(w))
  if (has('grand master')) return 8
  if (has('quarter century', 'starlight', 'ghost')) return 7
  if (has('mythic', 'secret', 'collector', 'ultimate')) return 6
  if (has('special', 'bonus', 'timeshifted', 'ultra')) return 5
  if (has('super')) return 4
  if (has('uncommon')) return 2
  return has('rare') ? 3 : 1
}

/** Cards without a price come last, whichever way the others go. */
const byPrice = (direction: 1 | -1) => (a: ShownCard, b: ShownCard) =>
  a.price && b.price ? direction * (a.price.amount - b.price.amount) : Number(!a.price) - Number(!b.price)

export const SORTS = {
  number: { label: 'Collector #', short: '#', compare: byNumber },
  name: { label: 'Name (A–Z)', short: 'A–Z', compare: (a, b) => collator.compare(a.name, b.name) },
  nameDesc: { label: 'Name (Z–A)', short: 'Z–A', compare: (a, b) => collator.compare(b.name, a.name) },
  rarity: {
    label: 'Rarity (High → Low)',
    short: 'Rarity',
    compare: (a, b) => rarityRank(b.rarity) - rarityRank(a.rarity) || byNumber(a, b),
  },
  price: { label: 'Price (High → Low)', short: 'Price ↓', compare: (a, b) => byPrice(-1)(a, b) || byNumber(a, b) },
  priceAsc: { label: 'Price (Low → High)', short: 'Price ↑', compare: (a, b) => byPrice(1)(a, b) || byNumber(a, b) },
  owned: { label: 'Owned (Most First)', short: 'Owned', compare: (a, b) => b.quantity - a.quantity || byNumber(a, b) },
} satisfies Record<string, { label: string; short: string; compare: (a: ShownCard, b: ShownCard) => number }>
export type Sort = keyof typeof SORTS

/** Favourites always come first. */
export const sortCards = (cards: ShownCard[], sort: Sort) =>
  cards.toSorted((a, b) => Number(b.favorite) - Number(a.favorite) || SORTS[sort].compare(a, b))

/** What the entries of a collection or list are sorted by; null where an entry has no such thing. */
export type SortFields = {
  name: string
  price: CardPrice | null
  /** Null for any version of a card. */
  card: Pick<OwnedCard, 'rarity' | 'setName' | 'collectorNumber' | 'id'> | null
  quantity: number
  favorite?: boolean
}
type Compare = (a: SortFields, b: SortFields) => number

/** Entries without a value come last, whichever way the others go. */
const nullsLast =
  <T,>(of: (e: SortFields) => T | null | undefined, compareValues: (a: T, b: T) => number): Compare =>
  (a, b) => {
    const [x, y] = [of(a) ?? null, of(b) ?? null]
    return x === null || y === null ? Number(x === null) - Number(y === null) : compareValues(x, y)
  }
const byName: Compare = (a, b) => collator.compare(a.name, b.name)
const priceOf = (e: SortFields) => e.price?.amount

export const ENTRY_SORTS = {
  name: { label: 'Name (A–Z)', short: 'A–Z', compare: byName },
  nameDesc: { label: 'Name (Z–A)', short: 'Z–A', compare: (a, b) => byName(b, a) },
  price: { label: 'Price (High → Low)', short: 'Price ↓', compare: nullsLast(priceOf, (a, b) => b - a) },
  priceAsc: { label: 'Price (Low → High)', short: 'Price ↑', compare: nullsLast(priceOf, (a, b) => a - b) },
  rarity: {
    label: 'Rarity (High → Low)',
    short: 'Rarity',
    compare: nullsLast((e) => e.card && rarityRank(e.card.rarity), (a, b) => b - a),
  },
  set: {
    label: 'Set (A–Z)',
    short: 'Set',
    compare: nullsLast(
      (e) => e.card,
      (a, b) =>
        collator.compare(a.setName, b.setName) ||
        compare(naturalNumber(a), naturalNumber(b)) ||
        compare(a.collectorNumber, b.collectorNumber),
    ),
  },
  copies: { label: 'Copies (Most First)', short: 'Copies', compare: (a, b) => b.quantity - a.quantity },
} satisfies Record<string, { label: string; short: string; compare: Compare }>
export type EntrySort = keyof typeof ENTRY_SORTS

/** Favourites always come first, and equal entries go by name. */
export function sortEntries<T>(entries: T[], sort: EntrySort, fieldsOf: (entry: T) => SortFields): T[] {
  return entries
    .map((entry) => ({ entry, fields: fieldsOf(entry) }))
    .sort(
      ({ fields: a }, { fields: b }) =>
        Number(b.favorite ?? false) - Number(a.favorite ?? false) || ENTRY_SORTS[sort].compare(a, b) || byName(a, b),
    )
    .map(({ entry }) => entry)
}

/** The Android app's rarity colours; light mode has deeper shades that stay readable on white. */
export function rarityColor(game: Game, rarity: string): string {
  const has = (...words: string[]) => words.some((w) => rarity.toLowerCase().includes(w))
  const [light, dark] =
    game === 'MTG'
      ? has('mythic') ? ['#b93a0c', '#f06428']
        : has('uncommon') ? ['#48657e', '#a8c2d8']
        : has('rare') ? ['#8a5a10', '#e5b94c']
        : has('special', 'bonus', 'timeshifted') ? ['#7440e0', '#b884ff']
        : ['#65616e', '#d4d4d8']
      : has('grand master') ? ['#b93a0c', '#f06428']
        : has('quarter century', 'starlight', 'ghost') ? ['#0b6f88', '#7ce8ff']
        : has('secret', 'collector', 'ultimate') ? ['#8a2bd6', '#c084fc']
        : has('ultra') ? ['#8a5a10', '#e5b94c']
        : has('super') ? ['#2159d6', '#93c5fd']
        : has('rare') ? ['#52525b', '#d4d4d8']
        : ['#6a5d84', '#9a8db8']
  return `light-dark(${light}, ${dark})`
}
