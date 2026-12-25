import { expect, test } from 'vitest'
import { parseYugiohSetCard, parseYugiohSets } from '../src/upstream.js'

test('boxes with fixed contents are precons, but stay among the sets they were with', () => {
  const sets = [
    { set_name: 'Duel Devastator', set_code: 'DUDE', num_of_cards: 56, tcg_date: '2019-10-10' },
    { set_name: 'Duel Overload', set_code: 'DUOV', num_of_cards: 100, tcg_date: '2020-03-19' },
    { set_name: 'Speed Duel: Battle City Box', set_code: 'SBCB', num_of_cards: 223, tcg_date: '2020-11-26' },
    { set_name: 'Structure Deck: Blue-Eyes', set_code: 'SDBE', num_of_cards: 50, tcg_date: '2025-01-01' },
  ]
  const found = parseYugiohSets(sets)
  expect(found.precons.map((p) => [p.setCode, p.category])).toEqual([['DUDE', 'Box Set'], ['SBCB', 'Box Set'], ['SDBE', 'Structure Deck']])
  expect(found.sets.map((s) => s.setType)).toEqual(['Booster Set', 'Booster Set', 'Speed Duel', 'Structure Deck'])
})

test('boxes have as many of a card as they come with', () => {
  const versions = (name: string, code: string, ...printings: [number: string, rarity: string][]) =>
    parseYugiohSetCard(
      { id: 1, name: 'Card', type: 'Effect Monster', card_sets: printings.map(([set_code, set_rarity]) => ({ set_name: name, set_code, set_rarity })) },
      { id: `ygo:${code}`, code, name },
    ).map((c) => [c.rarity, c.copies])
  expect(versions('Noble Knights of the Round Table Box Set', 'NKRT', ['NKRT-EN009', 'Platinum Rare'])).toEqual([['Platinum Rare', 2]])
  expect(versions('Noble Knights of the Round Table Box Set', 'NKRT', ['NKRT-EN010', 'Platinum Rare'])).toEqual([['Platinum Rare', 1]])
  const kaiba = '25th Anniversary Ultimate Kaiba Set'
  expect(versions(kaiba, 'KC01', ['KC01-EN001', 'New'])).toEqual([['Ultra Rare', 1]])
  expect(versions(kaiba, 'KC01', ['KC01-EN000', 'Quarter Century Secret Rare'], ['KC01-EN004', 'Ultra Rare'])).toEqual([
    ['Quarter Century Secret Rare', 3], ['Ultra Rare', 1],
  ])
  expect(versions('Speed Duel GX: Duel Academy Box', 'SGX1', ['SGX1-ENA20', 'Common'], ['SGX1-ENB20', 'Common'], ['SGX1-ENB20', 'Secret Rare'])).toEqual([
    ['Common', 2], ['Secret Rare', 1],
  ])
  // Not in packs, where another number is only another picture.
  expect(versions('Duel Overload', 'DUOV', ['DUOV-EN001', 'Ultra Rare'], ['DUOV-EN002', 'Ultra Rare'])).toEqual([['Ultra Rare', 1]])
})
