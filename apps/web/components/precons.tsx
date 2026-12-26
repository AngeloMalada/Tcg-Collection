'use client'

import { useEffect, useState, useTransition } from 'react'
import { changeOwnedPrecon, changePrecon, createPrecon, deletePrecon, openDeck } from '@/lib/actions'
import { rarityColor } from '@/lib/cards'
import { GAMES, type GameSlug, isGameSlug, slugOf } from '@/lib/games'
import type { DeckCard, Precon } from '@/lib/types'
import { actionButton, CodeBadge, FavoriteButton, GameBadge, Spinner, StepButton } from './controls'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { Rolling } from './motion'
import { toast } from './toast'
import { save, useChange } from './use-change'

function useOwned(precon: Precon) {
  const [owned, change, pending] = useChange(precon.owned)
  const step = (delta: 1 | -1) =>
    change(
      owned + delta,
      () => changeOwnedPrecon(precon.id, delta),
      delta > 0 ? `Added ${precon.name} and its cards to your collection.` : `Removed 1 copy of ${precon.name} and its cards.`,
    )
  return [owned, step, pending] as const
}

export function PreconCard({ precon, onOpen }: { precon: Precon; onOpen: () => void }) {
  const [owned, step, pending] = useOwned(precon)
  return (
    <li
      className={`panel relative px-3 py-2.5 transition-colors hover:border-muted ${precon.favorite ? 'border-gold/55' : owned > 0 ? 'border-emerald/55' : ''}`}
    >
      <div className="flex items-center gap-2 font-mono text-xs text-muted">
        <CodeBadge>{precon.setCode}</CodeBadge>
        <span className="min-w-0 flex-1 truncate">
          {precon.releaseYear} · {precon.category}
        </span>
        {owned > 0 && (
          <span className="badge flex items-center font-semibold text-emerald">
            <Icon name="check" className="size-3.5" />×
            <Rolling value={owned} />
          </span>
        )}
        <span className="relative z-1 flex">
          <FavoriteButton type="precon" id={precon.id} name={precon.name} favorite={precon.favorite} />
        </span>
      </div>
      <button
        type="button"
        className="mt-1.5 block w-full truncate text-left text-sm font-semibold after:absolute after:inset-0 after:rounded-lg"
        onClick={onOpen}
      >
        {precon.name}
      </button>
      <div className="mt-1.5 flex items-center justify-between">
        <span className="mono">{precon.cardCount === null ? 'Tap to inspect decklist' : `${precon.cardCount} cards`}</span>
        <span className="relative z-1 flex gap-1.5">
          {owned > 0 && <StepButton icon="remove" label={`Remove ${precon.name}`} disabled={pending} onClick={() => step(-1)} />}
          <button
            type="button"
            className="press flex h-8 min-w-16 items-center justify-center gap-1 rounded-md bg-accent px-2.5 text-xs font-semibold text-on-accent"
            aria-label={`Add ${precon.name}`}
            disabled={pending}
            onClick={() => step(1)}
          >
            {pending ? (
              <Spinner />
            ) : (
              <>
                <Icon name="add" className="size-3.5" />
                {owned > 0 ? '+1' : 'Add'}
              </>
            )}
          </button>
        </span>
      </div>
    </li>
  )
}

const isCustom = (precon: Precon) => precon.id.startsWith('precon:custom:')

export function PreconSheet({ precon, onClose }: { precon: Precon; onClose: () => void }) {
  const [editing, setEditing] = useState(false)
  const [owned, step, pending] = useOwned(precon)
  const [deck, setDeck] = useState<{ description: string; cards: DeckCard[] }>()
  const [failed, setFailed] = useState(false)
  // Loaded again once a copy has been added, for the owned counts.
  useEffect(() => {
    let current = true
    openDeck(precon.id).then(
      (loaded) => current && setDeck(loaded),
      () => current && setFailed(true),
    )
    return () => {
      current = false
    }
  }, [precon.id, precon.owned])

  if (editing && deck) return <PreconForm slug={slugOf(precon.game)} deck={{ ...precon, cards: deck.cards }} onClose={onClose} />
  return (
    <Dialog
      title={precon.name}
      heading={
        <span className="mono flex items-center gap-2">
          <GameBadge game={precon.game} />
          {precon.category} · {precon.releaseYear}
        </span>
      }
      onClose={onClose}
    >
      <h2 className="text-lg font-semibold">{precon.name}</h2>
      {deck?.description && <p className="mt-1 text-sm text-dim">{deck.description}</p>}
      <button type="button" className={`mt-3 ${actionButton(true)}`} disabled={pending || deck?.cards.length === 0} onClick={() => step(1)}>
        {pending ? (
          <Spinner label="Adding decklist…" />
        ) : (
          <>
            <Icon name="add" className="size-[18px]" />
            {owned > 0 ? `Add another copy (owned ×${owned})` : 'Add precon + cards to collection'}
          </>
        )}
      </button>
      <h3 className="mono mt-4 mb-2 border-t border-border pt-3 uppercase text-accent">
        Decklist{deck && ` · ${deck.cards.reduce((n, card) => n + card.inDeck, 0)} cards`}
      </h3>
      {!deck ? (
        failed ? (
          <p className="text-sm text-muted">The decklist could not be loaded. Close this and try again.</p>
        ) : (
          <Spinner label="Loading decklist…" />
        )
      ) : deck.cards.length === 0 ? (
        <p className="text-sm text-muted">No decklist is available for this precon yet.</p>
      ) : (
        <ul className="enter grid gap-1.5">
          {deck.cards.map((card) => (
            <li key={card.id} className="flex items-center gap-3 rounded-md border border-border bg-raised px-2.5 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {card.inDeck}× {card.name}
                </p>
                <p className="truncate text-xs text-muted">
                  <span className="font-medium" style={{ color: rarityColor(card.game, card.rarity) }}>
                    {card.rarity}
                  </span>{' '}
                  · {card.cardType}
                </p>
              </div>
              <span
                className={`font-mono text-xs font-semibold ${card.quantity > 0 ? 'text-emerald' : 'text-muted'}`}
                aria-label={`${card.quantity} owned`}
              >
                {card.quantity}
              </span>
            </li>
          ))}
        </ul>
      )}
      {isCustom(precon) && deck && (
        <div className="mt-4 grid gap-2">
          <button type="button" className={actionButton()} onClick={() => setEditing(true)}>
            Edit deck
          </button>
          <DeletePrecon precon={precon} onDeleted={onClose} />
        </div>
      )}
    </Dialog>
  )
}

/** Deletes a deck the user typed in, after a second look. */
function DeletePrecon({ precon, onDeleted }: { precon: Precon; onDeleted: () => void }) {
  const [asking, setAsking] = useState(false)
  const [busy, start] = useTransition()
  if (!asking) {
    return (
      <button type="button" className="h-10 text-sm text-danger" onClick={() => setAsking(true)}>
        Delete deck…
      </button>
    )
  }
  return (
    <>
      <p className="text-sm">Delete {precon.name}? Its cards belong to this deck alone, so they leave your collection and lists too.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={actionButton()} disabled={busy} onClick={() => setAsking(false)}>
          Keep it
        </button>
        <button
          type="button"
          className={`text-danger ${actionButton()}`}
          disabled={busy}
          onClick={() =>
            start(async () => {
              if (!(await save(deletePrecon(precon.id)))) return
              toast(`Deleted ${precon.name}.`)
              onDeleted()
            })
          }
        >
          Delete
        </button>
      </div>
    </>
  )
}

const DEFAULT_CATEGORY: Record<GameSlug, string> = { yugioh: 'Structure Deck', mtg: 'Commander Precon' }

/** Adds a deck the catalog does not have, from a typed or pasted decklist. */
export const NewPrecon = (props: { slug: GameSlug; onClose: () => void }) => <PreconForm {...props} />

/** The same for changing a [deck] the user typed in before. */
function PreconForm({ slug, deck, onClose }: { slug: GameSlug; deck?: Precon & { cards: DeckCard[] }; onClose: () => void }) {
  const [game, setGame] = useState(slug)
  const [category, setCategory] = useState(deck?.category ?? DEFAULT_CATEGORY[slug])
  const [saving, startSaving] = useTransition()
  const [saved, setSaved] = useState(false)

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    const name = String(form.get('name')).trim()
    const addToCollection = form.has('add')
    startSaving(async () => {
      const typed = {
        game: GAMES[game].game,
        name,
        category,
        releaseYear: Number(form.get('year')),
        decklist: String(form.get('decklist')),
      }
      if (!(await save(deck ? changePrecon(deck.id, typed) : createPrecon({ ...typed, addToCollection })))) return
      toast(addToCollection ? `Created ${name} and added it to your collection.` : `Saved ${name}.`)
      setSaved(true)
    })
  }

  return (
    <Dialog title={deck ? `Edit ${deck.name}` : 'Add custom precon'} closed={saved} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3.5">
        <div role="group" aria-label="Game" className="flex gap-2" hidden={deck !== undefined}>
          {Object.keys(GAMES)
            .filter(isGameSlug)
            .map((key) => (
              <button
                key={key}
                type="button"
                className="pill"
                aria-pressed={key === game}
                onClick={() => {
                  setGame(key)
                  setCategory(DEFAULT_CATEGORY[key])
                }}
              >
                {GAMES[key].name}
              </button>
            ))}
        </div>
        <label className="field-label">
          Product / precon name
          <input className="field" name="name" maxLength={500} defaultValue={deck?.name} placeholder="e.g. Foundations Starter Collection" required />
        </label>
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <label className="field-label">
            Category
            <input className="field" maxLength={500} value={category} onChange={(e) => setCategory(e.target.value)} />
          </label>
          <label className="field-label">
            Year
            <input
              className="field"
              name="year"
              type="number"
              min={1990}
              max={2100}
              defaultValue={deck?.releaseYear ?? new Date().getFullYear()}
              required
            />
          </label>
        </div>
        <label className="field-label">
          Decklist (one card per line)
          <textarea
            className="field h-32 py-2"
            name="decklist"
            defaultValue={deck?.cards.map((card) => `${card.inDeck} ${card.name}`).join('\n')}
            placeholder={game === 'mtg' ? '1 Sol Ring\n1 Arcane Signet\n1 Command Tower' : '3 Blue-Eyes White Dragon\n1 Kuriboh'}
            required
          />
        </label>
        {deck ? (
          deck.owned > 0 && <p className="text-sm text-muted">The cards in your collection change with the deck.</p>
        ) : (
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" name="add" defaultChecked className="size-4 accent-primary" />
            Add precon and cards to my collection now
          </label>
        )}
        <button className={actionButton(true)} disabled={saving}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </form>
    </Dialog>
  )
}
