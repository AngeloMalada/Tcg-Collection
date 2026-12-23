import { expect, test } from 'vitest'
import { decodeLink, encodeLink, formatText, parseLine, parseText, readList, type SharedLine, toHash } from '../lib/shared-list'

/* The same cases as the Android app's CardListsTest, because both must read each other's lists. */

const card = (quantity: number, name: string, setCode: string | null = null, collectorNumber: string | null = null, foil = false): SharedLine => ({
  quantity, name, setCode, collectorNumber, foil,
})

test('text round-trips the list type, game and printings', () => {
  const text = formatText('WANT', 'MTG', [
    card(1, 'Sol Ring', 'C21', '263'),
    card(2, 'Lightning Bolt', 'M10', '146'),
    card(0, 'Ignored', 'X', '1'),
  ])
  expect(text).toBe('TCG Vault · Want list · Magic: The Gathering\n2x Lightning Bolt [M10 #146]\n1x Sol Ring [C21 #263]')
  expect(parseText(text)).toEqual({
    listType: 'WANT',
    game: 'MTG',
    lines: [card(2, 'Lightning Bolt', 'M10', '146'), card(1, 'Sol Ring', 'C21', '263')],
  })
})

test('reads hand-written and exported lists', () => {
  const text = `My trades (yugioh):
3 Ash Blossom & Joyous Spring
- 2x Called by the Grave
• Infinite Impermanence
1 Sol Ring (C21) 263 *F*
Sideboard:
1X Maxx "C" [RA01 #EN008]`
  expect(parseText(text)).toEqual({
    listType: 'TRADE',
    game: 'YUGIOH',
    lines: [
      card(3, 'Ash Blossom & Joyous Spring'),
      card(2, 'Called by the Grave'),
      card(1, 'Infinite Impermanence'),
      card(1, 'Sol Ring', 'C21', '263', true),
      card(1, 'Maxx "C"', 'RA01', 'EN008'),
    ],
  })
  expect(parseText('Trade Routes\n2 Wanted Scoundrels')).toEqual({
    listType: null,
    game: null,
    lines: [card(1, 'Trade Routes'), card(2, 'Wanted Scoundrels')],
  })
  const holo = formatText('TRADE', 'YUGIOH', [card(1, 'Dark Magician', 'LOB', 'LOB-EN005', true)])
  expect(holo).toMatch(/1x Dark Magician \[LOB #LOB-EN005\] \*Holo\*$/)
  expect(parseText(holo).lines).toEqual([card(1, 'Dark Magician', 'LOB', 'LOB-EN005', true)])
  expect(parseLine('-')).toBeNull()
})

test('links are short and round-trip printings, any version and holo', async () => {
  const link = await encodeLink('WANT', 'YUGIOH', [
    card(2, 'Ash Blossom & Joyous Spring', 'RA01', 'RA01-EN008'),
    card(1, 'Pot of Greed', 'LOB', 'LOB-EN119', true),
    card(3, 'Maxx "C"'),
  ])
  expect(link).toMatch(/^https:\/\/angelomalada\.github\.io\/Tcg-Collection\/list\/#z=/)
  expect(link.length).toBeLessThan(120)
  expect(await decodeLink(`Here's my list: ${link} — have a look!`)).toEqual({
    listType: 'WANT',
    game: 'YUGIOH',
    lines: [card(2, '', 'RA01', 'RA01-EN008'), card(1, '', 'LOB', 'LOB-EN119', true), card(3, 'Maxx "C"')],
  })
})

test('links use the plain form when they can', async () => {
  const link = await encodeLink('TRADE', 'MTG', [card(4, 'Lightning Bolt', 'M10', '146'), card(1, 'Sol Ring', 'C21', '263', true)])
  expect(link).toBe('https://angelomalada.github.io/Tcg-Collection/list/#r=TM_4.M10.146_1~.C21.263')
  const lines = [card(4, '', 'M10', '146'), card(1, '', 'C21', '263', true)]
  expect((await decodeLink(link))?.lines).toEqual(lines)
  expect((await decodeLink('tcgvault://list?r=TM_4.M10.146_1~.C21.263.'))?.lines).toEqual(lines)
})

test('pasted text and links open through the address of the list page', async () => {
  const text = 'TCG Vault · Want list · Yu-Gi-Oh!\n1x Pot of Greed'
  const hash = await toHash(text)
  expect(hash).toMatch(/^d=/)
  // d= is also what version 1.1.x of the Android app sent.
  for (const link of [`tcgvault://list?${hash}`, `https://example.com/list#${hash}`, `angelomalada.github.io/Tcg-Collection/list/#${hash}`]) {
    expect(await decodeLink(link)).toEqual(parseText(text))
  }
  expect(await toHash('see tcgvault://list?r=TM_4.M10.146')).toBe('r=TM_4.M10.146')
})

test('damaged links are not lists', async () => {
  for (const link of ['2x Sol Ring', 'tcgvault://list?d=AAAA', 'tcgvault://list?z=AAAA', 'tcgvault://list?r=XX_1.M10.146']) {
    expect(await decodeLink(link)).toBeNull()
  }
  expect((await readList('2x Sol Ring')).lines).toHaveLength(1)
})
