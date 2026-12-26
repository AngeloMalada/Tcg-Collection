import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { accentFrom, ACCENTS, THEME_KEYS, themeFrom, THEMES } from './themes'

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8')

function colorsOf(theme: string) {
  const block = css.match(new RegExp(`\\[data-theme='${theme}'\\] \\{([^}]*)\\}`))![1]!
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(([, name, color]) => [name, color!]))
}

const accentColor = (accent: string) => css.match(new RegExp(`\\[data-accent='${accent}'\\] \\{\\s*--accent: (#[0-9a-f]{6});`))![1]!

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(color.slice(at, at + 2), 16) / 255
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

function contrast(a: string, b: string) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (light! + 0.05) / (dark! + 0.05)
}

describe('themes', () => {
  it.each(THEME_KEYS)('%s has every colour, and text that can be read', (theme) => {
    const colors = colorsOf(theme)
    expect(Object.keys(colors).sort()).toEqual(Object.keys(colorsOf('purple')).sort())
    expect(colors.bg).toBe(THEMES[theme].background)
    for (const text of ['ink', 'dim', 'muted', 'accent', 'gold', 'emerald', 'danger']) {
      for (const behind of ['bg', 'surface', 'raised']) {
        expect(contrast(colors[text]!, colors[behind]!), `${text} on ${behind}`).toBeGreaterThanOrEqual(4.5)
      }
    }
    expect(contrast(colors['on-primary']!, colors.primary!)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(colors['on-accent']!, colors.accent!)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(THEME_KEYS)('%s can be read with each of its accents', (theme) => {
    const { accents } = THEMES[theme]
    const colors = colorsOf(theme)
    if (accents[0]) expect(colors.accent).toBe(accentColor(accents[0]))
    for (const key of accents) {
      const accent = accentColor(key)
      for (const behind of ['bg', 'surface', 'raised', 'on-accent']) {
        expect(contrast(accent, colors[behind]!), `${key} on ${behind}`).toBeGreaterThanOrEqual(4.5)
      }
    }
  })

  it('offers every accent somewhere, and only those of the theme', () => {
    expect(new Set(THEME_KEYS.flatMap((key) => [...THEMES[key].accents]))).toEqual(new Set(Object.keys(ACCENTS)))
    expect(accentFrom('purple', 'mint')).toBe('mint')
    expect(accentFrom('purple', 'teal')).toBe('yellow')
    expect(accentFrom('green', undefined)).toBe('red')
    expect(accentFrom('white', 'mint')).toBeUndefined()
  })

  it('keeps the choice people made before there were themes', () => {
    expect(themeFrom('light')).toBe('white')
    expect(themeFrom('dark')).toBe('purple')
    expect(themeFrom(undefined)).toBe('purple')
    expect(themeFrom('green')).toBe('green')
  })
})
