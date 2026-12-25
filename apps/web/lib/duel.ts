/** The Android app counts the same way, see data/model/Duel.kt. */

export type DuelMode = 'YUGIOH' | 'MAGIC' | 'COMMANDER'

export type Player = {
  life: number
  poison: number
  /** The damage from the commander of each player, by their place at the table. */
  commander: number[]
}

export type Duel = {
  mode: DuelMode
  /** The life everyone starts with. */
  start: number
  players: Player[]
  /** The players before each change, to go back. */
  past: Player[][]
}

/** `usual` is how many play it, most of the time. */
export const DUEL_MODES: Record<DuelMode, { name: string; starts: number[]; players: number[]; usual: number }> = {
  YUGIOH: { name: 'Yu-Gi-Oh!', starts: [8000, 4000], players: [2], usual: 2 },
  MAGIC: { name: 'Standard', starts: [20], players: [2, 3, 4], usual: 2 },
  COMMANDER: { name: 'Commander', starts: [40], players: [2, 3, 4], usual: 4 },
}
export const POISON_LIMIT = 10
export const COMMANDER_LIMIT = 21
const MOST_LIFE = 999_999
const STEPS_BACK = 200

export function newDuel(mode: DuelMode, count: number, start = DUEL_MODES[mode].starts[0]!): Duel {
  const player = { life: start, poison: 0, commander: Array<number>(count).fill(0) }
  return { mode, start, players: Array<Player>(count).fill(player), past: [] }
}

function change(duel: Duel, index: number, next: Partial<Player>): Duel {
  const player = duel.players[index]!
  const changed = { ...player, ...next }
  if (JSON.stringify(changed) === JSON.stringify(player)) return duel
  return {
    ...duel,
    players: duel.players.with(index, changed),
    past: [...duel.past, duel.players].slice(-STEPS_BACK),
  }
}

/** Life can go below zero in Magic, where some cards keep a player in the game. */
const lifeWithin = (mode: DuelMode, life: number) => Math.max(mode === 'YUGIOH' ? 0 : -MOST_LIFE, Math.min(MOST_LIFE, life))

export const changeLife = (duel: Duel, index: number, delta: number) =>
  change(duel, index, { life: lifeWithin(duel.mode, duel.players[index]!.life + delta) })

export const halveLife = (duel: Duel, index: number) => change(duel, index, { life: Math.ceil(duel.players[index]!.life / 2) })

export const changePoison = (duel: Duel, index: number, delta: number) =>
  change(duel, index, { poison: Math.max(0, duel.players[index]!.poison + delta) })

/** Damage from the commander of player [from], which also costs life. */
export function changeCommanderDamage(duel: Duel, index: number, from: number, delta: number) {
  const { life, commander } = duel.players[index]!
  const damage = Math.max(0, commander[from]! + delta)
  return change(duel, index, { life: life - (damage - commander[from]!), commander: commander.with(from, damage) })
}

export const undo = (duel: Duel): Duel =>
  duel.past.length === 0 ? duel : { ...duel, players: duel.past.at(-1)!, past: duel.past.slice(0, -1) }

export const isOut = ({ mode }: Duel, player: Player) =>
  player.life <= 0 ||
  (mode !== 'YUGIOH' && player.poison >= POISON_LIMIT) ||
  (mode === 'COMMANDER' && player.commander.some((damage) => damage >= COMMANDER_LIMIT))

/** The players as they sit, from left to right on the screen: the far side looks at it upside down. */
export function seats(count: number) {
  const near = Math.ceil(count / 2)
  const all = Array.from({ length: count }, (_, i) => i)
  return { far: all.slice(near).reverse(), near: all.slice(0, near) }
}

/** A saved duel, or null if it is not one. */
export function readDuel(saved: string | null, modes: DuelMode[]): Duel | null {
  try {
    const duel = JSON.parse(saved ?? 'null') as Duel | null
    return duel && modes.includes(duel.mode) && duel.players.every((p) => p.commander.length === duel.players.length) ? duel : null
  } catch {
    return null
  }
}
