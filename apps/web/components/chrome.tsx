'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { GAMES, type GameSlug, isGameSlug } from '@/lib/games'
import { saveSetting, type Settings } from '@/lib/settings'
import { Menu } from './controls'
import { GameLogo, Icon } from './icons'
import { crossfade } from './motion'

const TABS = [
  ['sets', 'Catalog', 'catalog'],
  ['collection', 'Collection', 'collection'],
  ['value', 'Collection value', 'value'],
  ['scan', 'Scan', 'scan'],
  ['lists', 'Lists', 'lists'],
  ['settings', 'Settings', 'settings'],
] as const

/** The tab this screen is on, or was reached from. */
function useTab() {
  const [, root, , screen] = usePathname().split('/')
  if (root !== 'app') return 'lists' // these are at /lists/<id>, for whoever has the link
  return TABS.find(([key]) => key === screen)?.[0] ?? 'sets'
}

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
          onSelect: () => router.push(`/app/${key}/${tab}`),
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
      className="press flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-dim"
      aria-label={`Switch to ${next} mode`}
      onClick={() => crossfade(() => setTheme(next))}
    >
      <Icon name={next} className="size-[18px]" />
    </button>
  )
}

/** The floating bar at the bottom of every screen. Scanning, stands out in the exact middle, whatever is on its sides. */
export function NavBar({ slug }: { slug: GameSlug }) {
  const current = useTab()
  const middle = TABS.findIndex(([key]) => key === 'scan')
  const link = ([key, name, icon]: (typeof TABS)[number]) => (
    <Link
      key={key}
      href={`/app/${slug}/${key}`}
      aria-label={name}
      aria-current={key === current ? 'page' : undefined}
      className={`press flex h-12 items-center justify-center rounded-full ${
        key === 'scan'
          ? 'w-16 bg-accent text-[light-dark(#fff,#09090b)]'
          : 'flex-1 text-muted hover:text-ink aria-[current]:bg-accent/16 aria-[current]:text-accent'
      }`}
    >
      <Icon name={icon} className="size-[22px]" />
    </Link>
  )
  return (
    <nav
      aria-label="Main"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex w-[calc(100%-1rem)] max-w-md -translate-x-1/2 gap-1 rounded-full border border-border bg-raised/94 p-1.5 shadow-2xl"
    >
      <div className="flex flex-1 gap-1">{TABS.slice(0, middle).map(link)}</div>
      {link(TABS[middle]!)}
      <div className="flex flex-1 gap-1">{TABS.slice(middle + 1).map(link)}</div>
    </nav>
  )
}
