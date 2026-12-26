/**
 * The colour themes, in the order they are offered. The colours are in globals.css, and the Android app
 * has the same ones, see BanishdTheme.kt.
 */
export const THEMES = {
  // The background is for the browser's own bars, which cannot read the style sheet.
  purple: { name: 'Purple', background: '#0d0818' },
  orange: { name: 'Orange', background: '#140c06' },
  blue: { name: 'Blue', background: '#070d1a' },
  green: { name: 'Green', background: '#07130c' },
  white: { name: 'White', background: '#f6f6f6' },
  black: { name: 'Black', background: '#000000' },
} as const

export type Theme = keyof typeof THEMES
export const THEME_KEYS = Object.keys(THEMES) as Theme[]

/** The theme in the cookie, which may still hold the light or dark mode there was before. */
export function themeFrom(saved: string | undefined): Theme {
  if (saved === 'light') return 'white'
  return THEME_KEYS.find((key) => key === saved) ?? 'purple'
}
