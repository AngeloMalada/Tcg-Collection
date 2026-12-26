'use client'

import { type ReactNode, useEffect, useId, useState } from 'react'
import { savedSetting, saveSetting } from '@/lib/settings'
import { type Accent, accentFrom, ACCENTS, type Theme, THEME_KEYS, THEMES } from '@/lib/themes'
import { Menu } from './controls'
import { Icon } from './icons'
import { crossfade } from './motion'

type Chosen = { theme: Theme; accents: Record<Theme, Accent | undefined> }

function useTheme() {
  const [chosen, setChosen] = useState<Chosen>()
  useEffect(() => {
    const read = () =>
      setChosen({
        theme: document.documentElement.dataset.theme as Theme,
        accents: Object.fromEntries(THEME_KEYS.map((key) => [key, accentFrom(key, savedSetting(`accent-${key}`))])) as Chosen['accents'],
      })
    read()
    // The menu in the top bar and the choice in the settings follow each other.
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributeFilter: ['data-theme', 'data-accent'] })
    return () => observer.disconnect()
  }, [])
  const change = (theme: Theme, accent = chosen?.accents[theme]) =>
    crossfade(() => {
      saveSetting('theme', theme)
      if (accent) saveSetting(`accent-${theme}`, accent)
      const { dataset } = document.documentElement
      dataset.theme = theme
      if (accent) dataset.accent = accent
      else delete dataset.accent
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[theme].background)
    })
  return [chosen, change] as const
}

/** The colours of a theme, whichever one is on. */
const Swatch = ({ theme, accent }: { theme: Theme; accent?: Accent }) => (
  <span
    data-theme={theme}
    data-accent={accent}
    aria-hidden
    className="flex size-6 shrink-0 items-center justify-center rounded-full border border-muted bg-bg"
  >
    <span className="size-3.5 rounded-full bg-linear-to-r from-primary from-50% to-accent to-50%" />
  </span>
)

function Option(props: { group: string; value: string; label: string; checked: boolean; onChoose: () => void; children: ReactNode }) {
  return (
    <label className="press flex min-w-0 cursor-pointer flex-col items-center gap-1.5 rounded-lg border border-border px-1 py-2.5 text-sm font-medium has-checked:border-accent has-checked:bg-accent/12 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
      <input type="radio" name={props.group} value={props.value} checked={props.checked} onChange={props.onChoose} className="sr-only" />
      {props.children}
      {props.label}
    </label>
  )
}

/** All themes next to each other, and the accents of the one that is on. What is pressed is on right away. */
export function ThemePicker() {
  const [chosen, change] = useTheme()
  const id = useId()
  const accents = chosen ? THEMES[chosen.theme].accents : []
  return (
    <div className="space-y-3">
      <fieldset className="grid grid-cols-3 gap-2">
        <legend className="sr-only">Theme</legend>
        {THEME_KEYS.map((key) => (
          <Option key={key} group={`${id}theme`} value={key} label={THEMES[key].name} checked={chosen?.theme === key} onChoose={() => change(key)}>
            <Swatch theme={key} accent={chosen?.accents[key]} />
          </Option>
        ))}
      </fieldset>
      {chosen && accents.length > 0 && (
        <fieldset className="grid grid-cols-4 gap-2">
          <legend className="mb-1.5 text-sm font-medium">Accent</legend>
          {accents.map((key) => (
            <Option
              key={key}
              group={`${id}accent`}
              value={key}
              label={ACCENTS[key]}
              checked={chosen.accents[chosen.theme] === key}
              onChoose={() => change(chosen.theme, key)}
            >
              <span data-accent={key} aria-hidden className="size-6 rounded-full bg-accent" />
            </Option>
          ))}
        </fieldset>
      )}
    </div>
  )
}

export function ThemeMenu() {
  const [chosen, change] = useTheme()
  return (
    <Menu
      label="Theme"
      align="right"
      className="press flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-accent"
      items={THEME_KEYS.map((key) => ({
        key,
        selected: key === chosen?.theme,
        onSelect: () => change(key),
        label: (
          <>
            <Swatch theme={key} accent={chosen?.accents[key]} />
            {THEMES[key].name}
          </>
        ),
      }))}
    >
      <Icon name="palette" className="size-[18px]" />
    </Menu>
  )
}
