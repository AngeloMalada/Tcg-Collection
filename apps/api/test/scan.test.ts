import { expect, test } from 'vitest'
import * as scan from '../src/scan.js'

const lines = (...texts: string[]) => texts.map((text, i) => ({ text, x: 0, y: i * 10, height: 8 }))

test('ratio is the share of common characters', () => {
  expect(scan.ratio('POT OF GREED', 'POT OF GREED')).toBe(100)
  expect(scan.ratio('ABCD', 'ABXD')).toBe(75)
  expect(scan.ratio('ABCD', 'ABXD', 80)).toBe(0) // gives up early
  expect(scan.ratio('', '')).toBe(0)
})

test('set codes match in every language and with misread digits', () => {
  expect(scan.printedCodes(lines('LOB-EN005', 'MP25 - DE2O1', 'SDK-001', 'ATK/3000 DEF/2500')).map((c) => c.text)).toEqual([
    'LOB-EN005', 'MP25-DE2O1', 'SDK-001',
  ])
  expect(scan.codeKey('MP25-DE2O1')).toBe('MP25-201')
  expect(scan.codeKey('SDK-001')).toBe('SDK-001')
  expect(scan.codeKey('LOB-89631139')).toBe('LOB-89631139')
})

test('passcodes and Magic collector lines', () => {
  expect(scan.printedPasscodes(lines('89631139 1st Edition', '123456789', '5514452O'))).toEqual(['89631139', '55144520'])
  expect(scan.printedSets(lines('FDN • EN  Some Artist', 'MH3·EN', 'BLB EN', 'Flying'))).toEqual(['FDN', 'MH3', 'BLB'])
  expect(scan.printedNumbers(lines('R 0123', '045/281 C'))).toEqual(['123', '45'])
  expect(scan.plainNumber('007')).toBe('7')
})

test('titles are found with typos, in two pieces, and above the text of the card', () => {
  const names = ['Blue-Eyes White Dragon', 'Blue-Eyes Ultimate Dragon', 'Pot of Greed', 'Lifelink', 'Ajani, Caller // Ajani, Hero']
  const match = (game: 'YUGIOH' | 'MTG', ...texts: string[]) => scan.matchTitle(game, lines(...texts), names)
  expect(match('YUGIOH', 'BLUE-EYES WHlTE DRAGON', '[Dragon/Normal]').name).toBe('Blue-Eyes White Dragon')
  expect(match('YUGIOH', 'BLUE-EYES', 'WHITE DRAGON').name).toBe('Blue-Eyes White Dragon')
  expect(match('MTG', 'Ajani, Cailer', 'Creature', 'Lifelink').name).toBe('Ajani, Caller // Ajani, Hero')
  const row = [{ text: 'GREED', x: 90, y: 10, height: 8 }, { text: 'POT OF', x: 0, y: 11, height: 8 }]
  expect(scan.matchTitle('YUGIOH', row, names)).toEqual({ name: 'Pot of Greed', confidence: 100 })
  expect(match('YUGIOH', '12')).toEqual({ name: '', confidence: 0 })
})
