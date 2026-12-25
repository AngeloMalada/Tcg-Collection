'use client'

import { useCallback, useState } from 'react'
import { addCopy, findPrintings } from '@/lib/actions'
import type { ShownCard } from '@/lib/cards'
import { GAMES, type GameSlug } from '@/lib/games'
import { CardRow, rowGrid } from './card-row'
import { CardSheet, Rarity } from './card-sheet'
import { Stepper } from './controls'
import { type FoundPrinting, Scanner } from './scanner'
import { BackBar } from './set-cards'
import { toast } from './toast'
import { Reload, useQuantity } from './use-change'

/** Scans one card after the other into the collection, one copy each. */
export function ScanToAdd({ slug }: { slug: GameSlug }) {
  const { game } = GAMES[slug]
  /** What was added since this screen opened, the latest first. */
  const [cards, setCards] = useState<ShownCard[]>([])
  const [openId, setOpenId] = useState<string>()

  const add = useCallback(async ({ card, setName, setCode }: FoundPrinting) => {
    const result = await addCopy(card.game, card.name, card.id)
    if ('error' in result) {
      toast(result.error)
      return false
    }
    navigator.vibrate?.(60)
    setCards((before) => [{ ...card, setName, setCode, ...result }, ...before.filter((c) => c.id !== card.id)])
    return true
  }, [])

  const reload = async (card: ShownCard) => {
    const now = (await findPrintings(game, card.name)).find((p) => p.card.id === card.id)
    if (now) setCards((all) => all.map((c) => (c.id === card.id ? { ...c, quantity: now.owned, favorite: now.favorite } : c)))
  }

  const open = cards.find((c) => c.id === openId)
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page">
          <BackBar href={`/app/${slug}/sets`} title="Scan to add" subtitle={<p className="mono">Into your collection</p>} />
        </div>
      </header>
      <main className="enter page pt-3 pb-28">
        <Scanner slug={slug} onAdd={add} />
        {cards.length > 0 && (
          <section className="mt-5">
            <h2 className="font-semibold">Added just now</h2>
            <ul className={rowGrid}>
              {cards.map((card) => (
                <Reload key={card.id} value={() => reload(card)}>
                  <AddedCard card={card} onOpen={() => setOpenId(card.id)} />
                </Reload>
              ))}
            </ul>
          </section>
        )}
      </main>
      {open && (
        <Reload value={() => reload(open)}>
          <CardSheet card={open} onClose={() => setOpenId(undefined)} />
        </Reload>
      )}
    </>
  )
}

function AddedCard({ card, onOpen }: { card: ShownCard; onOpen: () => void }) {
  const [quantity, step] = useQuantity(card)
  return (
    <CardRow
      game={card.game}
      name={card.name}
      imageUrl={card.imageUrl}
      onOpen={onOpen}
      details={
        <>
          <p className="mono truncate">{card.game === 'MTG' ? `${card.setCode} #${card.collectorNumber}` : card.collectorNumber}</p>
          <Rarity card={card} />
        </>
      }
    >
      <Stepper value={quantity} of={`Copies of ${card.name}`} onStep={step} />
    </CardRow>
  )
}
