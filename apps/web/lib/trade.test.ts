import { expect, test } from 'vitest'
import { balanceOf } from './trade'

test('a trade says which side is worth more', () => {
  expect(balanceOf(0, 0, 'joey')).toBe('Choose cards to compare both sides.')
  expect(balanceOf(0.1 + 0.2, 0.3, 'joey')).toBe('Both sides are worth the same.')
  expect(balanceOf(5, 2.5, 'joey')).toBe('You give €2.50 more than you get.')
  expect(balanceOf(1, 12, 'joey')).toBe('joey gives €11.00 more than you do.')
})
