import { expect, test } from 'vitest'
import { matches } from '../src/trade.js'

const offer = (cardId: string | null, quantity: number, listed = true) => ({ cardId, cardName: 'Cat', foil: false, quantity, listed })
const want = (cardId: string | null, quantity: number) => ({ cardId, cardName: 'cat', foil: false, quantity })
const result = (offers: ReturnType<typeof offer>[], wants: ReturnType<typeof want>[]) =>
  matches(offers, wants).map((m) => [m.cardId, m.quantity, m.suggested])

test('no more copies are suggested than are wanted in all versions together', () => {
  expect(result([offer('a', 3), offer('b', 1), offer('c', 4, false)], [want(null, 2)])).toEqual([['a', 2, 2], ['b', 1, 0], ['c', 2, 0]])
  // The one that has to be version a goes first, and leaves the other for b.
  expect(result([offer('a', 1), offer('b', 5)], [want(null, 1), want('a', 1)])).toEqual([['a', 1, 1], ['b', 1, 1]])
  expect(result([offer('a', 1)], [want('b', 1)])).toEqual([])
  expect(result([offer(null, 1)], [want('b', 3), want('b', 2)])).toEqual([[null, 1, 1]])
})
