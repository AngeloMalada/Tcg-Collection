'use client'

import { changeList } from '@/lib/actions'
import { rarityColor, type ShownCard } from '@/lib/cards'
import type { ListType } from '@/lib/types'
import { FavoriteButton, GameBadge, LIST_TYPES, LISTS, Stepper } from './controls'
import { Dialog } from './dialog'
import { useChange, useQuantity } from './use-change'

/** Card art, or [fallback] when there is none. */
export function CardImage(props: { src: string | null | undefined; className: string; fallback: React.ReactNode }) {
  return (
    <span className={`flex aspect-[0.72] shrink-0 items-center justify-center overflow-hidden bg-raised ${props.className}`}>
      {props.src ? (
        // Card art comes straight from the card databases, already sized for this.
        <img src={props.src} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
      ) : (
        props.fallback
      )}
    </span>
  )
}

export function Rarity({ card }: { card: ShownCard }) {
  return (
    <span className="truncate text-xs font-medium" style={{ color: rarityColor(card.game, card.rarity) }}>
      {card.rarity}
    </span>
  )
}

/** Everything about one card, with its owned copies and its place on the lists. */
export function CardSheet({ card, onClose }: { card: ShownCard; onClose: () => void }) {
  const [quantity, step] = useQuantity(card)
  return (
    <Dialog
      title={card.name}
      heading={
        <span className="flex items-center gap-2">
          <GameBadge game={card.game} />
          <span className="mono">#{card.collectorNumber}</span>
          <FavoriteButton type="card" id={card.id} name={card.name} favorite={card.favorite} />
        </span>
      }
      onClose={onClose}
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
        </div>
      </div>
      {card.description && (
        <p className="mt-4 border-t border-border pt-3 text-sm whitespace-pre-line text-dim">{card.description}</p>
      )}
      <div
        className={`mt-4 flex items-center justify-between rounded-lg border bg-raised px-3.5 py-2.5 ${quantity > 0 ? 'border-emerald/55' : 'border-border'}`}
      >
        <div>
          <p className="text-sm font-medium">Owned copies</p>
          <p className={`text-xs ${quantity > 0 ? 'text-emerald' : 'text-muted'}`}>
            {quantity > 0 ? 'In collection' : 'Not in collection'}
          </p>
        </div>
        <Stepper value={quantity} of={`Copies of ${card.name}`} onStep={step} />
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        {LIST_TYPES.map((type) => (
          <ListCounter key={type} card={card} type={type} />
        ))}
      </div>
    </Dialog>
  )
}

function ListCounter({ card, type }: { card: ShownCard; type: ListType }) {
  const [quantity, change] = useChange(type === 'WANT' ? card.want : card.trade)
  const { short, name, accent } = LISTS[type]
  const color = quantity > 0 ? accent : 'var(--muted)'
  const step = (delta: 1 | -1) => {
    const entry = { listType: type, foil: false, cardId: card.id, cardName: card.name, game: card.game, delta }
    change(quantity + delta, () => changeList(entry))
  }
  return (
    <div
      className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 rounded-lg border bg-raised px-2.5 py-2"
      style={{ borderColor: quantity > 0 ? `color-mix(in srgb, ${accent} 55%, transparent)` : 'var(--border)' }}
    >
      <span className="font-mono text-xs font-semibold uppercase" style={{ color }}>
        {short}
      </span>
      <Stepper value={quantity} of={`${card.name} on your ${name.toLowerCase()}`} onStep={step} primary={false} />
    </div>
  )
}
