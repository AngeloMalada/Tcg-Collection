import { expect, test } from 'vitest'
import * as scan from '../src/scan.js'

const codes = (text: string) => scan.printedCodes([{ text }]).map((c) => `${c.set}-${c.number}`)

test.each([
  ['LOB-EN005', 'LOB-005'],
  ['MP25 - DE201', 'MP25-201'],
  ['SDK-001', 'SDK-001'],
  ['SHSP-ENSE1', 'SHSP-SE1'],
  // As read on real photos of RA02-EN023.
  ['RA02-L:N023', 'RA02-023'],
  ['RA02-L:023', 'RA02-023'],
  ['RA02-LK023', 'RA02-023'],
  ['RA02 EN023', 'RA02-023'],
  ['RA02EN023', 'RA02-023'],
  ['LOB-EN005 1st Edition', 'LOB-005'],
])('the code %s', (text, code) => {
  expect(new Set(codes(text))).toEqual(new Set([code]))
})

test('other text on cards is no code', () => {
  expect(['ATK/3000 DEF/2500', '89631139 1st Edition', 'once per turn. While', '[Dragon/Fusion/Effect]'].flatMap(codes)).toEqual([])
})

test('numbers match with misread digits, and old regions have their own', () => {
  const cards = ['SDK-036', 'SDK-E036', 'SDK-E012', 'SDK-101'].map((collectorNumber) => ({ collectorNumber }))
  const find = (text: string) =>
    scan.printedCodes([{ text }]).flatMap((code) => scan.cardsWithCode(cards, code).cards).map((c) => c.collectorNumber)
  expect(find('SDK-036')).toEqual(['SDK-036'])
  expect(find('SDK-G036')).toEqual(['SDK-E036'])
  expect(find('SDK-DE012')).toEqual(['SDK-E012'])
  expect(find('SDK-IOL')).toEqual(['SDK-101'])
  expect(find('SDK-099')).toEqual([])
})

test('Magic collector lines', () => {
  const lines = (...texts: string[]) => texts.map((text) => ({ text }))
  expect(scan.printedSets(lines('FDN • EN  Some Artist', 'MH3·EN', 'BLB EN', 'Flying'))).toEqual(['FDN', 'MH3', 'BLB'])
  expect(scan.printedNumbers(lines('create a 1/1 Cat', '3/2', 'U0004', '2024 Wizards'))).toEqual(['4'])
  expect(scan.printedNumbers(lines('draw 2 cards', '045/281 C'))).toEqual(['45'])
  expect(scan.printedNumbers(lines('draw 2 cards', 'M 12'))).toEqual(['12'])
  expect(scan.printedNumbers(lines('Flying', '12'))).toEqual(['12'])
  expect(scan.plainNumber('007')).toBe('7')
})

test('the number that is the same in every language', () => {
  const read = (...texts: string[]) => scan.passcodes(texts.map((text) => ({ text })))
  expect(read('89631139', 'ATK/3000 DEF/2500', '©1996 KAZUKI TAKAHASHI')).toEqual([89631139])
  expect(read('8963 1139 1. Auflage', 'O4007O83')).toEqual([89631139, 4007083])
  expect(read('BLESSING', '123456789', 'RA02-DE023')).toEqual([])
  const isAsian = (text: string) => scan.printedCodes([{ text }]).map(scan.isAsian)[0]
  expect(['DUNE-JP001', 'DUNE-KR001', 'DUNE-DE001', 'LOB-G001', 'LOB-001'].map(isAsian)).toEqual([true, true, false, false, false])
})
