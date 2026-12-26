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

/*
 * The tournament decks of a Magic archetype are found by `mtg:<format>:<name>`, those of Yu-Gi-Oh!
 * by the name alone.
 */
const MAGIC = 'mtg:'
export const magicArchetype = (format: string, name: string) => `${MAGIC}${format}:${name}`
export const archetypeHref = (id: string) => `/app/${archetypeOf(id).slug}/meta/${encodeURIComponent(id)}`
export function archetypeOf(id: string): { slug: GameSlug; name: string } {
  if (!id.startsWith(MAGIC)) return { slug: 'yugioh', name: id }
  return { slug: 'mtg', name: id.split(':').slice(2).join(':') }
}
