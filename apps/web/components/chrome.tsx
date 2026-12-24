'use client'

import Link from 'next/link'
import { useRouter, useSelectedLayoutSegment } from 'next/navigation'
import { useEffect, useState } from 'react'
import { GAMES, type GameSlug, isGameSlug } from '@/lib/games'
import { saveSetting, type Settings } from '@/lib/settings'
import { Menu } from './controls'
import { GameLogo, Icon } from './icons'

const TABS = [
  ['sets', 'Catalog', 'catalog'],
  ['collection', 'Collection', 'collection'],
  ['scan', 'Scan', 'scan'],
  ['lists', 'Lists', 'lists'],
  ['settings', 'Settings', 'settings'],
] as const

const useTab = () => useSelectedLayoutSegment() ?? 'sets'

/** Picks the game, like the selector at the top left of the Android app. The choice is remembered. */
export function GameSelector({ slug }: { slug: GameSlug }) {
  const router = useRouter()
  const tab = useTab()
  useEffect(() => saveSetting('game', slug), [slug])
  return (
    <Menu
      label="Select game"
      className="flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-sm font-semibold"
      items={Object.keys(GAMES)
        .filter(isGameSlug)
        .map((key) => ({
          key,
          selected: key === slug,
          onSelect: () => router.push(`/${key}/${tab}`),
          label: (
            <>
              <GameLogo slug={key} />
              {GAMES[key].name}
            </>
          ),
        }))}
    >
      <GameLogo slug={slug} />
      {GAMES[slug].name}
      <Icon name="down" className="size-4 text-dim transition-transform group-aria-expanded:rotate-180" />
    </Menu>
  )
}

export function useTheme() {
  const [theme, setTheme] = useState<Settings['theme']>()
  useEffect(() => {
    const read = () => setTheme(document.documentElement.dataset.theme as Settings['theme'])
    read()
    // The button in the top bar and the switch in the settings follow each other.
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement, { attributeFilter: ['data-theme'] })
    return () => observer.disconnect()
  }, [])
  const change = (next: Settings['theme']) => {
    document.documentElement.dataset.theme = next
    saveSetting('theme', next)
  }
  return [theme, change] as const
}

export function ThemeToggle() {
  const [theme, setTheme] = useTheme()
  const next = theme === 'light' ? 'dark' : 'light'
  return (
    <button
      type="button"
      className="flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-dim"
      aria-label={`Switch to ${next} mode`}
      onClick={() => setTheme(next)}
    >
      <Icon name={next} className="size-[18px]" />
    </button>
  )
}

/** The floating bar at the bottom; the open tab shows its name. Scanning, in the middle, stands out. */
export function NavBar({ slug }: { slug: GameSlug }) {
  const tab = useTab()
  return (
    <nav
      aria-label="Main"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex w-[calc(100%-1rem)] max-w-md -translate-x-1/2 gap-1 rounded-full border border-border bg-raised/94 p-1.5 shadow-2xl"
    >
      {TABS.map(([key, name, icon]) => (
        <Link
          key={key}
          href={`/${slug}/${key}`}
          aria-label={name}
          aria-current={key === tab ? 'page' : undefined}
          className={`group flex h-12 grow items-center justify-center rounded-full px-3 text-sm font-semibold transition-colors ${
            key === 'scan'
              ? 'bg-accent text-[light-dark(#fff,#09090b)]'
              : 'text-muted hover:text-ink aria-[current]:bg-accent/16 aria-[current]:text-accent'
          }`}
        >
          <Icon name={icon} className="size-[22px]" />
          <span className="hidden pl-2 min-[350px]:group-aria-[current]:inline">{name}</span>
        </Link>
      ))}
    </nav>
  )
}
