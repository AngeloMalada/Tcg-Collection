import { expect, test } from 'vitest'
import { compact, expand } from '../lib/compact'
import type { CollectedCard, Collection } from '../lib/types'

const card: CollectedCard = {
  id: 'mtg:fdn:1', setId: 'mtg:fdn', game: 'MTG', name: 'Cat', collectorNumber: '7', rarity: 'Common', cardType: 'Creature', manaOrStats: '{W}',
  imageUrl: null, product: null, copies: 1, setName: 'Foundations', setCode: 'FDN', quantity: 3, foilQuantity: 1, favorite: false,
  price: { amount: 0.25, from: true },
}
const collection: Collection = {
  pending: 1,
  stats: { copies: 4, unique: 2, uniqueNames: 2, precons: 0 },
  cards: [card, { ...card, id: 'mtg:fdn:2', name: 'Dog', favorite: true, price: null }],
}

test('a collection arrives as it was sent', () => expect(expand(compact(collection))).toEqual(collection))

test('a large collection takes less than half the room', () => {
  const large = { ...collection, cards: Array.from({ length: 1000 }, (_, i) => ({ ...card, id: `mtg:fdn:${i}` })) }
  expect(JSON.stringify(compact(large)).length).toBeLessThan(JSON.stringify(large).length / 2)
})
