export type Game = 'YUGIOH' | 'MTG'

/** The game as it appears in URLs. */
export const GAMES = {
  mtg: { game: 'MTG', name: 'Magic', short: 'MTG' },
  yugioh: { game: 'YUGIOH', name: 'Yu-Gi-Oh!', short: 'YGO' },
} as const satisfies Record<string, { game: Game; name: string; short: string }>

export type GameSlug = keyof typeof GAMES

/** Categories in the order the Android app shows them; others follow by name. */
const CATEGORY_ORDER = [
  'Expansions',
  'Commander',
  'Core Sets',
  'Masters & Horizons',
  'Starter & Precons',
  'Booster Sets',
  'Structure & Starter Decks',
  'Tins & Reprint Sets',
  'Speed Duel',
  'Tournament & Promos',
  'Special & Promos',
]
const rank = (category: string) => {
  const i = CATEGORY_ORDER.indexOf(category)
  return i < 0 ? CATEGORY_ORDER.length : i
}

export const categoriesOf = (items: { category: string }[]) =>
  [...new Set(items.map((i) => i.category))].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
