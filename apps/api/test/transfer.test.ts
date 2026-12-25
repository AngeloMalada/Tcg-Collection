import { expect, test } from 'vitest'
import { parseFile, toCsv } from '../src/transfer.js'

const read = (text: string) => parseFile(text).map((r) => [r.quantity, r.name, r.setCode, r.number, r.id])

test('what is written can be read again', () => {
  const card = { id: 'mtg:c21:1', name: 'Fire // "Ice", the', setCode: 'C21', setName: 'Commander, 2021', collectorNumber: '007', rarity: 'Rare' }
  expect(read(toCsv([{ ...card, quantity: 3 }]))).toEqual([[3, card.name, 'C21', '007', card.id]])
})

test.each([
  ['a byte order mark and semicolons', '\uFEFFName;Edition;Count\nSol Ring;C21;2', [[2, 'Sol Ring', 'C21', '', '']]],
  ['rows of zero, and none', 'Name,Quantity\nSol Ring,0\n,3\nOpt,', [[1, 'Opt', '', '', '']]],
  ['a decklist with sets', '3x Sol Ring (C21) 263 *F*\n\n1 Dark Hole (SDK-022)', [[3, 'Sol Ring', 'C21', '263', ''], [1, 'Dark Hole', 'SDK-022', '', '']]],
  ['a decklist with commas in names', '1 Atraxa, Praetors\' Voice (C16) 28', [[1, "Atraxa, Praetors' Voice", 'C16', '28', '']]],
  ['only names', 'Kuriboh', [[1, 'Kuriboh', '', '', '']]],
])('reads %s', (_, text, rows) => expect(read(text)).toEqual(rows))
