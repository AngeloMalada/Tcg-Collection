'use client'

import { useEffect, useState, useTransition } from 'react'
import { changeList, findPrintings, searchNames } from '@/lib/actions'
import { GAMES, type GameSlug } from '@/lib/games'
import type { ListType, Printing } from '@/lib/types'
import { CardImage } from './card-sheet'
import { actionButton, GameBadge, LISTS, SearchBar, Spinner, StepButton, Switch } from './controls'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { toast } from './toast'
import { save } from './use-change'

/** Adds any card to a list: search by name, then pick any version or one printing, foil or not, and how many. */
export function AddCard({ slug, listType, onClose }: { slug: GameSlug; listType: ListType; onClose: () => void }) {
  const { game, name: gameName } = GAMES[slug]
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ query: string; names: string[] | null }>()
  const [name, setName] = useState<string>()
  const wanted = query.trim()

  useEffect(() => {
    if (wanted.length < 2) return
    let current = true
    const timer = setTimeout(() => {
      searchNames(game, wanted).then(
        (names) => current && setResults({ query: wanted, names }),
        () => current && setResults({ query: wanted, names: null }),
      )
    }, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [game, wanted])

  if (name) return <PickVersion slug={slug} listType={listType} name={name} onBack={() => setName(undefined)} onClose={onClose} />
  const note = 'py-3 text-sm text-muted'
  return (
    <Dialog title={`Add to ${LISTS[listType].name.toLowerCase()}`} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">Search any {gameName} card. Typos and partial names are fine.</p>
      <SearchBar value={query} onChange={setQuery} placeholder="Card name..." autoFocus />
      <div className="mt-2 min-h-72">
        {wanted.length < 2 ? (
          <p className={note}>Type at least two letters.</p>
        ) : !results || (results.query !== wanted && !results.names?.length) ? (
          <p className="py-3">
            <Spinner label="Searching..." />
          </p>
        ) : results.names === null ? (
          <p className={note}>Search is not available right now. Please try again.</p>
        ) : results.names.length === 0 ? (
          <p className={note}>No cards match “{wanted}”.</p>
        ) : (
          results.names.map((n) => (
            <button
              key={n}
              type="button"
              className="block min-h-11 w-full truncate rounded-md px-2 text-left hover:bg-raised"
              onClick={() => setName(n)}
            >
              {n}
            </button>
          ))
        )}
      </div>
    </Dialog>
  )
}

function PickVersion(props: { slug: GameSlug; listType: ListType; name: string; onBack: () => void; onClose: () => void }) {
  const { name, listType } = props
  const { game, foil: foilName } = GAMES[props.slug]
  const [printings, setPrintings] = useState<Printing[]>()
  const [failed, setFailed] = useState(false)
  /** Null for any version. */
  const [chosen, setChosen] = useState<Printing | null>(null)
  const [foil, setFoil] = useState(false)
  const [quantity, setQuantity] = useState(1)
  const [saving, startSaving] = useTransition()

  useEffect(() => {
    let current = true
    findPrintings(game, name).then(
      (found) => current && setPrintings(found),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [game, name])

  const add = () =>
    startSaving(async () => {
      const entry = { listType, foil, cardId: chosen?.card.id ?? null, cardName: name, game, delta: quantity }
      if (!(await save(changeList(entry)))) return
      const version = chosen ? ` (${chosen.setCode} #${chosen.card.collectorNumber})` : ''
      toast(`Added ${quantity}× ${name}${version} to your ${LISTS[listType].name.toLowerCase()}.`)
      props.onClose()
    })

  return (
    <Dialog
      title={name}
      heading={
        <span className="flex items-start gap-1">
          <button
            type="button"
            className="-mt-2 -ml-2.5 flex size-10 shrink-0 items-center justify-center"
            aria-label="Back to results"
            onClick={props.onBack}
          >
            <Icon name="back" />
          </button>
          <h2 className="text-lg font-semibold">{name}</h2>
        </span>
      }
      onClose={props.onClose}
    >
      <div role="radiogroup" aria-label="Version" className="grid max-h-[45dvh] gap-1.5 overflow-y-auto">
        <Version
          slug={props.slug}
          selected={chosen === null}
          imageUrl={printings?.find((p) => p.card.imageUrl)?.card.imageUrl}
          title="Any version"
          subtitle="Any printing from any set will do"
          owned={printings?.reduce((sum, p) => sum + p.owned, 0) ?? 0}
          onSelect={() => setChosen(null)}
        />
        {printings?.map((printing) => {
          const { card, setName, setCode, releaseDate, owned } = printing
          return (
            <Version
              key={card.id}
              slug={props.slug}
              selected={chosen === printing}
              imageUrl={card.imageUrl}
              title={setName}
              subtitle={[`${setCode} #${card.collectorNumber}`, card.rarity, releaseDate.slice(0, 4)].filter(Boolean).join(' · ')}
              owned={owned}
              onSelect={() => setChosen(printing)}
            />
          )
        })}
        {!printings && !failed && (
          <p className="py-2">
            <Spinner label="Finding printings..." />
          </p>
        )}
        {(failed || printings?.length === 0) && (
          <p className="py-2 text-sm text-muted">No printings found. You can still add it as any version.</p>
        )}
      </div>
      <div className="mt-4 grid gap-4">
        <Switch
          label={foilName}
          description={game === 'YUGIOH' ? 'Only a holographic copy' : 'Only a foil copy'}
          checked={foil}
          onChange={setFoil}
        />
        <div className="flex items-center gap-2.5">
          <StepButton icon="remove" label="One less" disabled={quantity <= 1} onClick={() => setQuantity(quantity - 1)} />
          <span className="w-7 text-center text-lg font-semibold" style={{ color: LISTS[listType].accent }}>
            {quantity}
          </span>
          <StepButton icon="add" label="One more" primary disabled={quantity >= 99} onClick={() => setQuantity(quantity + 1)} />
          <button type="button" className={`ml-1 ${actionButton(true)}`} disabled={saving} onClick={add}>
            {saving ? 'Adding…' : `Add to ${LISTS[listType].short.toLowerCase()}`}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

function Version(props: {
  slug: GameSlug
  selected: boolean
  imageUrl: string | null | undefined
  title: string
  subtitle: string
  owned: number
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={props.selected}
      onClick={props.onSelect}
      className="flex items-center gap-2.5 rounded-lg border-2 border-border px-2.5 py-1.5 text-left aria-checked:border-ink aria-checked:bg-raised"
    >
      <CardImage src={props.imageUrl} className="w-9 rounded" fallback={<GameBadge game={GAMES[props.slug].game} />} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{props.title}</span>
        <span className="mono block truncate">{props.subtitle}</span>
      </span>
      {props.owned > 0 && <span className="text-xs text-emerald">Own {props.owned}</span>}
    </button>
  )
}
