import { expect, test } from 'vitest'
import { parseYugiohSetCard } from '../src/upstream.js'
import { expansionNames, magicSingles, marketKey, originalSetName, productsInSet, raritiesOf } from '../src/cardmarket.js'

const sealed = [
  ['Battle Pack 2: War of the Giants Booster Box (36 Booster)', 1],
  ['BP02: Sealed Play Battle Kit 2', 1],
  ['Structure Deck: HERO Strike', 2],
  ["Structure Deck: HERO's Strike (Japanese)", 3],
  ['Hidden Arsenal 4 Booster', 4],
  ['Hidden Arsenal 5 Booster', 5],
  ['2014 Mega-Tins', 6],
  ['2014 Mega-Tins Mega-Pack Booster', 7],
  ['Gold Series 1 Booster', 8],
  ['Maximum Crisis Booster', 9],
  ['Maximum Crisis (Japanese) Booster', 10],
] as const
const expansions = expansionNames(sealed.map(([name, idExpansion], idProduct) => ({ idProduct, name, idExpansion })))
const products = [...expansions.keys()].map((expansion) => ({ id: expansion, expansion, price: null }))

test.each([
  ['Battle Pack 2: War of the Giants', 1],
  ['HERO Strike Structure Deck', 2],
  ["Hidden Arsenal 4: Trishula's Triumph", 4],
  ['2014 Mega-Tin Mega Pack', 7],
  ['Maximum Crisis', 9],
  ['Gold Series', undefined], // could be any of them
  ['Duel Terminal 5', undefined],
])('%s on Cardmarket', (setName, expansion) => {
  expect(productsInSet(products, expansions, setName)[0]?.expansion).toBe(expansion)
})

const priced = (...prices: (number | null)[]) => prices.map((price) => ({ price }))
const unpriced = (count: number) => priced(...Array<null>(count).fill(null))

test('versions get the rarities in the order Cardmarket numbers them', () => {
  const rarityCollection = [
    "Collector's Rare", 'PLatinum Secret Rare', 'Quarter Century Secret Rare', 'Secret Rare', 'Super Rare', 'Ultimate Rare', 'Ultra Rare',
  ]
  expect(raritiesOf(rarityCollection, unpriced(7))).toEqual([
    'Super Rare', 'Ultra Rare', 'Secret Rare', 'PLatinum Secret Rare', 'Quarter Century Secret Rare', "Collector's Rare", 'Ultimate Rare',
  ])
  expect(raritiesOf(['Common', 'Common'], unpriced(1))).toEqual(['Common'])
  expect(raritiesOf(['Common'], unpriced(2))).toEqual([null, null])
  expect(raritiesOf(['Common', 'New'], unpriced(2))).toEqual([null, null])
})

test('cards are found under the name Cardmarket gives them', () => {
  expect(marketKey('Live☆Twin Lil-la')).toBe(marketKey('Livetwin Lil-la'))
  expect(marketKey('Crimson Dragon Quetzalcoatl')).toBe(marketKey('Crimson Dragon Quetzacoatl'))
})

test('Ultra Rares with extended art are versions of their own', () => {
  const versions = (...printings: [number: string, rarity: string][]) =>
    parseYugiohSetCard(
      { id: 1, name: 'Card', type: 'Effect Monster', card_sets: printings.map(([set_code, set_rarity]) => ({ set_name: 'Magnificent Maestros', set_code, set_rarity })) },
      { id: 'ygo:MAMS', code: 'MAMS', name: 'Magnificent Maestros' },
    ).map((c) => [c.collectorNumber, c.rarity])
  const all = versions(['MAMS-EN001', 'Grand Master Rare'], ['MAMS-EN001', 'New'], ['MAMS-EN001', 'Starlight Rare'], ['MAMS-EN001', 'Ultra Rare'])
  const rarities = all.map(([, rarity]) => rarity!)
  expect(rarities).toEqual(['Grand Master Rare', 'Extended Art Ultra Rare', 'Starlight Rare', 'Ultra Rare'])
  // Blue-Eyes White Dragon, the White Phantom Beast.
  expect(raritiesOf(rarities, priced(3.56, 78.89, 496.27, 14000))).toEqual(['Ultra Rare', 'Extended Art Ultra Rare', 'Starlight Rare', 'Grand Master Rare'])
  // Unchained Soul Lord of Yama has another number for it.
  expect(versions(['MAMS-EN100', 'Ultra Rare'], ['MAMS-EN125', 'Starlight Rare'], ['MAMS-EN125', 'Ultra Rare'])).toEqual([
    ['MAMS-EN100', 'Ultra Rare'], ['MAMS-EN125', 'Starlight Rare'], ['MAMS-EN125', 'Extended Art Ultra Rare'],
  ])
})

test('prices tell the rarest versions apart where the order does not', () => {
  const [ultra, secret, starlight, master, collectors] = ['Ultra Rare', 'Secret Rare', 'Starlight Rare', 'Grand Master Rare', "Collector's Rare"] as const
  // Magnificent Maestros: Fallen of Albaz, Animimicat, and The Guiding Flute, which has a version nobody named yet.
  expect(raritiesOf([secret, starlight, ultra], priced(0.1, 0.28, 9.9))).toEqual([ultra, secret, starlight])
  expect(raritiesOf([secret, starlight, ultra], priced(1, 14.05, 1.4))).toEqual([ultra, starlight, secret])
  expect(raritiesOf([master, starlight, ultra], priced(0.57, 14.29, 97.55, 3140))).toEqual([null, null, starlight, master])
  expect(raritiesOf([master, starlight, ultra], priced(0.57, 14.29, null, 3140))).toEqual([null, null, null, null])
  expect(raritiesOf([starlight, ultra], priced(5, 20, 21))).toEqual([null, null, null])
  // Collector's Rares are not always dearer, so only a clear difference counts.
  expect(raritiesOf([secret, collectors], priced(6, 5))).toEqual([secret, collectors])
  expect(raritiesOf([ultra, collectors], priced(40, 1))).toEqual([collectors, ultra])
})

test('prices of Magic cards leave out glitches and foils that do not exist', () => {
  const guide = (idProduct: number, [trend, avg30, low]: (number | null)[], [t, a, l]: (number | null)[]) =>
    ({ idProduct, trend: trend!, avg30: avg30!, low: low!, 'trend-foil': t, 'avg30-foil': a, 'low-foil': l })
  const none = [null, null, null]
  const single = (idProduct: number, name: string) => ({ idProduct, name, idExpansion: 1 })
  const rows = magicSingles(
    [single(1, 'Sol Ring'), single(2, 'Delver of Secrets / Insectile Aberration'), single(3, 'Sol Ring'), single(4, 'Sol Ring')],
    [],
    [guide(1, [0.02, 61, 4], [0.02, 1.8, null]), guide(2, [1, 1.2, 0.5], [3, 3, 2]), guide(3, [0, 2, 1], [5, 5, null]), guide(4, [0, 0, 0.1], none)],
  )
  expect(rows).toMatchObject([
    { id: 1, nameKey: 'sol ring', price: 61, foilPrice: null },
    { id: 2, nameKey: 'delver of secrets', price: 1, foilPrice: 3 },
    { id: 3, nameKey: 'sol ring', price: null, foilPrice: 5 }, // foil only
    { id: 4, nameKey: null, price: 0.1, foilPrice: null },
  ])
})

test('sets known by the name of a promo', () => {
  expect(originalSetName('Eternity Code Premiere! promotional card')).toBe('Eternity Code')
  expect(originalSetName('Dark Crisis (25th Anniversary Edition)')).toBe('Dark Crisis')
})
