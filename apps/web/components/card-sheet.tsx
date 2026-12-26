'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { changeList, findOnLists, readCardText } from '@/lib/actions'
import { rarityColor, type ShownCard } from '@/lib/cards'
import { type Game, slugOf } from '@/lib/games'
import { LIST_TYPES } from '@/lib/lists'
import { draftCard, leaveTrade } from '@/lib/trade-draft'
import { CardCopies } from './card-copies'
import { CardPrice } from './card-price'
import { CardPurchases } from './card-purchases'
import { CardTargets } from './card-targets'
import { CardmarketLink } from './cardmarket-link'
import { ActionLabel, actionButton, FavoriteButton, GameBadge, ListBadge, Spinner, Stepper } from './controls'
import { Dialog } from './dialog'
import { fadeIn } from './motion'
import { Reload, useChange } from './use-change'

/** Card art in the shape of the cards of its game, so that nothing is cut off. Without any it is the [fallback], or the game's name. */
export function CardImage(props: { src: string | null | undefined; game: Game; className: string; fallback?: React.ReactNode }) {
  return (
    <span className={`flex ${props.game === 'MTG' ? 'aspect-[63/88]' : 'aspect-[59/86]'} shrink-0 items-center justify-center overflow-hidden bg-raised ${props.className}`}>
      {props.src ? (
        // Card art comes from our API or Scryfall, already sized for this.
        <img src={props.src} alt="" loading="lazy" decoding="async" onLoad={fadeIn} className="size-full object-cover" />
      ) : (
        (props.fallback ?? <GameBadge game={props.game} />)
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
      <CardDetails card={card} signedIn={signedIn} />
    </Dialog>
  )
}

/** What the sheet shows, also for a page of its own. */
export function CardDetails({ card, signedIn = true }: { card: ShownCard; signedIn?: boolean }) {
  return (
    <>
      <div className="flex gap-4">
        <CardImage src={card.imageUrl} className="w-28 self-start rounded-md sm:w-44" game={card.game} />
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
          <CardCopies key={`copies:${card.id}`} card={card} />
          {card.quantity > 0 && <SellOrTrade card={card} />}
          {!card.id.startsWith('custom:') && <CardPurchases cardId={card.id} quantity={card.quantity} />}
          {!card.id.startsWith('custom:') && <CardTargets card={card} />}
          <CardLists card={card} />
        </>
      )}
    </>
  )
}

/** Opens the form for a trade or sale with this card in it. */
function SellOrTrade({ card }: { card: ShownCard }) {
  const router = useRouter()
  const owned = card.versions?.find((v) => v.id === card.id && v.quantity > 0) ?? card.versions?.find((v) => v.quantity > 0) ?? card
  return (
    <button
      type="button"
      className={`mt-2 ${actionButton()}`}
      onClick={() => {
        leaveTrade({ given: [draftCard(owned, owned.setCode, { price: card.versions ? null : (card.price?.amount ?? null) })], received: [] })
        router.push(`/app/${slugOf(card.game)}/collection/trades/new`)
      }}
    >
      <ActionLabel icon="sell">Sell or trade</ActionLabel>
    </button>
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
