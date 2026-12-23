'use client'

import { useState } from 'react'
import { changeList } from '@/lib/actions'
import type { ListType, ShownCard } from '@/lib/types'
import { Chips, FavoriteButton, QuantityStepper, SearchableList } from './controls'
import { Dialog } from './dialog'
import { toast } from './toast'

const FILTERS = [
  ['all', 'All'],
  ['owned', 'Collected'],
  ['missing', 'Missing'],
  ['favorites', 'Favorites'],
] as const
type Filter = (typeof FILTERS)[number][0]

const matches = (card: ShownCard, filter: Filter) =>
  filter === 'all' ||
  (filter === 'owned' && card.quantity > 0) ||
  (filter === 'missing' && card.quantity === 0) ||
  (filter === 'favorites' && card.favorite === true)

const byNumber = new Intl.Collator('en', { numeric: true })

/** A grid of cards. [owned] marks a list that only has collected cards, kept in the given order. */
export function CardBrowser(props: { cards: ShownCard[]; owned?: boolean; empty: string }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [openId, setOpenId] = useState<string>()
  const open = props.cards.find((c) => c.id === openId)
  const cards = props.owned
    ? props.cards
    : props.cards.toSorted((a, b) => byNumber.compare(a.collectorNumber, b.collectorNumber))
  const options = FILTERS.filter(
    ([key]) =>
      (key !== 'favorites' || props.cards.some((c) => c.favorite !== undefined)) &&
      (!props.owned || key === 'all' || key === 'favorites'),
  )
  return (
    <>
      <SearchableList
        items={cards.filter((c) => matches(c, filter))}
        textOf={(c) => `${c.name} ${c.collectorNumber} ${c.rarity} ${c.cardType} ${c.setName ?? ''}`}
        placeholder="Search cards by name, number, type or rarity"
        empty={filter === 'all' ? props.empty : 'No cards match this filter.'}
        filters={<Chips label="Filter cards" options={options} value={filter} onChange={setFilter} />}
      >
        {(shown) => (
          <ul className="card-grid">
            {shown.map((card) => (
              <li key={card.id} className="flex flex-col">
                <button
                  type="button"
                  className="block text-left"
                  onClick={() => setOpenId(card.id)}
                  aria-label={`Details of ${card.name}`}
                >
                  <CardImage card={card} dimmed={card.quantity === 0} />
                  <span className="mt-2 block truncate text-sm font-medium">{card.name}</span>
                  <span className="label block truncate">
                    {card.inDeck ? `${card.inDeck}× · ` : ''}
                    {card.setName ?? card.collectorNumber} · {card.rarity}
                  </span>
                </button>
                <div className="mt-1.5 flex items-center justify-between">
                  <QuantityStepper card={card} />
                  {card.favorite !== undefined && (
                    <FavoriteButton type="card" id={card.id} name={card.name} favorite={card.favorite} />
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </SearchableList>
      {open && <CardDialog card={open} onClose={() => setOpenId(undefined)} />}
    </>
  )
}

export function CardImage({ card, dimmed }: { card: Pick<ShownCard, 'name' | 'imageUrl'>; dimmed?: boolean }) {
  const shape = `aspect-[63/88] w-full rounded-lg bg-raised ${dimmed ? 'opacity-50 grayscale' : ''}`
  return card.imageUrl ? (
    // Card art comes straight from the card databases, already sized for this.
    <img src={card.imageUrl} alt="" loading="lazy" decoding="async" className={`${shape} object-contain`} />
  ) : (
    <span className={`${shape} flex items-center justify-center p-3 text-center text-sm text-dim`}>{card.name}</span>
  )
}

function CardDialog({ card, onClose }: { card: ShownCard; onClose: () => void }) {
  const [foil, setFoil] = useState(false)
  async function addTo(listType: ListType) {
    const entry = { listType, foil, cardId: card.id, cardName: card.name, game: card.game, delta: 1 }
    const result = await changeList(entry).catch(() => ({ error: 'Could not save. Check your connection and try again.' }))
    toast(result?.error ?? `Added to your ${listType === 'WANT' ? 'want' : 'trade'} list.`)
  }
  return (
    <Dialog title={card.name} onClose={onClose}>
      <div className="grid gap-5 sm:grid-cols-[minmax(0,240px)_1fr]">
        <div className="mx-auto w-48 sm:w-full">
          <CardImage card={card} />
        </div>
        <div className="grid content-start gap-3">
          <p className="label">
            {[card.collectorNumber, card.rarity, card.setName].filter(Boolean).join(' · ')}
          </p>
          <p className="text-sm">
            {card.cardType}
            {card.manaOrStats && <span className="block text-dim">{card.manaOrStats}</span>}
          </p>
          <p className="text-sm whitespace-pre-line text-dim">{card.description}</p>
          <div className="flex items-center gap-2">
            <QuantityStepper card={card} />
            {card.favorite !== undefined && (
              <FavoriteButton type="card" id={card.id} name={card.name} favorite={card.favorite} />
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className="button" onClick={() => addTo('WANT')}>
              Add to want list
            </button>
            <button type="button" className="button" onClick={() => addTo('TRADE')}>
              Add to trade list
            </button>
            <label className="flex h-10 items-center gap-2 text-sm">
              <input type="checkbox" checked={foil} onChange={(e) => setFoil(e.target.checked)} className="size-4" />
              Foil
            </label>
          </div>
        </div>
      </div>
    </Dialog>
  )
}
