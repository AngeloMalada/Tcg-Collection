'use client'

import { useEffect, useState, useTransition } from 'react'
import { changeList, findPrintings, searchNames } from '@/lib/actions'
import { type Game, GAMES, type GameSlug } from '@/lib/games'
import { LIST_TYPES } from '@/lib/lists'
import type { ListSummary, Printing } from '@/lib/types'
import { CardImage } from './card-sheet'
import { actionButton, GameBadge, SearchBar, Spinner, StepButton, Switch } from './controls'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { Rolling } from './motion'
import { toast } from './toast'
import { save } from './use-change'

type TargetList = Pick<ListSummary, 'id' | 'name' | 'type'>

/** Adds any card to a list: search by name, then pick any version or one printing, foil or not, and how many. */
export function AddCard({ slug, list, onClose }: { slug: GameSlug; list: TargetList; onClose: () => void }) {
  const { name: gameName } = GAMES[slug]
  /** Undefined at first, and null when the user came back to choose another. */
  const [name, setName] = useState<string | null>()
  if (name) return <PickVersion slug={slug} list={list} name={name} onBack={() => setName(null)} onClose={onClose} />
  return (
    <Dialog title={`Add to ${list.name}`} still={name === null} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">Search any {gameName} card. Typos and partial names are fine.</p>
      <NameSearch slug={slug} onPick={setName} />
    </Dialog>
  )
}

/** Finds a card of the game by name. */
function NameSearch({ slug, onPick }: { slug: GameSlug; onPick: (name: string) => void }) {
  const { game } = GAMES[slug]
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<{ query: string; names: string[] | null }>()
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

  const note = 'py-3 text-sm text-muted'
  return (
    <>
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
              className="enter block min-h-11 w-full truncate rounded-md px-2 text-left hover:bg-raised"
              onClick={() => onPick(n)}
            >
              {n}
            </button>
          ))
        )}
      </div>
    </>
  )
}

/** Every printing of a card; undefined until they are here, and none if that failed. */
function usePrintings(game: Game, name: string) {
  const [found, setFound] = useState<{ name: string; printings: Printing[] }>()
  useEffect(() => {
    let current = true
    findPrintings(game, name).then(
      (printings) => current && setFound({ name, printings }),
      () => current && setFound({ name, printings: [] }),
    )
    return () => {
      current = false
    }
  }, [game, name])
  return found?.name === name ? found.printings : undefined
}

function PickVersion(props: { slug: GameSlug; list: TargetList; name: string; onBack: () => void; onClose: () => void }) {
  const { name, list } = props
  const { game, foil: foilName } = GAMES[props.slug]
  const printings = usePrintings(game, name)
  /** Null for any version. */
  const [chosen, setChosen] = useState<Printing | null>(null)
  const [foil, setFoil] = useState(false)
  const [quantity, setQuantity] = useState(1)
  const [saving, startSaving] = useTransition()
  const [added, setAdded] = useState(false)

  const add = () =>
    startSaving(async () => {
      const card = { foil, cardId: chosen?.card.id ?? null, cardName: name, delta: quantity }
      if (!(await save(changeList(list.id, card)))) return
      const version = chosen ? ` (${chosen.setCode} #${chosen.card.collectorNumber})` : ''
      toast(`Added ${quantity}× ${name}${version} to ${list.name}.`)
      setAdded(true)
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
      still
      closed={added}
      onClose={props.onClose}
    >
      <div role="radiogroup" aria-label="Version" className="grid max-h-[45dvh] grid-cols-1 gap-1.5 overflow-y-auto">
        <Version
          slug={props.slug}
          selected={chosen === null}
          imageUrl={printings?.find((p) => p.card.imageUrl)?.card.imageUrl}
          title="Any version"
          subtitle="Any printing from any set will do"
          owned={printings?.reduce((sum, p) => sum + p.owned, 0) ?? 0}
          onSelect={() => setChosen(null)}
        />
        {printings?.map((printing) => (
          <PrintingOption
            key={printing.card.id}
            slug={props.slug}
            printing={printing}
            owned={printing.owned}
            selected={chosen === printing}
            onSelect={() => setChosen(printing)}
          />
        ))}
        {!printings && (
          <p className="py-2">
            <Spinner label="Finding printings..." />
          </p>
        )}
        {printings?.length === 0 && (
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
          <span className="w-7 text-center text-lg font-semibold" style={{ color: LIST_TYPES[list.type].accent }}>
            <Rolling value={quantity} />
          </span>
          <StepButton icon="add" label="One more" primary disabled={quantity >= 99} onClick={() => setQuantity(quantity + 1)} />
          <button type="button" className={`ml-1 ${actionButton(true)}`} disabled={saving} onClick={add}>
            {saving ? 'Adding…' : 'Add to list'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

/** One printing to choose from, in a group of radio buttons if it can be [selected]. */
export function PrintingOption(props: {
  slug: GameSlug
  printing: Omit<Printing, 'owned'>
  owned: number
  selected?: boolean
  onSelect: () => void
}) {
  const { card, setName, setCode, releaseDate } = props.printing
  return (
    <Version
      slug={props.slug}
      selected={props.selected}
      imageUrl={card.imageUrl}
      title={setName}
      subtitle={[`${setCode} #${card.collectorNumber}`, card.rarity, releaseDate.slice(0, 4)].filter(Boolean).join(' · ')}
      owned={props.owned}
      onSelect={props.onSelect}
    />
  )
}

function Version(props: {
  slug: GameSlug
  selected?: boolean
  imageUrl: string | null | undefined
  title: string
  subtitle: string
  owned: number
  onSelect: () => void
}) {
  return (
    <button
      type="button"
      role={props.selected === undefined ? undefined : 'radio'}
      aria-checked={props.selected}
      onClick={props.onSelect}
      className="flex items-center gap-2.5 rounded-lg border-2 border-border transition-colors hover:border-muted px-2.5 py-1.5 text-left aria-checked:border-ink aria-checked:bg-raised"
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
