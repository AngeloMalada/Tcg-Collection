import type { Game } from './schema.js'

const UNIVERSES_BEYOND_CODES = new Set(
  ('LTR LTC WHO PIP ACR 40K BOT REX FIN FIC FCA SPM SPE MAR MTC MSH TLA TLE TMT TMC SLX').split(' '),
)

const UNIVERSES_BEYOND_KEYWORDS = [
  'lord of the rings', 'middle-earth', 'fallout', 'doctor who', "assassin's creed", 'warhammer',
  'final fantasy', 'marvel', 'spider-man', 'avengers', 'avatar: the last airbender', 'jurassic',
  'transformers', 'teenage mutant ninja turtles', 'star trek', 'walking dead', 'stranger things',
  'street fighter', 'fortnite', 'princess bride', 'monty python', 'hatsune miku', 'tomb raider',
  'ghostbusters', 'chucky', 'spongebob', 'sonic', 'universes beyond',
]

export function isUniversesBeyond(game: Game, code: string, name: string): boolean {
  if (game !== 'MTG') return false
  const lower = name.toLowerCase()
  return UNIVERSES_BEYOND_CODES.has(code.toUpperCase()) || UNIVERSES_BEYOND_KEYWORDS.some((k) => lower.includes(k))
}

/** What kind of preconstructed deck a Yu-Gi-Oh! set is, judged by its name, or null if it isn't one. */
export function yugiohPreconType(setName: string): string | null {
  const name = setName.trim().toLowerCase()
  const has = (s: string) => name.includes(s)
  if (has('deck build pack')) return null
  if (has('structure deck')) return 'Structure Deck'
  if (has('starter deck') || has('starter set') || (has('super starter') && !has('power-up pack'))) return 'Starter Deck'
  if (has('chronicles deck') || has('chronicle deck')) return 'Chronicles Deck'
  if (has('legendary') && has('deck')) return 'Legendary Decks'
  if (has('egyptian god deck') || has('tactical-try deck') || (has('demo deck') && !has('extra pack'))) {
    return 'Preconstructed Deck'
  }
  return null
}

const MTG_CATEGORIES: Record<string, string> = {
  expansion: 'Expansions',
  core: 'Core Sets',
  commander: 'Commander',
  masters: 'Masters & Horizons',
  draft_innovation: 'Masters & Horizons',
  starter: 'Starter & Precons',
  duel_deck: 'Starter & Precons',
  box: 'Starter & Precons',
  arsenal: 'Starter & Precons',
  planechase: 'Starter & Precons',
  archenemy: 'Starter & Precons',
}

/** The browsing category of a set. The Android app has the same rules in SetCategoryClassifier. */
export function categoryFor(game: Game, setType: string, setName: string): string {
  const type = setType.trim().toLowerCase()
  if (game === 'MTG') return MTG_CATEGORIES[type] ?? 'Special & Promos'
  const name = setName.trim().toLowerCase()
  const typeHas = (...words: string[]) => words.some((w) => type.includes(w))
  const nameHas = (...words: string[]) => words.some((w) => name.includes(w))
  if (
    yugiohPreconType(setName) ||
    typeHas('structure', 'starter', 'chronicles deck', 'legendary deck', 'preconstructed')
  ) {
    return 'Structure & Starter Decks'
  }
  if (typeHas('speed duel') || nameHas('speed duel')) return 'Speed Duel'
  if (typeHas('tin', 'reprint') || nameHas('tin', 'rarity collection', 'battles of legend', 'gold', 'mega pack')) {
    return 'Tins & Reprint Sets'
  }
  if (nameHas('ots tournament', 'astral pack', 'turbo pack', 'promo', 'sneak peek')) return 'Tournament & Promos'
  return 'Booster Sets'
}
