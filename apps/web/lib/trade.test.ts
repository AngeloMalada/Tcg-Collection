import { expect, test } from 'vitest'
import { balanceOf, offerAsText } from './trade'

test('a trade says which side is worth more', () => {
  expect(balanceOf(0, 0, 'joey')).toBe('Choose cards to compare both sides.')
  expect(balanceOf(0.1 + 0.2, 0.3, 'joey')).toBe('Both sides are worth the same.')
  expect(balanceOf(5, 2.5, 'joey')).toBe('You give €2.50 more than you get.')
  expect(balanceOf(1, 12, 'joey')).toBe('joey gives €11.00 more than you do.')
})

test('an offer is written from the side of who gets it', () => {
  const card = (cardName: string, quantity: number, foil = false, setCode?: string) => ({ cardName, quantity, foil, card: setCode ? { setCode } : null })
  expect(offerAsText([card('Cat', 2, true, 'FDN'), card('Dog', 0)], [card('Ox', 1)], { give: 5, get: 0.5 })).toBe(
    'Shall we trade?\n\nYou get, worth €5.00:\n2x Cat (FDN) foil\n\nI get, worth €0.50:\n1x Ox',
  )
  expect(offerAsText([], [card('Ox', 1)], { give: 0, get: 0.5 })).toContain('You get: nothing')
})
