'use client'

import Link from 'next/link'
import { useDeferredValue, useState } from 'react'
import { CATEGORIES, type GameSlug } from '@/lib/games'
import { search } from '@tcg-collection/api/search'
import type { OwnedSet, Precon, Ranking } from '@/lib/types'
import { CodeBadge, EmptyMessage, FavoriteButton, SearchBar } from './controls'
import { Icon } from './icons'
import { ArchetypeCard, MetaCredit } from './meta'
import { useGlide } from './motion'
import { NewPrecon, PreconCard, PreconSheet } from './precons'
import { useGrowing, useRemembered, useRememberedScroll } from './use-remembered'

const UNIVERSES_BEYOND = 'Universes Beyond'
const PRECONS = 'Precons'
const META = 'Meta'
const ALL = 'All'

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
  | { type: 'set'; set: OwnedSet }
  | { type: 'precon'; precon: Precon }
  | { type: 'archetype'; archetype: Ranking['archetypes'][number]; rank: number }

export function Catalog(props: {
  slug: GameSlug
  sets: OwnedSet[]
  precons: Precon[]
  /** The archetypes that do best in tournaments. */
  ranking?: Ranking
}) {
  const { slug, ranking } = props
  const screen = `catalog:${slug}`
  const [category, setCategory] = useRemembered(`${screen}:category`, CATEGORIES[slug][0]!)
  const [query, setQuery] = useRemembered(`${screen}:query`, '')
  const [openId, setOpenId] = useState<string>()
  const glide = useGlide()
  const [creating, setCreating] = useState(false)
  useRememberedScroll(`${screen}:scroll`)

  const wanted = useDeferredValue(query)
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

  const pills: [string, number][] = [
    ...groups.map((g): [string, number] => [g.name, g.sets.length]),
    ...(slug === 'mtg' ? [[UNIVERSES_BEYOND, beyond.sets.length + beyondPrecons.length] as [string, number]] : []),
    [PRECONS, precons.length],
    ...(ranking ? [[META, archetypes.length] as [string, number]] : []),
    [ALL, sets.length + precons.length],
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
  if (category === META) {
    rows.push(...archetypes.map((a) => ({ type: 'archetype' as const, ...a })))
  }
  const [visible, end] = useGrowing(rows, screen, `${category}|${wanted}`)
  const open = props.precons.find((p) => p.id === openId)

  return (
    <>
      <SearchBar value={query} onChange={setQuery} placeholder="Search sets, precons, or codes..." />
      <div role="group" aria-label="Category" className="pills mt-2.5">
        {pills.map(([name, count]) => (
          <button key={name} type="button" className="pill" aria-pressed={name === category} onClick={() => setCategory(name)}>
            {name}
            <span className="font-mono opacity-65">{count}</span>
          </button>
        ))}
      </div>
      {category === META && ranking && <MetaCredit ranking={ranking} />}
      {rows.length === 0 ? (
        <EmptyMessage title={category === META ? 'No matching decks' : 'No matching sets or precons'}>Try a different search or category.</EmptyMessage>
      ) : (
        <ul ref={glide} className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2 lg:grid-cols-3">
          {visible.map((row) =>
            row.type === 'archetype' ? (
              <ArchetypeCard key={row.archetype.name} {...row} total={ranking!.total} />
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
      {creating && <NewPrecon slug={slug} onClose={() => setCreating(false)} />}
    </>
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
