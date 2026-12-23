'use client'

import Link from 'next/link'
import { useSelectedLayoutSegment } from 'next/navigation'
import { GAMES, type GameSlug } from '@/lib/games'

const PAGES = [
  ['sets', 'Sets'],
  ['collection', 'Collection'],
  ['decks', 'Decks'],
  ['lists', 'Lists'],
] as const

export function Nav({ slug }: { slug: GameSlug }) {
  const page = useSelectedLayoutSegment() ?? 'sets'
  return (
    <>
      <nav aria-label="Game" className="order-1 flex gap-4">
        {Object.entries(GAMES).map(([key, { name }]) => (
          <Link
            key={key}
            href={`/${key}/${page}`}
            aria-current={key === slug ? 'true' : undefined}
            className="flex h-12 items-center text-sm font-semibold text-dim aria-[current]:text-accent"
          >
            {name}
          </Link>
        ))}
      </nav>
      <nav aria-label="Pages" className="order-3 flex w-full gap-5 sm:order-2 sm:w-auto">
        {PAGES.map(([key, name]) => (
          <Link
            key={key}
            href={`/${slug}/${key}`}
            aria-current={key === page ? 'page' : undefined}
            className="flex h-11 items-center border-b-2 border-transparent text-sm text-dim aria-[current]:border-ink aria-[current]:text-ink sm:h-12"
          >
            {name}
          </Link>
        ))}
      </nav>
    </>
  )
}
