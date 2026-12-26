import { expect, test } from 'vitest'
import { parseFile, toCsv } from '../src/transfer.js'

const read = (text: string) => parseFile(text).map((r) => [r.quantity, r.name, r.setCode, r.number, r.id])

test('what is written can be read again', () => {
  const card = { id: 'mtg:c21:1', name: 'Fire // "Ice", the', setCode: 'C21', setName: 'Commander, 2021', collectorNumber: '007', rarity: 'Rare' }
  const file = toCsv([
    { ...card, quantity: 3, foil: false, condition: 'NM', language: 'EN' },
    { ...card, quantity: 1, foil: true, condition: 'LP', language: 'JA' },
  ])
  expect(read(file)).toEqual([[3, card.name, 'C21', '007', card.id], [1, card.name, 'C21', '007', card.id]])
  expect(parseFile(file).map((r) => [r.foil, r.condition, r.language])).toEqual([[false, 'NM', 'EN'], [true, 'LP', 'JA']])
})

test.each([
  ['a byte order mark and semicolons', '\uFEFFName;Edition;Count\nSol Ring;C21;2', [[2, 'Sol Ring', 'C21', '', '']]],
  ['rows of zero, and none', 'Name,Quantity\nSol Ring,0\n,3\nOpt,', [[1, 'Opt', '', '', '']]],
  ['a decklist with sets', '3x Sol Ring (C21) 263 *F*\n\n1 Dark Hole (SDK-022)', [[3, 'Sol Ring', 'C21', '263', ''], [1, 'Dark Hole', 'SDK-022', '', '']]],
  ['a decklist with commas in names', '1 Atraxa, Praetors\' Voice (C16) 28', [[1, "Atraxa, Praetors' Voice", 'C16', '28', '']]],
  ['the first line of Dragon Shield', '"sep=,"\r\nQuantity,Card Name,Set Code,Card Number\r\n2,Sol Ring,C21,263', [[2, 'Sol Ring', 'C21', '263', '']]],
  ['only names', 'Kuriboh', [[1, 'Kuriboh', '', '', '']]],
])('reads %s', (_, text, rows) => expect(read(text)).toEqual(rows))

test.each([
  ['Name,Foil', ['foil', 'etched', 'true', '', 'normal', 'false', 'Non-Foil']],
  ['Name,Printing', ['Foil', 'Etched Foil', 'Yes', 'Normal', 'nonfoil', 'No', '-']],
])('knows foil cards by "%s"', (header, values) => {
  const rows = parseFile([header, ...values.map((v) => `Opt,${v}`)].join('\n'))
  expect(rows.map((r) => r.foil)).toEqual([true, true, true, false, false, false, false])
})

test('knows foil cards in a decklist', () => {
  const rows = parseFile('1 Sol Ring (C21) 263 *F*\n1 Opt (DOM) 60 (foil)\n1 Foil (UMA) 57')
  expect(rows.map((r) => [r.name, r.setCode, r.number, r.foil])).toEqual([
    ['Sol Ring', 'C21', '263', true], ['Opt', 'DOM', '60', true], ['Foil', 'UMA', '57', false],
  ])
})

test('knows conditions and languages as other apps write them', () => {
  const rows = parseFile(['Name,Condition,Language', 'Opt,NearMint,English', 'Opt,lightly_played,jp', 'Opt,Mint (M),de', 'Opt,Moderately Played,Korean', 'Opt,Damaged,', 'Opt,,'].join('\n'))
  expect(rows.map((r) => `${r.condition} ${r.language}`)).toEqual(['NM EN', 'LP JA', 'MT DE', 'PL KO', 'PO EN', 'NM EN'])
})
