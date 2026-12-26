import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { THEME_KEYS, themeFrom, THEMES } from './themes'

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8')

function colorsOf(theme: string) {
  const block = css.match(new RegExp(`\\[data-theme='${theme}'\\] \\{([^}]*)\\}`))![1]!
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map(([, name, color]) => [name, color!]))
}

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

  it('keeps the choice people made before there were themes', () => {
    expect(themeFrom('light')).toBe('white')
    expect(themeFrom('dark')).toBe('purple')
    expect(themeFrom(undefined)).toBe('purple')
    expect(themeFrom('green')).toBe('green')
  })
})
