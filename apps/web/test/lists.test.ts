import { expect, test } from 'vitest'
import { listAsText } from '../lib/lists'

test('a list as text has a line per card, without its versions', () => {
  const entries = [
    { cardName: 'Dark City at Midnight', quantity: 2 },
    { cardName: 'Destiny HERO - Doom Overlord', quantity: 2 },
    { cardName: 'Dark City at Midnight', quantity: 1 },
  ]
  expect(listAsText(entries)).toBe('3x Dark City at Midnight\n2x Destiny HERO - Doom Overlord')
})
