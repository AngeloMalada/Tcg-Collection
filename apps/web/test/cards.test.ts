import { expect, test } from 'vitest'
import { cheapest, condense, idToRemove, sortCards } from '../lib/cards'
import type { OwnedCard } from '../lib/types'

const owned = (id: string, name: string, collectorNumber: string, quantity = 0, favorite = false) =>
  ({ id, setId: 's', name, collectorNumber, quantity, favorite, rarity: 'Common' }) as OwnedCard

test('unique cards show the base printing with the copies of all versions', () => {
  const [cat, dog] = condense([owned('c2', 'Cat', '300', 2), owned('c1', 'Cat', '7'), owned('d', 'Dog', '8')])
  expect(cat).toMatchObject({ id: 'c1', quantity: 2 })
  expect(cat!.versions).toHaveLength(2)
  expect(idToRemove(cat!)).toBe('c2') // the base printing is not owned
  expect(dog!.versions).toBeUndefined()
  expect(idToRemove(dog!)).toBe('d')
})

test('cards sort by number as people count, favourites first', () => {
  const cards = [owned('a', 'A', '10'), owned('b', 'B', '9'), owned('c', 'C', '11', 0, true)]
  expect(sortCards(cards, 'number').map((c) => c.id)).toEqual(['c', 'b', 'a'])
  expect(sortCards(cards, 'nameDesc').map((c) => c.id)).toEqual(['c', 'b', 'a'])
})

test('an entry for several versions costs what the cheapest does', () => {
  const price = (amount: number, from = false) => ({ amount, from })
  expect(cheapest([price(2)])).toEqual(price(2))
  expect(cheapest([null, price(2), price(1)])).toEqual(price(1, true))
  expect(cheapest([null])).toBeNull()
})
