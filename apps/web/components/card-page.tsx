'use client'

import type { ShownCard } from '@/lib/cards'
import type { GameSlug } from '@/lib/games'
import { CardDetails } from './card-sheet'
import { FavoriteButton } from './controls'
import { Price } from './price'
import { BackBar } from './set-cards'

/** Everything about a card, on a page of its own. */
export function CardPage({ slug, card }: { slug: GameSlug; card: ShownCard }) {
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page flex items-center justify-between gap-3">
          <BackBar
            href={`/app/${slug}/sets/${encodeURIComponent(card.setId)}`}
            title={card.name}
            subtitle={
              <p className="mono">
                {card.setCode} #{card.collectorNumber} <Price price={card.price ?? null} />
              </p>
            }
          />
          <FavoriteButton type="card" id={card.id} name={card.name} favorite={card.favorite} />
        </div>
      </header>
      <main className="enter mx-auto max-w-lg px-4 pt-4 pb-28">
        <CardDetails card={card} />
      </main>
    </>
  )
}
