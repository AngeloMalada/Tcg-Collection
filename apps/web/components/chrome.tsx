'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { readNews } from '@/lib/actions'
import { GAMES, type GameSlug, isGameSlug } from '@/lib/games'
import { saveSetting, type Settings } from '@/lib/settings'
import { AccountPicture } from './account-picture'
import { Menu } from './controls'
import { GameLogo, Icon } from './icons'
import { crossfade } from './motion'
import { useFreshScreens } from './use-change'

/** An odd number, so that scanning is in the middle. The settings are at the top instead. */
const TABS = [
  ['sets', 'Catalog', 'catalog'],
  ['collection', 'Collection', 'collection'],
  ['scan', 'Scan', 'scan'],
  ['decks', 'Decks', 'decks'],
  ['lists', 'Lists', 'lists'],
] as const

/** The tab this screen is on, or was reached from. */
function useTab() {
  const [, root, , screen] = usePathname().split('/')
  // These are at /lists/<id> and so on, for whoever has the link.
  if (root !== 'app') return root === 'decks' ? 'decks' : 'lists'
  if (screen === 'settings' || screen === 'notifications') return screen
  if (screen === 'friends') return 'lists'
  if (screen === 'value') return 'collection'
  if (screen === 'meta') return 'decks'
  return TABS.find(([key]) => key === screen)?.[0] ?? 'sets'
}

/** The app's logo, which leads to its first screen. */
export function HomeLink({ slug }: { slug: GameSlug }) {
  return (
    <Link href={`/app/${slug}/sets`} aria-label="Banishd" className="press shrink-0">
      <img src="/icon.svg" alt="" width={36} height={36} />
    </Link>
  )
}

/** Picks the game, like the selector at the top left of the Android app. The choice is remembered. */
export function GameSelector({ slug }: { slug: GameSlug }) {
  const router = useRouter()
  const tab = useTab()
  useEffect(() => saveSetting('game', slug), [slug])
  return (
    <Menu
      label="Select game"
      className="flex h-9 items-center gap-2 rounded-lg border border-border bg-surface px-2.5 text-sm font-semibold whitespace-nowrap"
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
      {/* There is little room at the top of a phone. */}
      <span className="max-[430px]:sr-only sm:hidden">{GAMES[slug].name.split(':')[0]}</span>
      <span className="max-sm:hidden">{GAMES[slug].name}</span>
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

export function DuelLink({ slug }: { slug: GameSlug }) {
  return (
    <Link
      href={`/app/${slug}/duel`}
      data-tour="duel"
      aria-label="Duel mode"
      className="press flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-surface text-sm font-semibold sm:px-2.5"
    >
      <Icon name="dice" className="size-[18px] text-dim" />
      <span className="max-sm:hidden">Duel mode</span>
    </Link>
  )
}

export function SettingsLink({ slug }: { slug: GameSlug }) {
  return (
    <Link
      href={`/app/${slug}/settings`}
      data-tour="settings"
      aria-label="Account and settings"
      aria-current={useTab() === 'settings' ? 'page' : undefined}
      className="press rounded-full border border-border aria-[current]:border-accent aria-[current]:ring-1 aria-[current]:ring-accent"
    >
      <AccountPicture className="size-[34px]" />
    </Link>
  )
}

/** What the user has not seen to yet, for the bell and the bar at the bottom, which are in different layouts. */
const NOTHING = { friends: 0, notifications: 0 }
let news = NOTHING
const listeners = new Set<() => void>()
export function setNews(next: Partial<typeof news>) {
  news = { ...news, ...next }
  for (const listener of listeners) listener()
}
const useNews = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => news,
    () => NOTHING,
  )

/** Looks for something new on every screen and on coming back. */
function useNewsReader() {
  const path = usePathname()
  useEffect(() => {
    let isCurrent = true
    const look = () => {
      if (document.hidden) return
      readNews().then((found) => isCurrent && setNews(found), console.error)
    }
    look()
    document.addEventListener('visibilitychange', look)
    return () => {
      isCurrent = false
      document.removeEventListener('visibilitychange', look)
    }
  }, [path])
}

/** The bell, with how many notifications are new. */
export function NotificationsLink({ slug }: { slug: GameSlug }) {
  const count = useNews().notifications
  return (
    <Link
      href={`/app/${slug}/notifications`}
      data-tour="notifications"
      aria-label={count > 0 ? `Notifications, ${count} new` : 'Notifications'}
      aria-current={useTab() === 'notifications' ? 'page' : undefined}
      className="press relative flex size-9 items-center justify-center rounded-lg border border-border bg-surface text-dim aria-[current]:border-accent aria-[current]:text-accent"
    >
      <Icon name="bell" className="size-[18px]" />
      {count > 0 && (
        <span className="badge absolute -top-1.5 -right-1.5 min-w-[18px] rounded-full bg-primary px-1 text-center font-mono text-[11px] leading-[18px] font-semibold text-white">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  )
}

/** The floating bar at the bottom of every screen. Scanning, in the middle, stands out. */
export function NavBar({ slug }: { slug: GameSlug }) {
  const tab = useTab()
  const hasNews = useNews().friends > 0
  useNewsReader()
  useFreshScreens()
  return (
    <nav
      aria-label="Main"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-20 flex w-[calc(100%-1rem)] max-w-md -translate-x-1/2 gap-1 rounded-full border border-border bg-raised/94 p-1.5 shadow-2xl"
    >
      {TABS.map(([key, name, icon]) => (
        <Link
          key={key}
          href={`/app/${slug}/${key}`}
          data-tour={`nav-${key}`}
          aria-label={key === 'lists' && hasNews ? `${name}, something new` : name}
          aria-current={key === tab ? 'page' : undefined}
          className={`press relative flex h-12 flex-1 items-center justify-center rounded-full ${
            key === 'scan'
              ? 'bg-primary text-white'
              : 'text-muted hover:text-ink aria-[current]:bg-accent/16 aria-[current]:text-accent'
          }`}
        >
          <Icon name={icon} className="size-[22px]" />
          {key === 'lists' && hasNews && <span className="badge absolute top-2.5 left-1/2 ml-2 size-2.5 rounded-full bg-accent" />}
        </Link>
      ))}
    </nav>
  )
}
