import type { CollectedCard, Collection } from './types'

/*
 * A collection of thousands of cards on its way to the browser. What many cards have in common is sent
 * once, and the names of the fields are not sent at all.
 */

const SHARED = ['game', 'setId', 'setName', 'setCode', 'rarity', 'cardType'] as const
const OWN = ['id', 'name', 'collectorNumber', 'manaOrStats', 'imageUrl', 'product', 'copies', 'quantity', 'foilQuantity', 'favorite'] as const

type Row = [shared: number[], own: unknown[], price: [number, 0 | 1] | 0]
export type CompactCollection = Omit<Collection, 'cards'> & { texts: unknown[]; rows: Row[] }

export function compact({ cards, ...rest }: Collection): CompactCollection {
  const places = new Map<unknown, number>()
  const place = (value: unknown) => {
    if (!places.has(value)) places.set(value, places.size)
    return places.get(value)!
  }
  const rows = cards.map((card): Row => [
    SHARED.map((key) => place(card[key])),
    OWN.map((key) => card[key]),
    card.price ? [card.price.amount, card.price.from ? 1 : 0] : 0,
  ])
  return { ...rest, texts: [...places.keys()], rows }
}

export function expand({ texts, rows, ...rest }: CompactCollection): Collection {
  const cards = rows.map(
    ([shared, own, price]) =>
      ({
        ...Object.fromEntries(SHARED.map((key, i) => [key, texts[shared[i]!]])),
        ...Object.fromEntries(OWN.map((key, i) => [key, own[i]])),
        price: price ? { amount: price[0], from: price[1] === 1 } : null,
      }) as CollectedCard,
  )
  return { ...rest, cards }
}
