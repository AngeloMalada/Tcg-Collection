import { expect, test } from 'vitest'
import { changeCommanderDamage, changeLife, changePoison, halveLife, isOut, newDuel, readDuel, seats, undo } from './duel'

const lives = (duel: ReturnType<typeof newDuel>) => duel.players.map((p) => p.life)

test('counts Yu-Gi-Oh! life points down to zero, and goes back', () => {
  let duel = changeLife(newDuel('YUGIOH', 2), 1, -2550)
  expect(lives(duel)).toEqual([8000, 5450])
  duel = halveLife(duel, 1)
  expect(lives(duel)).toEqual([8000, 2725])
  expect(lives(halveLife(duel, 1))).toEqual([8000, 1363])
  const lost = changeLife(duel, 1, -9000)
  expect(lives(lost)).toEqual([8000, 0])
  expect(lost.players.map((p) => isOut(lost, p))).toEqual([false, true])
  expect(changeLife(lost, 1, -100)).toBe(lost) // nothing to undo
  expect(lives(undo(undo(undo(lost))))).toEqual([8000, 8000])
  expect(undo(newDuel('YUGIOH', 2, 4000)).players[0]!.life).toBe(4000)
})

test('takes commander damage from life, and gives it back', () => {
  let duel = changeCommanderDamage(newDuel('COMMANDER', 4), 0, 2, 20)
  expect(duel.players[0]).toEqual({ life: 20, poison: 0, commander: [0, 0, 20, 0] })
  expect(isOut(duel, duel.players[0]!)).toBe(false)
  expect(isOut(changeCommanderDamage(duel, 0, 1, 1), duel.players[0]!)).toBe(false) // from another commander
  duel = changeCommanderDamage(duel, 0, 2, 1)
  expect(isOut(duel, duel.players[0]!)).toBe(true)
  duel = changeCommanderDamage(duel, 0, 2, -30)
  expect(duel.players[0]).toEqual({ life: 40, poison: 0, commander: [0, 0, 0, 0] })
})

test('ten poison counters end a game of Magic, and life may go below zero', () => {
  const duel = changePoison(changeLife(newDuel('MAGIC', 2), 0, -22), 1, 10)
  expect(lives(duel)).toEqual([-2, 20])
  expect(duel.players.every((p) => isOut(duel, p))).toBe(true)
})

test('seats players around the screen', () => {
  expect([2, 3, 4].map(seats)).toEqual([
    { near: [0], far: [1] },
    { near: [0, 1], far: [2] },
    { near: [0, 1], far: [3, 2] },
  ])
})

test('reads back a saved duel of the same game only', () => {
  const duel = changeLife(newDuel('MAGIC', 3), 0, -1)
  expect(readDuel(JSON.stringify(duel), ['MAGIC', 'COMMANDER'])).toEqual(duel)
  expect(readDuel(JSON.stringify(duel), ['YUGIOH'])).toBeNull()
  expect([null, '', '{', '{"mode":"MAGIC"}'].map((saved) => readDuel(saved, ['MAGIC']))).toEqual([null, null, null, null])
})
