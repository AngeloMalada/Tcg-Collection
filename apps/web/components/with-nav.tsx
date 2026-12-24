import type { ReactNode } from 'react'
import { setting } from '@/lib/api'
import { DEFAULT_GAME, type GameSlug, isGameSlug } from '@/lib/games'
import { NavBar } from './chrome'

/** A screen outside /app with the bar at the bottom: for [slug], or else the game the visitor chose last. */
export async function WithNav({ slug, children }: { slug?: GameSlug; children: ReactNode }) {
  const last = await setting('game')
  const game = slug ?? (isGameSlug(last) ? last : DEFAULT_GAME)
  return (
    <div style={{ '--accent': `var(--${game})` } as React.CSSProperties}>
      {children}
      <NavBar slug={game} />
    </div>
  )
}
