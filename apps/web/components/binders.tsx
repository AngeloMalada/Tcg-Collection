'use client'

import { search } from '@banishd/api/search'
import Link from 'next/link'
import { type FormEvent, useDeferredValue, useState, useTransition } from 'react'
import { createBinder, deleteBinder, moveCopies, updateBinder } from '@/lib/actions'
import { ENTRY_SORTS, type EntrySort, sortEntries } from '@/lib/cards'
import { CONDITIONS, LANGUAGES } from '@/lib/copies'
import { GAMES, type GameSlug } from '@/lib/games'
import { cards as countOf } from '@/lib/lists'
import type { Binder, CollectedCard, CopyGroup } from '@/lib/types'
import { CardRow, rowGrid } from './card-row'
import { CardImage, CardSheet } from './card-sheet'
import { ActionLabel, actionButton, EmptyMessage, FoilBadge, GameBadge, SearchBar } from './controls'
import { Dialog } from './dialog'
import { euros, Price } from './price'
import { BackBar } from './set-cards'
import { besideSearch, SortMenu } from './sort-menu'
import { toast } from './toast'
import { save } from './use-change'
import { useGrowing, useRemembered } from './use-remembered'

const KINDS = { BINDER: 'Binder', BOX: 'Box' } as const

/** Where the user keeps their cards. */
export function Binders({ slug, binders }: { slug: GameSlug; binders: Binder[] }) {
  const [creating, setCreating] = useState(false)
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Binders and boxes</h1>
        <div>
          <button type="button" className={`px-4 ${actionButton(true)}`} onClick={() => setCreating(true)}>
            <ActionLabel icon="add">New</ActionLabel>
          </button>
        </div>
      </div>
      {binders.length === 0 ? (
        <EmptyMessage title="No binders yet">Make one for each binder or box you have, and note which cards are in it.</EmptyMessage>
      ) : (
        <ul className="mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-2">
          {binders.map((binder) => (
            <li key={binder.id}>
              <Link
                href={`/app/${slug}/collection/binders/${binder.id}`}
                className="panel flex items-center gap-3 px-3 py-2.5 transition-colors hover:border-muted"
              >
                <CardImage src={binder.imageUrl} className="w-[42px] rounded-[5px]" fallback={<GameBadge game={GAMES[slug].game} />} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{binder.name}</span>
                  <span className="mt-0.5 block truncate text-xs text-muted">
                    {[KINDS[binder.kind], countOf(binder.copies), binder.others > 0 && `${binder.others} of the other game`].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="font-mono text-sm font-medium">{euros(binder.worth)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {creating && <BinderForm slug={slug} onClose={() => setCreating(false)} />}
    </>
  )
}

function BinderForm({ slug, binder, onClose }: { slug: GameSlug; binder?: Binder; onClose: () => void }) {
  const [busy, startSaving] = useTransition()
  const [saved, setSaved] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const settings = { name: String(data.get('name')), kind: data.get('kind') as Binder['kind'] }
    startSaving(async () => {
      if (await save(binder ? updateBinder(binder.id, settings) : createBinder(settings))) setSaved(true)
    })
  }
  return (
    <Dialog title={binder ? 'Edit binder' : 'New binder or box'} closed={saved} onClose={onClose}>
      <form className="grid gap-4" onSubmit={submit}>
        <label className="field-label">
          Name
          <input name="name" className="field" required maxLength={60} defaultValue={binder?.name} placeholder="Red binder" autoFocus={!binder} />
        </label>
        <label className="field-label">
          What is it?
          <select name="kind" className="field" defaultValue={binder?.kind}>
            {Object.entries(KINDS).map(([key, name]) => (
              <option key={key} value={key}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <button className={actionButton(true)} disabled={busy}>
          {binder ? 'Save' : 'Create'}
        </button>
        {binder &&
          (deleting ? (
            <div className="grid gap-2">
              <p className="text-sm">Delete {binder.name}? The cards in it stay in your collection.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={actionButton()} onClick={() => setDeleting(false)}>
                  Keep it
                </button>
                <button
                  type="button"
                  className={`text-danger ${actionButton()}`}
                  disabled={busy}
                  onClick={() => startSaving(async () => void (await save(deleteBinder(binder.id, slug))))}
                >
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="h-10 text-sm text-danger" onClick={() => setDeleting(true)}>
              Delete…
            </button>
          ))}
      </form>
    </Dialog>
  )
}

type Kept = { card: CollectedCard; inside: CopyGroup[] }
const copiesIn = (kept: Kept) => kept.inside.reduce((sum, g) => sum + g.quantity, 0)

/** What is in a binder. */
export function BinderView({ slug, binder, cards }: { slug: GameSlug; binder: Binder; cards: Kept[] }) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useRemembered<EntrySort>('binder:sort', 'name')
  const [editing, setEditing] = useState(false)
  const [openId, setOpenId] = useState<string>()
  const [busy, startSaving] = useTransition()
  const wanted = useDeferredValue(query)
  const found = search(cards, wanted, ({ card }) => [card.name, card.setName, card.setCode])
  const sorted = sortEntries(found, sort, (kept) => ({ ...kept.card, card: kept.card, quantity: copiesIn(kept) }))
  const [visible, end] = useGrowing(sorted, `binder:${binder.id}`, `${wanted}|${sort}`)
  const open = cards.find(({ card }) => card.id === openId)?.card
  const takeOut = ({ card, inside }: Kept) =>
    startSaving(async () => {
      for (const { quantity, ...kind } of inside) {
        if (!(await save(moveCopies(card.id, kind, { ...kind, binderId: null }, quantity, false)))) return
      }
      toast(`Took ${card.name} out of ${binder.name}.`)
    })
  return (
    <div className="enter">
      <BackBar
        href={`/app/${slug}/collection/binders`}
        title={binder.name}
        subtitle={
          <p className="mono">
            {KINDS[binder.kind]} · {countOf(binder.copies)} · {euros(binder.worth)}
          </p>
        }
      />
      <div className="mt-2 mb-2.5 grid grid-cols-2 gap-2">
        <Link href={`/app/${slug}/collection?binder=${binder.id}`} className={actionButton(true)}>
          <ActionLabel icon="add">Put cards in</ActionLabel>
        </Link>
        <button type="button" className={actionButton()} onClick={() => setEditing(true)}>
          <ActionLabel icon="settings">Edit</ActionLabel>
        </button>
      </div>
      {cards.length === 0 ? (
        <EmptyMessage title="Nothing in it yet">
          Choose cards from your collection to put in here. {binder.others > 0 && `It has ${countOf(binder.others)} of the other game.`}
        </EmptyMessage>
      ) : (
        <>
          <div className="flex gap-2">
            <SearchBar value={query} onChange={setQuery} placeholder={`Search ${binder.name}...`} />
            <SortMenu sorts={ENTRY_SORTS} value={sort} onChange={setSort} className={besideSearch} />
          </div>
          {found.length === 0 && <EmptyMessage title="No matching cards">Nothing in here matches “{wanted.trim()}”.</EmptyMessage>}
          <ul className={rowGrid}>
            {visible.map((kept) => (
              <CardRow
                key={kept.card.id}
                game={kept.card.game}
                name={`${copiesIn(kept)}× ${kept.card.name}`}
                imageUrl={kept.card.imageUrl}
                onOpen={() => setOpenId(kept.card.id)}
                details={
                  <>
                    <p className="mono truncate">
                      {kept.card.setCode} · #{kept.card.collectorNumber}
                    </p>
                    <p className="flex items-baseline gap-2 text-xs text-muted">
                      <Price price={kept.card.price} />
                      <span className="truncate">{[...new Set(kept.inside.map((g) => `${CONDITIONS[g.condition]}, ${LANGUAGES[g.language]}`))].join(' · ')}</span>
                      {kept.inside.some((g) => g.foil) && <FoilBadge game={kept.card.game} />}
                    </p>
                  </>
                }
              >
                <button type="button" className="pill" disabled={busy} onClick={() => takeOut(kept)}>
                  Take out
                </button>
              </CardRow>
            ))}
          </ul>
          <div ref={end} />
        </>
      )}
      {open && <CardSheet card={open} onClose={() => setOpenId(undefined)} />}
      {editing && <BinderForm slug={slug} binder={binder} onClose={() => setEditing(false)} />}
    </div>
  )
}
