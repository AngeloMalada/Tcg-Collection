import { inArray } from 'drizzle-orm'
import { db } from './db.js'
import type { DeckEntry } from './decks.js'
import { page } from './meta.js'
import { nameKey } from './names.js'
import { type Game, magicRules } from './schema.js'
import * as upstream from './upstream.js'

/*
 * Whether a deck may be played: its size, the copies of each card, and the lists of banned cards, from
 * YGOPRODeck for Yu-Gi-Oh! and from Scryfall for Magic.
 */

const DAY = 24 * 3600_000

export type MagicRules = {
  /** By format: legal, not_legal, banned or restricted. */
  legalities: Record<string, string>
  /** The letters of its color identity. */
  colors: string[]
  /** Whether a deck may have any number of it, as of basic lands. */
  any: boolean
}

type Format = { id: string; name: string }

/** CASUAL is for decks without rules. */
export const FORMATS: Record<Game, Format[]> = {
  YUGIOH: [
    { id: 'TCG', name: 'TCG' },
    { id: 'OCG', name: 'OCG' },
    { id: 'CASUAL', name: 'Casual' },
  ],
  MTG: [
    { id: 'commander', name: 'Commander' },
    { id: 'standard', name: 'Standard' },
    { id: 'pioneer', name: 'Pioneer' },
    { id: 'modern', name: 'Modern' },
    { id: 'legacy', name: 'Legacy' },
    { id: 'vintage', name: 'Vintage' },
    { id: 'pauper', name: 'Pauper' },
    { id: 'CASUAL', name: 'Casual' },
  ],
}

/** What is wrong with a deck. [cards] are the names it is about, if it is about cards. */
export type Problem = { text: string; cards: string[] }

const countOf = (cards: DeckEntry[]) => cards.reduce((sum, c) => sum + c.quantity, 0)
const inSection = (cards: DeckEntry[], section: DeckEntry['section']) => cards.filter((c) => c.section === section)

/** All copies of each card, wherever they are in the deck. */
function totals(cards: DeckEntry[]) {
  return [...Map.groupBy(cards, (c) => nameKey(c.name))].map(([key, of]) => ({ key, name: of[0]!.name, quantity: countOf(of) }))
}

function size(cards: DeckEntry[], what: string, least: number, most = Infinity): Problem[] {
  const count = countOf(cards)
  if (count < least) return [{ text: `The ${what} needs ${most === least ? 'exactly' : 'at least'} ${least} cards and has ${count}.`, cards: [] }]
  return count > most ? [{ text: `The ${what} can have ${most} cards and has ${count}.`, cards: [] }] : []
}

/** One problem for all cards that share it. */
const about = (text: string, names: string[]): Problem[] => (names.length > 0 ? [{ text, cards: names }] : [])

async function yugiohProblems(format: 'TCG' | 'OCG', cards: DeckEntry[]): Promise<Problem[]> {
  const list = format === 'TCG' ? 'tcg' : 'ocg'
  const limits = new Map(Object.entries(await page(`banlist:${list}`, DAY, () => upstream.fetchYugiohBanlist(list))).map(([name, most]) => [nameKey(name), most]))
  const all = totals(cards)
  const over = (most: number) => all.filter((c) => (limits.get(c.key) ?? 3) === most && c.quantity > most).map((c) => c.name)
  const section = (name: DeckEntry['section']) => inSection(cards, name)
  return [
    ...size(section('main'), 'main deck', 40, 60),
    ...size(section('extra'), 'extra deck', 0, 15),
    ...size(section('side'), 'side deck', 0, 15),
    ...about(`Forbidden in the ${format}`, over(0)),
    ...about('Limited to one copy', over(1)),
    ...about('Limited to two copies', over(2)),
    ...about('No more than three copies of a card', over(3)),
    ...about('Belongs in the extra deck', section('main').filter(isExtraDeckCard).map((c) => c.name)),
    ...about('Does not belong in the extra deck', section('extra').filter((c) => c.cardType && !isExtraDeckCard(c)).map((c) => c.name)),
  ]
}

export const isExtraDeckCard = ({ cardType }: Pick<DeckEntry, 'cardType'>) => /fusion|synchro|xyz|link/i.test(cardType)

/** Of cards by [nameKey]. What cannot be read now is left out. */
async function rulesOf(names: string[]): Promise<Map<string, MagicRules>> {
  const wanted = new Map(names.map((name) => [nameKey(name), name]))
  const rows = wanted.size > 0 ? await db.select().from(magicRules).where(inArray(magicRules.nameKey, [...wanted.keys()])) : []
  const found = new Map(rows.map((r) => [r.nameKey, r.data]))
  const fresh = new Set(rows.filter((r) => Date.now() - r.fetchedAt.getTime() < DAY).map((r) => r.nameKey))
  const missing = [...wanted].filter(([key]) => !fresh.has(key)).map(([, name]) => name)
  try {
    // Scryfall takes up to 75 at a time.
    for (let i = 0; i < missing.length; i += 75) {
      const read = (await upstream.fetchMtgRules(missing.slice(i, i + 75))).map(({ name, rules }) => ({ nameKey: nameKey(name), data: rules, fetchedAt: new Date() }))
      for (const row of [...new Map(read.map((r) => [r.nameKey, r])).values()]) {
        found.set(row.nameKey, row.data)
        await db.insert(magicRules).values(row).onConflictDoUpdate({ target: magicRules.nameKey, set: row })
      }
    }
  } catch (err) {
    console.error('Rules of Magic cards:', err)
  }
  return found
}

async function magicProblems(format: Format, cards: DeckEntry[]): Promise<Problem[]> {
  const rules = await rulesOf(cards.map((c) => c.name))
  const all = totals(cards)
  const isCommander = format.id === 'commander'
  const legality = (key: string) => rules.get(key)?.legalities[format.id]
  const named = (matches: (c: (typeof all)[number]) => boolean) => all.filter(matches).map((c) => c.name)
  const most = isCommander ? 1 : 4
  const commanders = inSection(cards, 'commander')
  const colors = new Set(commanders.flatMap((c) => rules.get(nameKey(c.name))?.colors ?? []))
  const known = commanders.every((c) => rules.has(nameKey(c.name)))
  const decks: Problem[] = isCommander
    ? [
        ...(commanders.length === 0 ? [{ text: 'Choose a commander.', cards: [] }] : []),
        ...size(cards.filter((c) => c.section !== 'side'), 'deck, with its commander,', 100, 100),
      ]
    : [...size(inSection(cards, 'main'), 'main deck', 60), ...size(inSection(cards, 'side'), 'sideboard', 0, 15)]
  return [
    ...decks,
    ...about(`Banned in ${format.name}`, named((c) => legality(c.key) === 'banned')),
    ...about(`Not legal in ${format.name}`, named((c) => legality(c.key) === 'not_legal')),
    ...about('Restricted to one copy', named((c) => legality(c.key) === 'restricted' && c.quantity > 1)),
    ...about(
      isCommander ? 'No more than one copy of a card' : 'No more than four copies of a card',
      named((c) => c.quantity > most && !rules.get(c.key)?.any && legality(c.key) !== 'restricted'),
    ),
    ...(commanders.length > 0 && known
      ? about("Outside the commander's colors", named((c) => (rules.get(c.key)?.colors ?? []).some((color) => !colors.has(color))))
      : []),
  ]
}

/** What keeps the deck from being played in its format. Null if that cannot be told just now. */
export async function problemsOf(game: Game, formatId: string, cards: DeckEntry[]): Promise<Problem[] | null> {
  const format = FORMATS[game].find((f) => f.id === formatId)
  if (!format || format.id === 'CASUAL') return []
  try {
    return game === 'YUGIOH' ? await yugiohProblems(format.id as 'TCG' | 'OCG', cards) : await magicProblems(format, cards)
  } catch (err) {
    console.error('Rules of a deck:', err)
    return null
  }
}
