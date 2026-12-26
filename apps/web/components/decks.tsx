'use client'

import { search } from '@banishd/api/search'
import Link from 'next/link'
import { useDeferredValue, useState } from 'react'
import { GAMES, type GameSlug, magicArchetype } from '@/lib/games'
import { cards } from '@/lib/lists'
import { type DeckFilters, filtersAsSearch, isFiltering, NO_FILTERS } from '@/lib/meta-filters'
import type { Banlist, DeckSummary, Decks as AllDecks, MagicFormat, Ranking } from '@/lib/types'
import { CardImage } from './card-sheet'
import { ProgressBar } from './catalog'
import { ActionLabel, actionButton, EmptyMessage, GameBadge, SearchBar, Spinner } from './controls'
import { DeckFilterBar, DeckResultList, LoadError, useDeckResults } from './deck-results'
import { DeckForm } from './deck-form'
import { ArchetypeCard, MetaCredit } from './meta'
import { useTourCategory } from './tour'
import { useMagicRanking } from './use-magic-ranking'
import { useGrowing, useRemembered, useRememberedScroll } from './use-remembered'

const SECTIONS = { own: 'Your decks', community: 'Community', meta: 'Meta decks' } as const
type Section = keyof typeof SECTIONS

/** The decks the user builds, those other people share, and those that do best in tournaments. */
export function Decks(props: {
  slug: GameSlug
  /** The Yu-Gi-Oh! archetypes that do best in tournaments. */
  ranking?: Ranking
  /** The formats of Magic there are tournament decks for. */
  metaFormats: MagicFormat[]
  banlists: Banlist[]
} & AllDecks) {
  const { slug, own, community, formats } = props
  const [chosen, setSection] = useRemembered<Section>(`decks:${slug}:section`, 'own')
  const section = (useTourCategory() as Section | undefined) ?? chosen
  const [creating, setCreating] = useState(false)
  useRememberedScroll(`decks:${slug}:${section}:scroll`)
  return (
    <>
      <nav aria-label="Decks" data-tour="decks" className="mb-4 flex gap-1 rounded-lg border border-border bg-surface p-1">
        {(Object.keys(SECTIONS) as Section[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={key === section}
            className="press h-9 flex-1 rounded-md text-sm text-dim aria-pressed:bg-primary aria-pressed:font-semibold aria-pressed:text-on-primary"
            onClick={() => setSection(key)}
          >
            {SECTIONS[key]}
          </button>
        ))}
      </nav>
      {section === 'own' && (
        <>
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-semibold">Your decks</h1>
            <div>
              <button type="button" className={`px-4 ${actionButton(true)}`} onClick={() => setCreating(true)}>
                <ActionLabel icon="add">New deck</ActionLabel>
              </button>
            </div>
          </div>
          {own.length === 0 ? (
            <EmptyMessage title={`No ${GAMES[slug].name} decks yet`}>
              Build one card by card, paste a decklist, or start from one of the meta decks. You see what you are missing and whether it may
              be played.
            </EmptyMessage>
          ) : (
            <DeckRows decks={own} detail={(deck) => (deck.public ? 'Public' : 'Private')} />
          )}
        </>
      )}
      {section === 'community' && <Community decks={community} />}
      {section === 'meta' && <Meta slug={slug} ranking={props.ranking} formats={props.metaFormats} banlists={props.banlists} />}
      {creating && <DeckForm slug={slug} formats={formats} onClose={() => setCreating(false)} />}
    </>
  )
}

type Row = Omit<DeckSummary, 'owned'> & { owned?: number }

export function DeckRows({ decks, detail, badge }: { decks: Row[]; detail: (deck: Row) => string; badge?: boolean }) {
  return (
    <ul className="mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-2">
      {decks.map((deck) => (
        <li key={deck.id}>
          <Link href={`/decks/${deck.id}`} className="panel flex items-center gap-3 px-2.5 py-2 transition-colors hover:border-muted">
            <CardImage src={deck.imageUrl} className="w-[42px] rounded-[5px]" game={deck.game} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-semibold">{deck.name}</span>
                {badge && <GameBadge game={deck.game} />}
              </span>
              <span className="mt-0.5 block truncate text-xs text-muted">
                {[deck.formatName, cards(deck.cards), detail(deck)].join(' · ')}
              </span>
              {deck.owned !== undefined && deck.cards > 0 && (
                <span className="mt-1.5 flex items-center gap-3 font-mono text-xs text-muted">
                  <ProgressBar value={deck.owned / deck.cards} className="h-[3px] flex-1 rounded-full" />
                  <span className={deck.owned > 0 ? 'text-emerald' : ''}>
                    Own {deck.owned}/{deck.cards}
                  </span>
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Community({ decks }: { decks: DeckSummary[] }) {
  const [query, setQuery] = useState('')
  const wanted = useDeferredValue(query)
  const found = search(decks, wanted, (d) => [d.name, d.owner, d.formatName])
  if (decks.length === 0) {
    return <EmptyMessage title="No public decks yet">Decks that people make public show up here. Yours can be the first.</EmptyMessage>
  }
  return (
    <>
      <SearchBar value={query} onChange={setQuery} placeholder="Search decks, people or formats..." />
      {found.length === 0 && <EmptyMessage title="No matching decks">Try a different search.</EmptyMessage>}
      <DeckRows decks={found} detail={(deck) => `by ${deck.owner}`} />
    </>
  )
}

/** The archetypes that do best in tournaments, or one by one the decks that did. */
function Meta(props: { slug: GameSlug; formats: MagicFormat[]; ranking?: Ranking; banlists: Banlist[] }) {
  const { slug, formats, banlists, ranking: ofYugioh } = props
  const screen = `meta:${slug}`
  const [query, setQuery] = useRemembered(`${screen}:query`, '')
  const [format, setFormat] = useRemembered(`${screen}:format`, formats[0]?.id)
  const [view, setView] = useRemembered<'archetypes' | 'decks'>(`${screen}:view`, 'archetypes')
  const [filters, setFilters] = useRemembered<DeckFilters>(`${screen}:filters`, NO_FILTERS)
  const isFiltered = isFiltering(filters)
  const byDeck = view === 'decks'
  const magic = useMagicRanking(format, slug === 'mtg')
  const ranking = slug === 'mtg' ? magic.ranking : ofYugioh
  const wanted = useDeferredValue(query)
  const wantsResults = (byDeck || isFiltered) && !(slug === 'mtg' && !format)
  // The archetypes are searched here, whatever their filters are; sorting is for decks.
  const found = useDeckResults(
    wantsResults ? { ...(format && { format }), ...(byDeck && wanted.trim() && { q: wanted.trim() }) } : undefined,
    byDeck ? filters : { ...filters, sort: 'new' },
  )
  const shown = isFiltered ? found.results : ranking
  const ranked = (shown?.archetypes ?? []).map((archetype, i) => ({ archetype, rank: i + 1 }))
  const archetypes = search(ranked, wanted, (a) => [a.archetype.name]).sort((a, b) => a.rank - b.rank)
  const [visible, end] = useGrowing(archetypes, screen, `${wanted}|${format}|${JSON.stringify(filters)}`)
  if (slug === 'mtg' ? formats.length === 0 : !ranking) {
    return <EmptyMessage title="Could not load the decks">Please try again in a moment.</EmptyMessage>
  }
  return (
    <>
      <SearchBar value={query} onChange={setQuery} placeholder="Search meta decks..." />
      {formats.length > 0 && (
        <div role="group" aria-label="Format" className="pills mt-2.5">
          {formats.map(({ id, name }) => (
            <button key={id} type="button" className="pill" aria-pressed={id === format} onClick={() => setFormat(id)}>
              {name}
            </button>
          ))}
        </div>
      )}
      <div role="group" aria-label="Show" className="mt-2.5 flex gap-1.5">
        {(['archetypes', 'decks'] as const).map((key) => (
          <button key={key} type="button" className="pill" aria-pressed={key === view} onClick={() => setView(key)}>
            {key === 'archetypes' ? 'By archetype' : 'All decks'}
          </button>
        ))}
      </div>
      <DeckFilterBar filters={filters} onChange={setFilters} banlists={slug === 'mtg' ? [] : banlists} sortable={byDeck} />
      {byDeck ? (
        <>
          <MetaCredit slug={slug} />
          <DeckResultList slug={slug} found={found} filters={filters} named />
        </>
      ) : isFiltered && found.error ? (
        <LoadError error={found.error} onRetry={found.retry} />
      ) : shown ? (
        <>
          <MetaCredit slug={slug} ranking={isFiltered ? undefined : ranking} />
          {archetypes.length === 0 && <EmptyMessage title="No matching decks">Try a different search.</EmptyMessage>}
          <ul className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((row) => (
              <ArchetypeCard
                key={row.archetype.name}
                {...row}
                id={slug === 'mtg' ? magicArchetype(format!, row.archetype.name) : row.archetype.name}
                total={shown.total}
                search={filtersAsSearch(filters)}
              />
            ))}
          </ul>
        </>
      ) : magic.error ? (
        <LoadError error={magic.error} onRetry={magic.retry} />
      ) : (
        <p className="mt-6 flex justify-center">
          <Spinner label="Loading decks..." />
        </p>
      )}
      <div ref={end} />
    </>
  )
}
