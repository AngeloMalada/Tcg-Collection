'use client'

import { useEffect, useState } from 'react'
import { changeList, findPrintings, searchNames } from '@/lib/actions'
import type { Game } from '@/lib/games'
import type { ListEntry, ListType, Printing } from '@/lib/types'
import { CardImage } from './card-browser'
import { Chips, Stepper } from './controls'
import { Dialog } from './dialog'
import { toast } from './toast'
import { useChange } from './use-change'

export function Lists({ game, entries }: { game: Game; entries: ListEntry[] }) {
  const [listType, setListType] = useState<ListType>('WANT')
  const [adding, setAdding] = useState(false)
  const shown = entries.filter((e) => e.listType === listType)
  const count = (type: ListType) =>
    entries.filter((e) => e.listType === type).reduce((sum, e) => sum + e.quantity, 0)
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Lists</h1>
        <button type="button" className="button-primary" onClick={() => setAdding(true)}>
          Add a card
        </button>
      </div>
      <div className="my-5">
        <Chips
          label="List"
          options={[
            ['WANT', `Want (${count('WANT')})`],
            ['TRADE', `Trade (${count('TRADE')})`],
          ]}
          value={listType}
          onChange={setListType}
        />
      </div>
      {shown.length === 0 ? (
        <p className="py-16 text-center text-dim">
          {listType === 'WANT' ? 'Add the cards you are looking for.' : 'Add the cards you would trade away.'}
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-x-8 md:grid-cols-2">
          {shown.map((entry) => (
            <Entry key={`${entry.entryKey}|${entry.foil}`} entry={entry} />
          ))}
        </ul>
      )}
      {adding && <AddDialog game={game} listType={listType} onClose={() => setAdding(false)} />}
    </>
  )
}

function Entry({ entry }: { entry: ListEntry }) {
  const [quantity, change] = useChange(entry.quantity)
  const { listType, foil, cardId, cardName, game } = entry
  return (
    <li className="flex items-center gap-3 border-b border-border py-3">
      <div className="w-12 shrink-0">
        <CardImage card={{ name: '', imageUrl: entry.card?.imageUrl ?? null }} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{cardName}</p>
        <p className="label truncate">
          {entry.card ? `${entry.setName} · ${entry.card.collectorNumber}` : 'Any version'}
          {foil && <span className="text-gold"> · Foil</span>}
        </p>
      </div>
      <Stepper
        value={quantity}
        label={`Copies of ${cardName}`}
        onStep={(delta) =>
          change(quantity + delta, () => changeList({ listType, foil, cardId, cardName, game, delta }))
        }
      />
    </li>
  )
}

function AddDialog({ game, listType, onClose }: { game: Game; listType: ListType; onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [names, setNames] = useState<string[]>()
  const [name, setName] = useState<string>()
  const [printings, setPrintings] = useState<Printing[]>()
  const [failed, setFailed] = useState(false)
  const [foil, setFoil] = useState(false)
  const [saving, setSaving] = useState(false)
  const trimmed = query.trim()

  useEffect(() => {
    if (trimmed.length < 2) return
    let current = true
    const timer = setTimeout(() => {
      searchNames(game, trimmed).then(
        (found) => current && (setFailed(false), setNames(found)),
        () => current && setFailed(true),
      )
    }, 300)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [game, trimmed])

  function choose(chosen: string) {
    setName(chosen)
    setPrintings(undefined)
    setFailed(false)
    findPrintings(game, chosen).then(setPrintings, () => setFailed(true))
  }

  async function add(cardId: string | null) {
    setSaving(true)
    const result = await changeList({ listType, foil, cardId, cardName: name!, game, delta: 1 }).catch(() => ({
      error: 'Could not save. Check your connection and try again.',
    }))
    setSaving(false)
    toast(result?.error ?? `Added ${name}.`)
    if (!result) onClose()
  }

  const row = 'flex w-full items-center gap-3 border-b border-border py-2 text-left hover:text-accent disabled:opacity-50'
  if (!name) {
    return (
      <Dialog title={`Add to ${listType === 'WANT' ? 'want' : 'trade'} list`} onClose={onClose}>
        <input
          type="search"
          autoFocus
          className="field"
          placeholder="Card name"
          aria-label="Card name"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="mt-3 min-h-64">
          {failed ? (
            <p className="py-6 text-dim">Search is not available right now. Please try again.</p>
          ) : trimmed.length < 2 || !names ? null : names.length === 0 ? (
            <p className="py-6 text-dim">No card has that name.</p>
          ) : (
            names.map((n) => (
              <button key={n} type="button" className={`${row} min-h-11`} onClick={() => choose(n)}>
                {n}
              </button>
            ))
          )}
        </div>
      </Dialog>
    )
  }
  return (
    <Dialog title={name} onClose={onClose}>
      <div className="flex items-center justify-between">
        <button type="button" className="h-10 text-sm text-dim hover:text-ink" onClick={() => setName(undefined)}>
          ← Search again
        </button>
        <label className="flex h-10 items-center gap-2 text-sm">
          <input type="checkbox" checked={foil} onChange={(e) => setFoil(e.target.checked)} className="size-4" />
          Foil
        </label>
      </div>
      <button type="button" className={`${row} min-h-14 font-medium`} disabled={saving} onClick={() => add(null)}>
        Any version
      </button>
      {printings?.map(({ card, setName, releaseDate }) => (
        <button key={card.id} type="button" className={row} disabled={saving} onClick={() => add(card.id)}>
          <span className="w-10 shrink-0">
            <CardImage card={{ name: '', imageUrl: card.imageUrl }} />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{setName}</span>
            <span className="label block truncate">
              {[card.collectorNumber, card.rarity, releaseDate.slice(0, 4)].filter(Boolean).join(' · ')}
            </span>
          </span>
        </button>
      ))}
      {!printings && (
        <p className="py-4 text-sm text-dim">{failed ? 'Could not load the versions of this card.' : 'Loading versions…'}</p>
      )}
    </Dialog>
  )
}
