'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { readDeckResults } from '@/lib/actions'
import { archetypeHref, archetypeOf, type GameSlug } from '@/lib/games'
import { type DeckFilters, filtersAsQuery, periodName, SORTS, TIMES, TOPS } from '@/lib/meta-filters'
import type { Banlist, DeckResults, MetaDeckSummary } from '@/lib/types'
import { EmptyMessage, Menu, Spinner } from './controls'
import { Icon } from './icons'
import { SortMenu } from './sort-menu'

/*
 * Tournament decks, filtered and sorted by the server: in the Meta decks section, and on the page
 * of an archetype.
 */

type Wanted = { format?: string; archetype?: string; q?: string }
type Page = { key: string; results?: DeckResults; error?: string }

/** What was read before, for when the user goes back to it. */
const read = new Map<string, DeckResults>()

/** The decks that fit. Nothing is read while [wanted] is undefined. */
export function useDeckResults(wanted: Wanted | undefined, filters: DeckFilters) {
  const query = wanted && { ...wanted, ...filtersAsQuery(filters) }
  const key = JSON.stringify(query ?? null)
  const [page, setPage] = useState<Page>()
  const [attempt, setAttempt] = useState(0)
  const [isAdding, setAdding] = useState(false)
  const results = read.get(key) ?? (page?.key === key ? page.results : undefined)
  const error = page?.key === key ? page.error : undefined
  const typed = Boolean(wanted?.q)

  useEffect(() => {
    if (!query || read.has(key)) return
    let stale = false
    // Not for every letter that is typed.
    const timer = setTimeout(
      async () => {
        const found = await readDeckResults(query)
        if (stale) return
        if ('error' in found) return setPage({ key, error: found.error })
        read.set(key, found)
        setPage({ key, results: found })
      },
      typed ? 300 : 0,
    )
    return () => {
      stale = true
      clearTimeout(timer)
    }
  }, [key, attempt]) // the key has all of the query

  const more = async () => {
    if (!query || !results || isAdding) return
    setAdding(true)
    const found = await readDeckResults({ ...query, offset: String(results.decks.length) })
    setAdding(false)
    if ('error' in found) return
    const all = { ...results, decks: [...results.decks, ...found.decks] }
    read.set(key, all)
    setPage({ key, results: all })
  }
  const retry = () => {
    setPage(undefined)
    setAttempt(attempt + 1)
  }
  return { results, error, retry, more, isAdding }
}

/** One choice of a few, on a button that stands out when it filters something. */
function FilterMenu<K extends string>(props: { label: string; options: Record<K, string>; value: K; first: K; onChange: (key: K) => void; align?: 'right' }) {
  const { label, options, value, first } = props
  return (
    <Menu
      label={`${label}: ${options[value]}`}
      align={props.align}
      className={`pill whitespace-nowrap ${value === first ? '' : 'border-accent! text-ink!'}`}
      items={(Object.keys(options) as K[]).map((key) => ({
        key,
        label: options[key],
        selected: key === value,
        onSelect: () => props.onChange(key),
      }))}
    >
      {value === first ? label : options[value]}
      <Icon name="down" className="size-3.5 text-dim" />
    </Menu>
  )
}

export function DeckFilterBar(props: {
  filters: DeckFilters
  onChange: (filters: DeckFilters) => void
  /** None for Magic, whose decks are always the recent ones. */
  banlists: Banlist[]
  sortable: boolean
}) {
  const { filters, onChange, banlists } = props
  const periods = { '': 'Current format', ...Object.fromEntries(banlists.map((b) => [b.since, periodName(b)])) }
  // What a banlist that is over had last week is not worth asking.
  const isOver = banlists.some((b) => b.since === filters.banlist && b.until)
  return (
    <div className="mt-2 flex items-start justify-between gap-2">
      <div role="group" aria-label="Filter decks" className="flex flex-wrap gap-1.5">
        <FilterMenu label="Place" options={TOPS} value={filters.top} first="" onChange={(top) => onChange({ ...filters, top })} />
        {!isOver && <FilterMenu label="Time" options={TIMES} value={filters.days} first="" onChange={(days) => onChange({ ...filters, days })} />}
        {banlists.length > 0 && (
          <FilterMenu
            label="Banlist"
            align="right" // it is wide, and there is no room for that next to it on a phone
            options={periods}
            value={filters.banlist}
            first=""
            onChange={(banlist) => onChange({ ...filters, banlist, days: banlists.some((b) => b.since === banlist && b.until) ? '' : filters.days })}
          />
        )}
      </div>
      {props.sortable && <SortMenu what="decks" sorts={SORTS} value={filters.sort} onChange={(sort) => onChange({ ...filters, sort })} />}
    </div>
  )
}

/** The decks of [found], or why there are none. */
export function DeckResultList(props: { slug: GameSlug; found: ReturnType<typeof useDeckResults>; filters: DeckFilters; named?: boolean }) {
  const { results, error, retry, more, isAdding } = props.found
  if (error) return <LoadError error={error} onRetry={retry} />
  if (!results) {
    return (
      <p className="mt-6 flex justify-center">
        <Spinner label="Loading decks..." />
      </p>
    )
  }
  if (results.decks.length === 0) {
    return <EmptyMessage title="No matching decks">No player with a published decklist fits. Try other filters.</EmptyMessage>
  }
  return (
    <>
      <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
        {results.decks.map((deck) => (
          <DeckResult key={`${deck.archetype}|${deck.id}`} deck={deck} archetype={deck.archetype} named={props.named} />
        ))}
      </ul>
      {results.decks.length < results.matching && (
        <button type="button" className="pill mx-auto mt-4 h-10 px-5" disabled={isAdding} onClick={more}>
          {isAdding ? 'Loading...' : `Show more of ${results.matching}`}
        </button>
      )}
    </>
  )
}

export function LoadError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <EmptyMessage title="Could not load the decks">
      {error}{' '}
      <button type="button" className="text-ink underline underline-offset-2" onClick={onRetry}>
        Try again
      </button>
    </EmptyMessage>
  )
}

function DeckResult({ deck, archetype, named }: { deck: MetaDeckSummary; archetype: string; named?: boolean }) {
  const { name } = archetypeOf(archetype)
  return (
    <li className="panel relative px-3 py-2.5 transition-colors hover:border-muted">
      <div className="flex items-center gap-2">
        <Link
          href={`${archetypeHref(archetype)}/${encodeURIComponent(deck.id)}`}
          prefetch={false}
          className="min-w-0 flex-1 truncate text-sm font-semibold after:absolute after:inset-0 after:rounded-lg"
        >
          {deck.name}
        </Link>
        <span className={`shrink-0 text-xs font-semibold ${deck.placement === 'Winner' ? 'text-gold' : 'text-dim'}`}>{deck.placement}</span>
      </div>
      <p className="mt-1 truncate text-xs text-dim">
        {deck.tournament}
        {deck.players && ` · ${deck.players} players`}
      </p>
      <p className="mt-0.5 truncate text-xs text-muted">
        {[named && name !== deck.name && name, deck.player, deck.played].filter(Boolean).join(' · ')}
      </p>
    </li>
  )
}
