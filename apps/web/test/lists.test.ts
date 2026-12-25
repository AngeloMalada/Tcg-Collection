import { expect, test } from 'vitest'
import { listAsText, totalPrice } from '../lib/lists'

test('a list as text has a line per card, without its versions', () => {
  const entries = [
    { cardName: 'Dark City at Midnight', quantity: 2 },
    { cardName: 'Destiny HERO - Doom Overlord', quantity: 2 },
    { cardName: 'Dark City at Midnight', quantity: 1 },
  ]
  expect(listAsText(entries)).toBe('3x Dark City at Midnight\n2x Destiny HERO - Doom Overlord')
})

test('the total counts every copy, and says what it leaves out', () => {
  const entries = [
    { quantity: 3, price: { amount: 1.5, from: false } },
    { quantity: 1, price: { amount: 2, from: true } },
    { quantity: 2, price: null },
  ]
  expect(totalPrice(entries)).toEqual({ amount: 6.5, unpriced: 2 })
  expect(totalPrice(entries.slice(0, 1))).toEqual({ amount: 4.5, unpriced: 0 })
})
