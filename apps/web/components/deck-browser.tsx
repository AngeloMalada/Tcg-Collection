'use client'

import Link from 'next/link'
import { useState } from 'react'
import { changeOwnedPrecon } from '@/lib/actions'
import { categoriesOf, type GameSlug } from '@/lib/games'
import type { OwnedPrecon } from '@/lib/types'
import { Chips, FavoriteButton, SearchableList, Stepper } from './controls'
import { useChange } from './use-change'

const FILTERS: Record<string, (d: OwnedPrecon) => boolean> = {
  All: () => true,
  Owned: (d) => d.owned > 0,
  Favorites: (d) => d.favorite,
}

export function DeckBrowser({ slug, decks }: { slug: GameSlug; decks: OwnedPrecon[] }) {
  const [filter, setFilter] = useState('All')
  const matches = FILTERS[filter] ?? ((d: OwnedPrecon) => d.category === filter)
  return (
    <>
      <h1 className="text-2xl font-semibold">Preconstructed decks</h1>
      <SearchableList
        items={decks.filter(matches)}
        textOf={(d) => `${d.name} ${d.setCode} ${d.releaseYear}`}
        placeholder="Search decks by name, set code or year"
        empty={
          filter === 'Owned'
            ? 'Decks you add to your collection appear here.'
            : filter === 'Favorites'
              ? 'Star a deck to find it here.'
              : 'No decks here yet.'
        }
        filters={
          <Chips
            label="Filter decks"
            options={[...Object.keys(FILTERS), ...categoriesOf(decks)].map((c) => [c, c])}
            value={filter}
            onChange={setFilter}
          />
        }
      >
        {(shown) => (
          <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
            {shown.map((deck) => (
              <li key={deck.id} className="flex items-center gap-2 border-b border-border">
                <Link href={`/${slug}/decks/${encodeURIComponent(deck.id)}`} className="min-w-0 flex-1 py-3 hover:text-accent">
                  <span className="block truncate font-medium">{deck.name}</span>
                  <span className="label mt-0.5 block truncate">
                    {deck.category} · {deck.setCode} · {deck.releaseYear}
                    {deck.owned > 0 && <span className="text-emerald"> · {deck.owned} owned</span>}
                  </span>
                </Link>
                <FavoriteButton type="precon" id={deck.id} name={deck.name} favorite={deck.favorite} />
              </li>
            ))}
          </ul>
        )}
      </SearchableList>
    </>
  )
}

export function OwnedDeckStepper({ deck }: { deck: OwnedPrecon }) {
  const [owned, change] = useChange(deck.owned)
  return (
    <Stepper
      value={owned}
      label={`Copies of ${deck.name}`}
      onStep={(delta) => change(owned + delta, () => changeOwnedPrecon(deck.id, delta))}
    />
  )
}
