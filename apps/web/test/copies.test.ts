import { expect, it } from 'vitest'
import { unusualAsText, USUAL, usualCopies, withMore } from '../lib/copies'
import { draftBalance, draftCard, tradeKind } from '../lib/trade-draft'

const played = { ...USUAL, condition: 'PL', language: 'FR' } as const

it('splits the usual copies into foil and not foil', () => {
  expect(usualCopies({ quantity: 3, foilQuantity: 1 })).toEqual([
    { ...USUAL, quantity: 2 },
    { ...USUAL, foil: true, quantity: 1 },
  ])
  expect(usualCopies({ quantity: 0, foilQuantity: 0 })).toEqual([])
})

it('adds copies of a kind, and never goes below none', () => {
  const groups = withMore([{ ...USUAL, quantity: 1 }], played, 2)
  expect(groups).toEqual([
    { ...USUAL, quantity: 1 },
    { ...played, quantity: 2 },
  ])
  expect(withMore(groups, played, -5)[1].quantity).toBe(0)
  expect(withMore([], played, -1)).toEqual([])
})

it('names only the copies that are not near mint and English', () => {
  expect(
    unusualAsText([
      { ...USUAL, quantity: 4 },
      { ...played, quantity: 1 },
      { ...played, foil: true, quantity: 1 },
      { ...USUAL, language: 'DE', quantity: 1 },
    ]),
  ).toBe('2 PL FR, 1 DE')
})

it('counts money and leaves out what has no known price', () => {
  const card = { id: 'a', name: 'A', collectorNumber: '1', rarity: '', imageUrl: null }
  const given = [draftCard(card, 'S1', { quantity: 2, price: 3 })]
  const received = [draftCard(card, 'S1', { price: 10 }), draftCard(card, 'S1', { price: 99, foil: true })]
  expect(draftBalance(given, received, 1, 2)).toEqual({ gave: 6, got: 10, result: 3 })
})

it('calls a trade without cards on one side a sale or a purchase', () => {
  expect(tradeKind({ given: [1], received: [] })).toBe('Sale')
  expect(tradeKind({ given: [], received: [1] })).toBe('Purchase')
  expect(tradeKind({ given: [1], received: [1] })).toBe('Trade')
})
