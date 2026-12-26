'use client'

import { useEffect, useId, useState } from 'react'
import { saveSetting } from '@/lib/settings'
import { type Theme, THEME_KEYS, THEMES } from '@/lib/themes'
import { Menu } from './controls'
import { Icon } from './icons'
import { crossfade } from './motion'

function useTheme() {
  const [theme, setTheme] = useState<Theme>()
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme as Theme)
    read()
    // The menu in the top bar and the choice in the settings follow each other.
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  const change = (next: Theme) =>
    crossfade(() => {
      document.documentElement.dataset.theme = next
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[next].background)
      saveSetting('theme', next)
    })
  return [theme, change] as const
}

/** The colours of a theme, whichever one is on. */
const Swatch = ({ theme }: { theme: Theme }) => (
  <span data-theme={theme} aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full border border-muted bg-bg">
    <span className="size-3.5 rounded-full bg-linear-to-r from-primary from-50% to-accent to-50%" />
  </span>
)

/** All themes next to each other. The one that is pressed is on right away. */
export function ThemePicker() {
  const [theme, setTheme] = useTheme()
  const name = useId()
  return (
    <fieldset className="grid grid-cols-3 gap-2">
      <legend className="sr-only">Theme</legend>
      {THEME_KEYS.map((key) => (
        <label
          key={key}
          className="press flex cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-border px-1 py-2.5 text-sm font-medium has-checked:border-accent has-checked:bg-accent/12 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent"
        >
          <input type="radio" name={name} value={key} checked={theme === key} onChange={() => setTheme(key)} className="sr-only" />
          <Swatch theme={key} />
          {THEMES[key].name}
        </label>
      ))}
    </fieldset>
  )
}

export function ThemeMenu() {
  const [theme, setTheme] = useTheme()
  return (
    <Menu
      label="Theme"
      align="right"
      className="press flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-accent"
      items={THEME_KEYS.map((key) => ({
        key,
        selected: key === theme,
        onSelect: () => setTheme(key),
        label: (
          <>
            <Swatch theme={key} />
            {THEMES[key].name}
          </>
        ),
      }))}
    >
      <Icon name="palette" className="size-[18px]" />
    </Menu>
  )
}
