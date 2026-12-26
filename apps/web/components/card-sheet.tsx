'use client'

import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { changeList, findOnLists, readCardText } from '@/lib/actions'
import { type CopyKind, rarityColor, type ShownCard } from '@/lib/cards'
import { slugOf } from '@/lib/games'
import { LIST_TYPES } from '@/lib/lists'
import { CardPrice } from './card-price'
import { CardPurchases } from './card-purchases'
import { CardmarketLink } from './cardmarket-link'
import { FavoriteButton, GameBadge, ListBadge, Spinner, Stepper } from './controls'
import { Dialog } from './dialog'
import { fadeIn } from './motion'
import { Reload, useChange, useQuantity } from './use-change'

/** Card art, or [fallback] when there is none. */
export function CardImage(props: { src: string | null | undefined; className: string; fallback: React.ReactNode }) {
  return (
    <span className={`flex aspect-[0.72] shrink-0 items-center justify-center overflow-hidden bg-raised ${props.className}`}>
      {props.src ? (
        // Card art comes from our API or Scryfall, already sized for this.
        <img src={props.src} alt="" loading="lazy" decoding="async" onLoad={fadeIn} className="size-full object-cover" />
      ) : (
        props.fallback
      )}
    </span>
  )
}

export function Rarity({ card }: { card: Pick<ShownCard, 'game' | 'rarity'> }) {
  return (
    <span className="truncate text-xs font-medium" style={{ color: rarityColor(card.game, card.rarity) }}>
      {card.rarity}
    </span>
  )
}

/** Everything about one card, with its owned copies and its place on the lists for whoever is signed in. */
export function CardSheet(props: {
  card: ShownCard
  signedIn?: boolean
  /** Appears at once, in place of another sheet. */
  still?: boolean
  onClose: () => void
}) {
  const { card, signedIn = true } = props
  return (
    <Dialog
      title={card.name}
      heading={
        <span className="flex items-center gap-2">
          <GameBadge game={card.game} />
          <span className="mono">#{card.collectorNumber}</span>
          {signedIn && <FavoriteButton type="card" id={card.id} name={card.name} favorite={card.favorite} />}
        </span>
      }
      still={props.still}
      onClose={props.onClose}
    >
      <div className="flex gap-4">
        <CardImage src={card.imageUrl} className="w-28 self-start rounded-md sm:w-44" fallback={<GameBadge game={card.game} />} />
        <div className="grid min-w-0 flex-1 content-start gap-1.5">
          <h2 className="text-lg leading-snug font-semibold">{card.name}</h2>
          <p className="text-sm text-dim">{card.cardType}</p>
          {card.manaOrStats && <p className="font-mono text-xs">{card.manaOrStats}</p>}
          <p className="flex flex-wrap gap-x-1.5 text-xs text-muted">
            <Rarity card={card} />
            <span>· {card.setName}</span>
          </p>
          <CardmarketLink cardId={card.id} className="mt-1 justify-self-start py-1 text-sm" />
        </div>
      </div>
      <CardText key={card.id} card={card} />
      {signedIn && (
        <>
          {!card.id.startsWith('custom:') && <CardPrice cardId={card.id} />}
          {card.game === 'MTG' && !card.id.startsWith('custom:') ? (
            <div className="mt-4 grid gap-2">
              <OwnedCopies card={card} kind="regular" label="Regular copies" />
              <OwnedCopies card={card} kind="foil" label="Foil copies" />
            </div>
          ) : (
            <div className="mt-4 grid">
              <OwnedCopies card={card} label="Owned copies" />
            </div>
          )}
          {!card.id.startsWith('custom:') && <CardPurchases cardId={card.id} quantity={card.quantity} />}
          <CardLists card={card} />
        </>
      )}
    </Dialog>
  )
}

function OwnedCopies({ card, kind, label }: { card: ShownCard; kind?: CopyKind; label: string }) {
  const [quantity, step] = useQuantity(card, kind)
  return (
    <div
      className={`flex items-center justify-between rounded-lg border bg-raised px-3.5 py-2.5 transition-colors ${quantity > 0 ? 'border-emerald/55' : 'border-border'}`}
    >
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className={`text-xs ${quantity > 0 ? 'text-emerald' : 'text-muted'}`}>{quantity > 0 ? 'In collection' : 'Not in collection'}</p>
      </div>
      <Stepper value={quantity} of={`${label} of ${card.name}`} onStep={step} />
    </div>
  )
}

/** What is written on the card, looked up if the screen did without. */
function CardText({ card }: { card: ShownCard }) {
  const [found, setFound] = useState<string | null>()
  const missing = card.description === undefined
  useEffect(() => {
    if (missing) readCardText(card.id).then(setFound, () => setFound(null))
  }, [card.id, missing])
  const text = card.description ?? found
  const box = 'mt-4 border-t border-border pt-3 text-sm'
  if (missing && found === undefined) return <p className={`${box} text-muted`}><Spinner label="Loading the text..." /></p>
  if (text === null) return <p className={`${box} text-muted`}>The card text could not be loaded.</p>
  return text ? <p className={`${box} whitespace-pre-line text-dim`}>{text}</p> : null
}

type OnList = Awaited<ReturnType<typeof findOnLists>>[number]

/** The user's lists, each with how many of this card are on it. */
function CardLists({ card }: { card: ShownCard }) {
  const { id, game } = card
  const [lists, setLists] = useState<OnList[] | null>()
  const load = useCallback(() => findOnLists(game, id).then(setLists), [game, id])
  useEffect(() => {
    load().catch(() => setLists(null))
  }, [load])
  if (!lists) {
    return <p className="mt-4 text-sm text-muted">{lists === null ? 'Your lists could not be loaded.' : <Spinner label="Loading your lists..." />}</p>
  }
  return (
    <section className="enter mt-4">
      <h3 className="text-sm font-medium">Your lists</h3>
      {lists.length === 0 ? (
        <p className="mt-1 text-sm text-muted">
          None yet. Make one on the{' '}
          <Link href={`/app/${slugOf(game)}/lists`} className="underline underline-offset-4">
            Lists tab
          </Link>{' '}
          to keep track of cards you want or trade.
        </p>
      ) : (
        <Reload value={load}>
          <ul className="mt-1 divide-y divide-border">
            {lists.map((list) => (
              <ListCounter key={list.id} card={card} list={list} />
            ))}
          </ul>
        </Reload>
      )}
    </section>
  )
}

function ListCounter({ card, list }: { card: ShownCard; list: OnList }) {
  const [quantity, change] = useChange(list.quantity)
  const step = (delta: 1 | -1) =>
    change(quantity + delta, () => changeList(list.id, { foil: false, cardId: card.id, cardName: card.name, delta }))
  return (
    <li className="flex items-center justify-between gap-3 py-2">
      <span className="min-w-0">
        <span className="block truncate text-sm">{list.name}</span>
        <ListBadge type={list.type} />
      </span>
      <Stepper
        value={quantity}
        of={`${card.name} on ${list.name}`}
        color={quantity > 0 ? LIST_TYPES[list.type].accent : 'var(--muted)'}
        onStep={step}
        primary={false}
      />
    </li>
  )
}
