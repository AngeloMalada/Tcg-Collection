'use client'

import { search } from '@banishd/api/search'
import { useDeferredValue, useState } from 'react'
import type { GameSlug } from '@/lib/games'
import type { OwnedSet } from '@/lib/types'
import { SetCard } from './catalog'
import { EmptyMessage, SearchBar } from './controls'
import { besideSearch, SortMenu } from './sort-menu'
import { useGrowing, useRemembered } from './use-remembered'
import { WantMissing } from './want-missing'

const share = (set: OwnedSet) => (set.cardCount > 0 ? Math.min(1, set.collected / set.cardCount) : 0)
const SORTS = {
  share: { label: 'Most complete', short: 'Done', compare: (a: OwnedSet, b: OwnedSet) => share(b) - share(a) },
  missing: { label: 'Fewest missing', short: 'Missing', compare: (a: OwnedSet, b: OwnedSet) => a.cardCount - a.collected - (b.cardCount - b.collected) },
  collected: { label: 'Most cards collected', short: 'Cards', compare: (a: OwnedSet, b: OwnedSet) => b.collected - a.collected },
  newest: { label: 'Newest first', short: 'New', compare: (a: OwnedSet, b: OwnedSet) => b.releaseDate.localeCompare(a.releaseDate) },
}

/** The sets the user has cards of, with how much is there already. */
export function SetProgress({ slug, sets, unique }: { slug: GameSlug; sets: OwnedSet[]; unique: boolean }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useRemembered<keyof typeof SORTS>('set-progress:sort', 'share')
  const wanted = useDeferredValue(query)
  const found = search(sets, wanted, (s) => [s.name, s.code]).toSorted((a, b) => SORTS[sort].compare(a, b) || a.name.localeCompare(b.name))
  const [visible, end] = useGrowing(found, `set-progress:${slug}`, `${wanted}|${sort}`)
  const complete = sets.filter((s) => share(s) === 1).length
  if (sets.length === 0) return <EmptyMessage title="No sets started yet">Every set you have a card of shows up here, with how much of it you have.</EmptyMessage>
  return (
    <>
      <p className="mb-2.5 text-sm text-dim">
        You have cards of {sets.length} {sets.length === 1 ? 'set' : 'sets'}
        {complete > 0 && `, ${complete} of them complete`}.
      </p>
      <div className="flex gap-2">
        <SearchBar value={query} onChange={setQuery} placeholder="Search your sets..." />
        <SortMenu sorts={SORTS} value={sort} onChange={setSort} className={besideSearch} />
      </div>
      {found.length === 0 && <EmptyMessage title="No matching sets">You have no cards of a set like “{wanted.trim()}”.</EmptyMessage>}
      <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
        {visible.map((set) => (
          <SetCard key={set.id} slug={slug} set={set}>
            {share(set) < 1 && (
              <div className="relative z-1 mt-2.5">
                <WantMissing set={set} unique={unique} />
              </div>
            )}
          </SetCard>
        ))}
      </ul>
      <div ref={end} />
    </>
  )
}
