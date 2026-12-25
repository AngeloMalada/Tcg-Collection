'use client'

import Link from 'next/link'
import { useDeferredValue, useEffect, useRef, useState } from 'react'
import { CATEGORIES, GAMES, type GameSlug, magicArchetype } from '@/lib/games'
import { searchCards } from '@/lib/actions'
import { search } from '@tcg-collection/api/search'
import type { FoundCard, MagicFormat, OwnedSet, Precon, Ranking } from '@/lib/types'
import { CardImage } from './card-sheet'
import { CardVersions } from './card-versions'
import { CodeBadge, EmptyMessage, FavoriteButton, GameBadge, SearchBar, Spinner } from './controls'
import { Icon } from './icons'
import { ArchetypeCard, MetaCredit } from './meta'
import { useGlide } from './motion'
import { NewPrecon, PreconCard, PreconSheet } from './precons'
import { useTourCategory } from './tour'
import { useGrowing, useRemembered, useRememberedScroll } from './use-remembered'
import { useMagicRanking } from './use-magic-ranking'
import { useSearch } from './use-search'

const CARDS = 'Cards'
const UNIVERSES_BEYOND = 'Universes Beyond'
const PRECONS = 'Precons'
const META = 'Meta'
const ALL = 'All'

const EMPTY: Record<string, string> = { [CARDS]: 'No matching cards', [META]: 'No matching decks', [PRECONS]: 'No matching precons' }

const order = (sets: OwnedSet[]) =>
  sets.toSorted(
    (a, b) =>
      Number(b.favorite) - Number(a.favorite) ||
      b.releaseDate.localeCompare(a.releaseDate) ||
      a.name.localeCompare(b.name),
  )

type Row =
  | { type: 'heading'; name: string; count: number }
  | { type: 'preconHeading'; name: string; count: number }
  | { type: 'card'; card: FoundCard }
  | { type: 'set'; set: OwnedSet }
  | { type: 'precon'; precon: Precon }
  | { type: 'archetype'; archetype: Ranking['archetypes'][number]; rank: number }

export function Catalog(props: {
  slug: GameSlug
  sets: OwnedSet[]
  precons: Precon[]
  /** The Yu-Gi-Oh! archetypes that do best in tournaments. */
  ranking?: Ranking
  /** The formats of Magic there are tournament decks for. */
  formats: MagicFormat[]
}) {
  const { slug, formats } = props
  const screen = `catalog:${slug}`
  const [chosen, setCategory] = useRemembered(`${screen}:category`, CATEGORIES[slug][0]!)
  const category = useTourCategory() ?? chosen
  const pillRow = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useRemembered(`${screen}:query`, '')
  const [openId, setOpenId] = useState<string>()
  const [openCard, setOpenCard] = useState<string>()
  const [format, setFormat] = useRemembered(`${screen}:format`, formats[0]?.id)
  const magic = useMagicRanking(format, slug === 'mtg' && category === META)
  const ranking = slug === 'mtg' ? magic.ranking : props.ranking
  const glide = useGlide()
  const [creating, setCreating] = useState(false)
  useRememberedScroll(`${screen}:scroll`)

  // The chosen pill may be past the edge of a narrow screen.
  useEffect(() => {
    const row = pillRow.current!
    const pill = row.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!pill) return
    const edge = row.getBoundingClientRect()
    const { left, right, width } = pill.getBoundingClientRect()
    if (left < edge.left || right > edge.right) row.scrollBy({ left: left + width / 2 - edge.left - edge.width / 2 })
  }, [category])

  const wanted = useDeferredValue(query)
  const { game, name: gameName } = GAMES[slug]
  const cards = useSearch(game, query, searchCards)
  const sets = order(search(props.sets, wanted, (s) => [s.name, s.code]))
  const precons = search(props.precons, wanted, (p) => [p.name, p.category, p.setCode])
  const ranked = (ranking?.archetypes ?? []).map((archetype, i) => ({ archetype, rank: i + 1 }))
  const archetypes = search(ranked, wanted, (a) => [a.archetype.name]).sort((a, b) => a.rank - b.rank)
  const byCategory = Map.groupBy(sets, (s) => s.category)
  const groups = CATEGORIES[slug].flatMap((name) => {
    const found = byCategory.get(name)
    return found ? [{ name, sets: found }] : []
  })
  const beyond = { name: UNIVERSES_BEYOND, sets: sets.filter((s) => s.universesBeyond) }
  const beyondPrecons = precons.filter((p) => p.universesBeyond)

  const pills: [string, number | undefined][] = [
    [CARDS, cards.found?.length],
    ...groups.map((g): [string, number] => [g.name, g.sets.length]),
    ...(slug === 'mtg' ? [[UNIVERSES_BEYOND, beyond.sets.length + beyondPrecons.length] as [string, number]] : []),
    [PRECONS, precons.length],
    ...(props.ranking || formats.length > 0 ? [[META, ranking && archetypes.length] as [string, number | undefined]] : []),
    [ALL, sets.length + precons.length + (cards.found?.length ?? 0)],
  ]

  const isBeyond = category === UNIVERSES_BEYOND
  const shownGroups =
    category === ALL ? groups : isBeyond ? [beyond].filter((g) => g.sets.length > 0) : groups.filter((g) => g.name === category)
  const shownPrecons = category === ALL || category === PRECONS ? precons : isBeyond ? beyondPrecons : []
  const rows: Row[] = shownGroups.flatMap((g): Row[] => [
    { type: 'heading', name: g.name, count: g.sets.length },
    ...g.sets.map((set) => ({ type: 'set' as const, set })),
  ])
  if (shownPrecons.length > 0 || category === PRECONS) {
    const name = isBeyond ? 'Universes Beyond precons' : 'Precons & boxed sets'
    rows.push({ type: 'preconHeading', name, count: shownPrecons.length })
    rows.push(...shownPrecons.map((precon) => ({ type: 'precon' as const, precon })))
  }
  // Below the sets with the same name, wherever sets are shown.
  const showsCards = category !== META && category !== PRECONS
  if (showsCards && cards.found?.length) {
    rows.push({ type: 'heading', name: CARDS, count: cards.found.length })
    rows.push(...cards.found.map((card) => ({ type: 'card' as const, card })))
  }
  if (category === META) {
    rows.push(...archetypes.map((a) => ({ type: 'archetype' as const, ...a })))
  }
  const [visible, end] = useGrowing(rows, screen, `${category}|${wanted}|${format}`)
  const open = props.precons.find((p) => p.id === openId)

  return (
    <>
      <div data-tour="search" className="flex gap-2">
        <SearchBar value={query} onChange={setQuery} placeholder="Search cards, sets, or precons..." />
        <Link
          href={`/app/${slug}/sets/scan`}
          data-tour="scan-to-add"
          className="press flex h-[42px] shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-sm font-medium"
        >
          <Icon name="scan" className="size-[18px]" />
          Scan to add
        </Link>
      </div>
      <div ref={pillRow} role="group" aria-label="Category" data-tour="categories" className="pills mt-2.5">
        {pills.map(([name, count]) => (
          <button key={name} type="button" className="pill" aria-pressed={name === category} onClick={() => setCategory(name)}>
            {name}
            {count !== undefined && <span className="font-mono opacity-65">{count}</span>}
          </button>
        ))}
      </div>
      {category === META && formats.length > 0 && (
        <div role="group" aria-label="Format" className="pills mt-2">
          {formats.map(({ id, name }) => (
            <button key={id} type="button" className="pill" aria-pressed={id === format} onClick={() => setFormat(id)}>
              {name}
            </button>
          ))}
        </div>
      )}
      {category === META && ranking && <MetaCredit slug={slug} ranking={ranking} />}
      {rows.length === 0 ? (
        category === META && !ranking ? (
          magic.error ? (
            <EmptyMessage title="Could not load the decks">
              {magic.error}{' '}
              <button type="button" className="text-ink underline underline-offset-2" onClick={magic.retry}>
                Try again
              </button>
            </EmptyMessage>
          ) : (
            <p className="mt-6 flex justify-center">
              <Spinner label="Loading decks..." />
            </p>
          )
        ) : showsCards && cards.searching ? (
          <p className="mt-6 flex justify-center">
            <Spinner label="Searching cards..." />
          </p>
        ) : category === CARDS && !cards.enough ? (
          <EmptyMessage title={`Search every ${gameName} card`}>Type at least two letters of its name.</EmptyMessage>
        ) : showsCards && cards.found === null ? (
          <EmptyMessage title="Card search is not available">Please try again in a moment.</EmptyMessage>
        ) : (
          <EmptyMessage title={EMPTY[category] ?? 'No matching cards or sets'}>Try a different search or category.</EmptyMessage>
        )
      ) : (
        <ul ref={glide} className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((row) =>
            row.type === 'archetype' ? (
              <ArchetypeCard
                key={row.archetype.name}
                {...row}
                id={slug === 'mtg' ? magicArchetype(format!, row.archetype.name) : row.archetype.name}
                total={ranking!.total}
              />
            ) : row.type === 'card' ? (
              <CardRow key={`card:${row.card.name}`} card={row.card} slug={slug} onOpen={() => setOpenCard(row.card.name)} />
            ) : row.type === 'set' ? (
              <SetCard key={row.set.id} slug={slug} set={row.set} />
            ) : row.type === 'precon' ? (
              <PreconCard key={row.precon.id} precon={row.precon} onOpen={() => setOpenId(row.precon.id)} />
            ) : (
              <li key={row.name} className="mono col-span-full flex min-h-7 items-center justify-between pt-1 uppercase">
                <h2 className="font-semibold">{row.name}</h2>
                {row.type === 'heading' ? (
                  row.count
                ) : (
                  <span className="flex items-center gap-3">
                    {row.count}
                    <button
                      type="button"
                      className="press flex h-8 items-center gap-1 rounded-md border border-border bg-raised px-2 font-sans text-xs font-medium text-ink normal-case"
                      onClick={() => setCreating(true)}
                    >
                      <Icon name="add" className="size-3.5" />
                      Custom
                    </button>
                  </span>
                )}
              </li>
            ),
          )}
        </ul>
      )}
      <div ref={end} />
      {open && <PreconSheet precon={open} onClose={() => setOpenId(undefined)} />}
      {openCard && (
        <CardVersions
          game={game}
          name={openCard}
          signedIn
          onClose={() => {
            setOpenCard(undefined)
            cards.refresh() // the copies may have changed
          }}
        />
      )}
      {creating && <NewPrecon slug={slug} onClose={() => setCreating(false)} />}
    </>
  )
}

/** A card in any version. */
function CardRow({ slug, card, onOpen }: { slug: GameSlug; card: FoundCard; onOpen: () => void }) {
  return (
    <li className="panel grid transition-colors hover:border-muted">
      <button type="button" className="flex min-w-0 items-center gap-3 px-2.5 py-2 text-left" onClick={onOpen}>
        <CardImage src={card.imageUrl} className="w-[42px] rounded-[5px]" fallback={<GameBadge game={GAMES[slug].game} />} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold">{card.name}</span>
          <span className="mt-0.5 block truncate text-xs text-muted">{card.cardType}</span>
        </span>
        {card.owned > 0 && <span className="shrink-0 text-xs text-emerald">Own {card.owned}</span>}
      </button>
    </li>
  )
}

function SetCard({ slug, set }: { slug: GameSlug; set: OwnedSet }) {
  const progress = set.cardCount > 0 ? Math.min(1, set.collected / set.cardCount) : 0
  const type = set.setType.replaceAll('_', ' ')
  return (
    <li className={`panel relative px-3 py-2.5 transition-colors hover:border-muted ${set.favorite ? 'border-gold/55' : ''}`}>
      <div className="flex items-center gap-2 text-xs text-muted">
        <CodeBadge>{set.code}</CodeBadge>
        <span className="font-mono">{set.releaseDate.slice(0, 4)}</span>
        <span className="min-w-0 flex-1 truncate">· {type.charAt(0).toUpperCase() + type.slice(1)}</span>
        <span className="relative z-1 flex">
          <FavoriteButton type="set" id={set.id} name={set.name} favorite={set.favorite} />
        </span>
      </div>
      {/* The link covers the whole card. */}
      <Link
        href={`/app/${slug}/sets/${encodeURIComponent(set.id)}`}
        prefetch={false}
        className="mt-1.5 block truncate text-sm font-semibold after:absolute after:inset-0 after:rounded-lg"
      >
        {set.name}
      </Link>
      <div className={`mt-1.5 flex items-center gap-3 font-mono text-xs ${set.collected > 0 ? 'text-emerald' : 'text-muted'}`}>
        <ProgressBar value={progress} className="h-[3px] flex-1 rounded-full" />
        <span>
          {set.collected}/{set.cardCount}
        </span>
        <span>{Math.floor(progress * 100)}%</span>
      </div>
    </li>
  )
}

export function ProgressBar({ value, className }: { value: number; className: string }) {
  return (
    <div className={`overflow-hidden bg-raised ${className}`}>
      <div className="h-full bg-emerald transition-[width] duration-300" style={{ width: `${value * 100}%` }} />
    </div>
  )
}
