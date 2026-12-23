import { expect, test } from 'vitest'
import { condense, idToRemove, sortCards } from '../lib/cards'
import { distance, filter, score, search } from '../lib/search'
import type { OwnedCard } from '../lib/types'

const matches = (query: string, ...fields: string[]) => score(query, fields) !== null

/* The same cases as the Android app's FuzzySearchTest. */
test.each([
  ['bolt', ['Lightning Bolt'], true],
  ['bolt lightning', ['Lightning Bolt'], true],
  ['ash joyous', ['Ash Blossom & Joyous Spring'], true],
  ['blue eyes', ['Blue-Eyes White Dragon'], true],
  ['urzas saga', ["Urza's Saga"], true],
  ['jotun', ['Jötun Grunt'], true],
  ['lightnign bolt', ['Lightning Bolt'], true],
  ['drgon', ['Blue-Eyes White Dragon'], true],
  ['xyz', ['Lightning Bolt'], false],
  ['bolt', ['Counterspell'], false],
  ['bewd', ['Blue-Eyes White Dragon'], true],
  ['lobewd', ['Legend of Blue Eyes White Dragon'], true],
  ['bolt m10', ['Lightning Bolt', 'M10', 'Magic 2010'], true],
])('"%s" in %j: %s', (query, fields, expected) => {
  expect(matches(query, ...fields)).toBe(expected)
})

test('best matches come first, and a blank query keeps everything', () => {
  const names = ['Sol Talisman', 'Solemn Simulacrum', 'Sol Ring', "Ring of Ma'rûf"]
  const find = (query: string) => search(names, query, (n) => [n])
  expect(find('sol ring')[0]).toBe('Sol Ring')
  expect(find('ring')[0]).toBe("Ring of Ma'rûf")
  expect(find('  ')).toEqual(names)
  expect(filter(names, 'sol', (n) => [n])).toEqual(['Sol Talisman', 'Solemn Simulacrum', 'Sol Ring'])
})

test('distance counts swapped letters as one edit and gives up early', () => {
  expect(distance('drgon', 'dragon', 1)).toBe(1)
  expect(distance('lgiht', 'light', 1)).toBe(1)
  expect(distance('abcdef', 'uvwxyz', 2)).toBeNull()
})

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
