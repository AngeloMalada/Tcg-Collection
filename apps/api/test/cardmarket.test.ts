import { expect, test } from 'vitest'
import { expansionNames, productsInSet, raritiesInOrder } from '../src/cardmarket.js'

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

test('versions get the rarities in the order Cardmarket numbers them', () => {
  const rarityCollection = [
    "Collector's Rare", 'PLatinum Secret Rare', 'Quarter Century Secret Rare', 'Secret Rare', 'Super Rare', 'Ultimate Rare', 'Ultra Rare',
  ]
  expect(raritiesInOrder(rarityCollection, 7)).toEqual([
    'Super Rare', 'Ultra Rare', 'Secret Rare', 'PLatinum Secret Rare', 'Quarter Century Secret Rare', "Collector's Rare", 'Ultimate Rare',
  ])
  expect(raritiesInOrder(['Common', 'Common'], 1)).toEqual(['Common'])
  expect(raritiesInOrder(['Common'], 2)).toEqual([null, null])
  expect(raritiesInOrder(['Common', 'New'], 2)).toEqual([null, null])
})
