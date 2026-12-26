'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useDeferredValue, useEffect, useState } from 'react'
import { cheapest, condense, type ShownCard, type Sort, SORTS, sortCards } from '@/lib/cards'
import { filter } from '@banishd/api/search'
import type { CardPrice, OwnedCard, OwnedSet } from '@/lib/types'
import { CardImage, CardSheet, Rarity } from './card-sheet'
import { ProgressBar } from './catalog'
import { FavoriteButton, GameBadge, SearchBar, Stepper } from './controls'
import { Icon } from './icons'
import { Rolling, useGlide } from './motion'
import { euros, Price } from './price'
import { SortMenu } from './sort-menu'
import { Copies, useCopies, useQuantity } from './use-change'
import { useGrowing, useRemembered } from './use-remembered'
import { WantMissing } from './want-missing'

const FILTERS = {
  all: { label: 'All', matches: () => true },
  collected: { label: 'Collected', matches: (c: OwnedCard) => c.quantity > 0 },
  missing: { label: 'Missing', matches: (c: OwnedCard) => c.quantity === 0 },
}

/** The title bar of a screen opened from another one. */
export function BackBar(props: { href?: string; title: string; subtitle?: React.ReactNode }) {
  const router = useRouter()
  return (
    <div className="flex items-center gap-1 py-1.5">
      {props.href && (
        <Link
          href={props.href}
          aria-label="Back"
          className="press -ml-2.5 flex size-11 shrink-0 items-center justify-center"
          onClick={(e) => {
            // Going back, unlike following the link, returns to the same place on the page.
            if (window.history.length <= 1 || e.metaKey || e.ctrlKey) return
            e.preventDefault()
            router.back()
          }}
        >
          <Icon name="back" className="size-6" />
        </Link>
      )}
      <div className="min-w-0">
        <h1 className="truncate text-lg font-semibold">{props.title}</h1>
        {props.subtitle}
      </div>
    </div>
  )
}

export function SetCards(props: {
  set: OwnedSet | Omit<OwnedSet, 'collected' | 'favorite'>
  cards: OwnedCard[]
  /** By card id. */
  prices: Promise<Record<string, CardPrice>>
  unique: boolean
  back: string
}) {
  const { set } = props
  const [cards, count] = useCopies(props.cards)
  const [query, setQuery] = useState('')
  const [ownership, setOwnership] = useState<keyof typeof FILTERS>('all')
  const [sort, setSort] = useRemembered<Sort>('sort', 'number')
  const glide = useGlide()
  const [openId, setOpenId] = useState<string>()

  const [prices, setPrices] = useState<Record<string, CardPrice>>()
  useEffect(() => {
    let current = true
    props.prices.then((found) => current && setPrices(found))
    return () => {
      current = false
    }
  }, [props.prices])
  const priceOf = (card: ShownCard) => prices && cheapest((card.versions ?? [card]).map((v) => prices[v.id] ?? null))

  const condensed = (cards: OwnedCard[]) =>
    (props.unique ? condense(cards) : cards).map((card: ShownCard): ShownCard => ({ ...card, price: priceOf(card) }))
  const all = condensed(cards)
  const collected = all.filter((c) => c.quantity > 0).length
  const wanted = useDeferredValue(query)
  const found = filter(cards, wanted, (c) => [c.name, c.collectorNumber, c.cardType])
  const shown = sortCards(condensed(found).filter(FILTERS[ownership].matches), sort)
  const [visible, end] = useGrowing(shown, `set:${set.id}`, `${wanted}|${ownership}|${sort}`)
  const open = all.find((c) => c.id === openId)

  return (
    <Copies value={count}>
      <header className="sticky top-0 z-10 bg-bg">
        <div className="page">
          <BackBar
            href={props.back}
            title={set.name}
            subtitle={
              <p className={`mono ${collected > 0 ? 'text-emerald' : ''}`}>
                {set.code} · {collected}/{all.length} collected
              </p>
            }
          />
        </div>
        <ProgressBar value={all.length > 0 ? collected / all.length : 0} className="h-0.5" />
      </header>
      <main className="enter page pt-3 pb-28">
        {all.length > 0 && <Completion set={set} cards={all} hasPrices={prices !== undefined} unique={props.unique} />}
        <SearchBar value={query} onChange={setQuery} placeholder="Search cards in set..." />
        <div className="mt-2 flex items-center justify-between gap-2">
          <div role="group" aria-label="Filter cards" className="flex gap-1.5">
            {Object.entries(FILTERS).map(([key, { label }]) => (
              <button
                key={key}
                type="button"
                className="pill"
                aria-pressed={key === ownership}
                onClick={() => setOwnership(key as keyof typeof FILTERS)}
              >
                {label}
              </button>
            ))}
          </div>
          <SortMenu sorts={SORTS} value={sort} onChange={setSort} />
        </div>
        {shown.length === 0 ? (
          <p className="py-20 text-center text-sm text-muted">
            {all.length === 0 ? 'No cards are listed for this set yet.' : 'No cards match this filter.'}
          </p>
        ) : (
          <ul ref={glide} className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(100px,1fr))] gap-2 sm:grid-cols-[repeat(auto-fill,minmax(140px,1fr))] sm:gap-2.5">
            {visible.map((card) => (
              <CardTile key={card.id} card={card} onOpen={() => setOpenId(card.id)} />
            ))}
          </ul>
        )}
        <div ref={end} />
      </main>
      {open && <CardSheet card={open} onClose={() => setOpenId(undefined)} />}
    </Copies>
  )
}

/** How much of the set the user has, what the rest would cost, and a way to go looking for it. */
function Completion(props: { set: Pick<OwnedSet, 'id' | 'name' | 'game'>; cards: ShownCard[]; hasPrices: boolean; unique: boolean }) {
  const { cards } = props
  const missing = cards.filter((c) => c.quantity === 0)
  const share = (cards.length - missing.length) / cards.length
  const unpriced = missing.filter((c) => !c.price).length
  return (
    <section className="panel mb-2.5 gap-4 px-3.5 py-3 sm:flex sm:items-center sm:justify-between" aria-label="Set completion">
      <div>
        <p className="text-sm font-semibold">{missing.length === 0 ? 'Set complete' : `${Math.floor(share * 100)}% complete`}</p>
        <p className="mt-0.5 text-sm text-muted">
          {missing.length === 0
            ? `You have all ${cards.length} cards.`
            : `${missing.length} missing${props.hasPrices && unpriced < missing.length ? `, about ${euros(missing.reduce((sum, c) => sum + (c.price?.amount ?? 0), 0))}${unpriced > 0 ? ` without ${unpriced} of unknown price` : ''}` : ''}`}
        </p>
      </div>
      {missing.length > 0 && (
        <div className="mt-2.5 sm:mt-0">
          <WantMissing set={props.set} unique={props.unique} />
        </div>
      )}
    </section>
  )
}

/** Tapping the card opens its details; plus adds a copy. */
function CardTile({ card, onOpen }: { card: ShownCard; onOpen: () => void }) {
  const [quantity, step] = useQuantity(card)
  const collected = quantity > 0
  return (
    <li
      className={`panel flex flex-col p-[7px] transition-colors ${card.favorite ? 'border-gold/70' : collected ? 'border-emerald/70' : ''}`}
    >
      <button type="button" className="press relative block" aria-label={`Details of ${card.name}`} onClick={onOpen}>
        <CardImage
          src={card.imageUrl}
          game={card.game}
          className={`w-full rounded-md transition-opacity ${collected ? '' : 'opacity-[0.78]'}`}
          fallback={
            <span className="grid justify-items-center gap-1.5 p-2.5 text-center text-xs">
              <GameBadge game={card.game} />
              {card.name}
            </span>
          }
        />
        {collected && (
          <span className="badge absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-[5px] bg-[#22c55e] px-1.5 py-0.5 font-mono text-xs font-bold text-[#042617]">
            <Icon name="check" className="size-3" />×
            <Rolling value={quantity} />
          </span>
        )}
      </button>
      {/* The same as the art, which is enough for those who go through it with the keyboard. */}
      <button type="button" tabIndex={-1} aria-hidden className="mt-2 block w-full text-left" onClick={onOpen}>
        <span className="line-clamp-2 min-h-[2lh] text-[13px] leading-[1.3] font-medium wrap-anywhere sm:line-clamp-1 sm:min-h-0 sm:text-sm" title={card.name}>
          {card.name}
        </span>
      </button>
      <div className="flex items-center gap-1">
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted max-sm:text-[11px]">
          {card.collectorNumber}
          {card.versions && ` +${card.versions.length - 1}`}
        </span>
        <FavoriteButton type="card" id={card.id} name={card.name} favorite={card.favorite} />
      </div>
      <p className="mt-0.5 flex">
        <Rarity card={card} />
      </p>
      <p className="mt-0.5 h-5 truncate text-xs leading-5 text-muted">
        {card.price ? <Price price={card.price} className="text-sm! font-semibold!" /> : card.price === null && 'No price'}
      </p>
      {/* Three cards next to each other leave little room on a phone. */}
      <div className="mt-1.5 *:justify-between *:gap-0!">
        <Stepper
          value={quantity}
          of={`Copies of ${card.name}`}
          onStep={step}
          color={collected ? 'var(--emerald)' : 'var(--muted)'}
        />
      </div>
    </li>
  )
}
