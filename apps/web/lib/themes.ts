/** The accents, which contrast with the main colour of the themes that offer them. The colours are in globals.css. */
export const ACCENTS = {
  yellow: 'Yellow',
  mint: 'Mint',
  pink: 'Pink',
  peach: 'Peach',
  sky: 'Sky',
  teal: 'Teal',
  cream: 'Cream',
  lilac: 'Lilac',
  orange: 'Orange',
  rose: 'Rose',
  red: 'Red',
  gold: 'Gold',
} as const
export type Accent = keyof typeof ACCENTS

/**
 * The colour themes, in the order they are offered. The colours are in globals.css, and the Android app
 * has the same ones, see BanishdTheme.kt.
 */
export const THEMES = {
  // The background is for the browser's own bars, which cannot read the style sheet.
  // The first accent is the one a theme has until another is chosen.
  purple: { name: 'Purple', background: '#0d0818', accents: ['yellow', 'mint', 'pink', 'peach'] },
  orange: { name: 'Orange', background: '#140c06', accents: ['sky', 'teal', 'cream', 'lilac'] },
  blue: { name: 'Blue', background: '#070d1a', accents: ['orange', 'yellow', 'rose', 'mint'] },
  green: { name: 'Green', background: '#07130c', accents: ['red', 'gold', 'peach', 'lilac'] },
  white: { name: 'White', background: '#f6f6f6', accents: [] },
  black: { name: 'Black', background: '#000000', accents: [] },
} as const satisfies Record<string, { name: string; background: string; accents: readonly Accent[] }>

export type Theme = keyof typeof THEMES
export const THEME_KEYS = Object.keys(THEMES) as Theme[]

/** The theme in the cookie, which may still hold the light or dark mode there was before. */
export function themeFrom(saved: string | undefined): Theme {
  if (saved === 'light') return 'white'
  return THEME_KEYS.find((key) => key === saved) ?? 'purple'
}

/** The accent chosen for a theme, or the one it starts with. White and black have only their own. */
export function accentFrom(theme: Theme, saved: string | undefined): Accent | undefined {
  const accents: readonly Accent[] = THEMES[theme].accents
  return accents.find((key) => key === saved) ?? accents[0]
}
