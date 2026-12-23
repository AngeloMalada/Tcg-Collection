'use client'

import Link from 'next/link'
import { useState } from 'react'
import { categoriesOf, type GameSlug } from '@/lib/games'
import type { OwnedSet } from '@/lib/types'
import { Chips, FavoriteButton, SearchableList } from './controls'

const FILTERS: Record<string, (s: OwnedSet) => boolean> = {
  All: () => true,
  Favorites: (s) => s.favorite,
  Started: (s) => s.collected > 0,
  'Universes Beyond': (s) => s.universesBeyond,
}

export function SetBrowser({ slug, sets }: { slug: GameSlug; sets: OwnedSet[] }) {
  const [filter, setFilter] = useState('All')
  const special = Object.keys(FILTERS).filter((f) => f !== 'Universes Beyond' || slug === 'mtg')
  const matches = FILTERS[filter] ?? ((s: OwnedSet) => s.category === filter)
  return (
    <>
      <h1 className="text-2xl font-semibold">Sets</h1>
      <SearchableList
        items={sets.filter(matches)}
        textOf={(s) => `${s.name} ${s.code}`}
        placeholder="Search sets by name or code"
        empty={filter === 'Favorites' ? 'Star a set to find it here.' : 'No sets here yet.'}
        filters={
          <Chips
            label="Filter sets"
            options={[...special, ...categoriesOf(sets)].map((c) => [c, c])}
            value={filter}
            onChange={setFilter}
          />
        }
      >
        {(shown) => (
          <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
            {shown.map((set) => (
              <li key={set.id} className="flex items-center gap-2 border-b border-border">
                <Link href={`/${slug}/sets/${encodeURIComponent(set.id)}`} className="min-w-0 flex-1 py-3 hover:text-accent">
                  <span className="block truncate font-medium">{set.name}</span>
                  <span className="label mt-0.5 flex justify-between gap-3">
                    <span>
                      {set.code} · {set.releaseDate}
                    </span>
                    <span className={set.collected > 0 ? 'text-emerald' : ''}>
                      {set.collected}/{set.cardCount}
                    </span>
                  </span>
                  {set.collected > 0 && (
                    <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-raised">
                      <span
                        className="block h-full rounded-full bg-emerald"
                        style={{ width: `${Math.min(100, (set.collected / Math.max(1, set.cardCount)) * 100)}%` }}
                      />
                    </span>
                  )}
                </Link>
                <FavoriteButton type="set" id={set.id} name={set.name} favorite={set.favorite} />
              </li>
            ))}
          </ul>
        )}
      </SearchableList>
    </>
  )
}
