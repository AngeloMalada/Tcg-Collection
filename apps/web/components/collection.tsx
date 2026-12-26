'use client'

import { useRouter } from 'next/navigation'
import { useDeferredValue, useMemo, useState } from 'react'
import { cheapest, condense, ENTRY_SORTS, type EntrySort, type ShownCard, sortEntries } from '@/lib/cards'
import { type CompactCollection, expand } from '@/lib/compact'
import { unusualAsText } from '@/lib/copies'
import type { GameSlug } from '@/lib/games'
import { search } from '@banishd/api/search'
import type { Binder, CardPrice, Collection as CollectionData, CopyGroup } from '@/lib/types'
import { BulkBar, UndoLast, useBulkEdit } from './bulk-edit'
import { CardRow, rowGrid } from './card-row'
import { CardSheet, Rarity } from './card-sheet'
import { EmptyMessage, FavoriteButton, FoilBadge, SearchBar, Stepper } from './controls'
import { Rolling, useGlide } from './motion'
import { Price } from './price'
import { besideSearch, SortMenu } from './sort-menu'
import { Copies, useCopies, useQuantity } from './use-change'
import { useGrowing, useRemembered } from './use-remembered'

const SORTS = { recent: { label: 'Recently added', short: 'Recent' }, ...ENTRY_SORTS }

/** The totals, which are over both games, now that the user has these [cards] of this one. */
function recount({ stats, cards: loaded }: CollectionData, cards: CollectionData['cards']): CollectionData['stats'] {
  const copies = (of: typeof cards) => of.reduce((sum, c) => sum + c.quantity, 0)
  const names = (of: typeof cards) => new Set(of.map((c) => `${c.setId}|${c.name}`)).size
  return {
    ...stats,
    copies: stats.copies + copies(cards) - copies(loaded),
    unique: stats.unique + cards.length - loaded.length,
    uniqueNames: stats.uniqueNames + names(cards) - names(loaded),
  }
}

export function Collection(props: {
  slug: GameSlug
  compacted: CompactCollection
  unique: boolean
  /** Of the cards that have copies out of the ordinary, by card id. */
  copies: Record<string, CopyGroup[]>
  binders: Pick<Binder, 'id' | 'name'>[]
  /** The binder to choose cards for. */
  into?: Pick<Binder, 'id' | 'name'>
}) {
  const { slug, compacted, unique, copies, binders, into } = props
  const collection = useMemo(() => expand(compacted), [compacted])
  const { pending } = collection
  const [counted, count] = useCopies(collection.cards)
  const cards = counted.filter((c) => c.quantity > 0)
  const stats = recount(collection, cards)
  const [query, setQuery] = useRemembered(`collection:${slug}:query`, '')
  const [sort, setSort] = useRemembered<EntrySort | 'recent'>('collection:sort', 'recent')
  const [openId, setOpenId] = useState<string>()
  const glide = useGlide()
  const wanted = useDeferredValue(query)
  const condensed = (cards: CollectionData['cards']): ShownCard[] => (unique ? condense(cards) : cards)
  const found = condensed(search(cards, wanted, (c) => [c.name, c.setName, c.setCode]))
  const prices = new Map(collection.cards.map((c) => [c.id, c.price]))
  const priceOf = (card: ShownCard) => cheapest((card.versions ?? [card]).map((v) => prices.get(v.id) ?? null))
  // As found: the latest first, or while searching the best matches.
  const sorted =
    sort === 'recent' ? found : sortEntries(found, sort, (card) => ({ ...card, card, price: priceOf(card) }))
  const [visible, end] = useGrowing(sorted, `collection:${slug}`, `${wanted}|${sort}`)
  const open = condensed(cards).find((c) => c.id === openId)

  /** Ids of entries being changed together; undefined while nobody is choosing any. */
  const [chosen, setChosen] = useState<Set<string> | undefined>(into && new Set())
  const router = useRouter()
  const edit = useBulkEdit(() => {
    if (into) router.push(`/app/${slug}/collection/binders/${into.id}`)
    else setChosen(undefined)
  })
  const chosenCards = chosen ? found.filter((c) => chosen.has(c.id)) : []
  const toggle = (id: string) => setChosen((all) => (all?.has(id) ? new Set([...all].filter((other) => other !== id)) : new Set(all).add(id)))
  const special = (card: ShownCard) => unusualAsText((card.versions ?? [card]).flatMap((v) => copies[v.id] ?? []))
  return (
    <Copies value={count}>
      {chosen && (
        <BulkBar
          ids={chosenCards.flatMap((c) => (c.versions ?? [c]).filter((v) => v.quantity > 0).map((v) => v.id))}
          shown={chosenCards.length}
          all={found.length}
          binders={binders}
          into={into}
          edit={edit}
          onAll={() => setChosen(new Set(chosenCards.length === found.length ? [] : found.map((c) => c.id)))}
          onClose={() => {
            setChosen(undefined)
            if (into) router.replace(`/app/${slug}/collection`)
          }}
        />
      )}
      <dl className="panel mb-2.5 grid grid-cols-3 divide-x divide-border py-3 text-center font-mono">
        {([
          ['Total cards', stats.copies],
          ['Unique', unique ? stats.uniqueNames : stats.unique],
          ['Precons', stats.precons],
        ] as const).map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted uppercase">{label}</dt>
            <dd className="mt-0.5 text-xl font-semibold text-accent"><Rolling value={value} /></dd>
          </div>
        ))}
      </dl>
      <div className="flex gap-2">
        <SearchBar value={query} onChange={setQuery} placeholder="Search collected cards or sets..." />
        <SortMenu sorts={SORTS} value={sort} onChange={setSort} className={besideSearch} />
        {cards.length > 0 && !chosen && (
          <button type="button" className={besideSearch} onClick={() => setChosen(new Set())}>
            Select
          </button>
        )}
      </div>
      <div className="mt-2.5">
        <UndoLast edit={edit} />
      </div>
      {pending > 0 && (
        <p className="mt-3 text-sm text-muted">
          Details of {pending} more cards from your phone are still being downloaded. Reload in a minute to see them.
        </p>
      )}
      {found.length === 0 ? (
        cards.length === 0 ? (
          <EmptyMessage title="No cards collected yet">
            Open any set and press + on the cards you have, or add a precon from the Precons category.
          </EmptyMessage>
        ) : (
          <EmptyMessage title="No matching cards">Nothing in your collection matches “{wanted.trim()}”.</EmptyMessage>
        )
      ) : (
        <ul ref={glide} className={rowGrid}>
          {visible.map((card) => (
            <OwnedRow
              key={card.id}
              card={card}
              price={priceOf(card)}
              special={special(card)}
              chosen={chosen?.has(card.id)}
              onOpen={() => (chosen ? toggle(card.id) : setOpenId(card.id))}
            />
          ))}
        </ul>
      )}
      <div ref={end} />
      {open && <CardSheet card={open} onClose={() => setOpenId(undefined)} />}
    </Copies>
  )
}

function OwnedRow(props: {
  card: ShownCard
  price: CardPrice | null
  /** Its copies that are not near mint and English. */
  special: string
  /** Undefined unless cards are being chosen. */
  chosen?: boolean
  onOpen: () => void
}) {
  const { card, price, special, chosen, onOpen } = props
  const [quantity, step] = useQuantity(card)
  return (
    <CardRow
      game={card.game}
      name={card.name}
      imageUrl={card.imageUrl}
      onOpen={onOpen}
      accent={chosen ? 'var(--accent)' : card.favorite && chosen === undefined ? 'var(--gold)' : undefined}
      details={
        <>
          <p className="mono truncate">
            {card.setCode} · #{card.collectorNumber}
            {card.versions && ` · ${card.versions.length} versions`}
            {special && <span className="text-gold"> · {special}</span>}
          </p>
          <p className="flex items-baseline gap-2">
            <Price price={price} />
            <Rarity card={card} />
            {card.foilQuantity > 0 && (
              <span className="flex shrink-0 items-center gap-1 text-xs">
                {card.foilQuantity} <FoilBadge game={card.game} />
              </span>
            )}
          </p>
        </>
      }
    >
      {chosen === undefined ? (
        <>
          <FavoriteButton type="card" id={card.id} name={card.name} favorite={card.favorite} />
          <Stepper value={quantity} of={`Copies of ${card.name}`} onStep={step} color="var(--emerald)" />
        </>
      ) : (
        <>
          <span className="font-mono text-sm text-emerald">{quantity}</span>
          <input type="checkbox" checked={chosen} onChange={onOpen} aria-label={`Choose ${card.name}`} className="size-5 accent-(--accent)" />
        </>
      )}
    </CardRow>
  )
}
