export type Game = 'YUGIOH' | 'MTG'

/** The game as it appears in URLs, in the order the Android app lists them. */
export const GAMES = {
  yugioh: { game: 'YUGIOH', name: 'Yu-Gi-Oh!', short: 'YGO', foil: 'Holo' },
  mtg: { game: 'MTG', name: 'Magic: The Gathering', short: 'MTG', foil: 'Foil' },
} as const satisfies Record<string, { game: Game; name: string; short: string; foil: string }>

export type GameSlug = keyof typeof GAMES
export const DEFAULT_GAME: GameSlug = 'yugioh'

export const isGameSlug = (slug: string | undefined): slug is GameSlug => slug !== undefined && Object.hasOwn(GAMES, slug)
export const slugOf = (game: Game): GameSlug => (game === 'MTG' ? 'mtg' : 'yugioh')

/** Set categories in the order they are offered. The first one is where the catalog opens. */
export const CATEGORIES: Record<GameSlug, string[]> = {
  mtg: ['Expansions', 'Commander', 'Core Sets', 'Masters & Horizons', 'Starter & Precons', 'Special & Promos'],
  yugioh: ['Booster Sets', 'Structure & Starter Decks', 'Tins & Reprint Sets', 'Speed Duel', 'Tournament & Promos'],
}
