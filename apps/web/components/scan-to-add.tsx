'use client'

import { useCallback, useState } from 'react'
import { addCopy, findPrintings } from '@/lib/actions'
import { rarityColor, type ShownCard, withCopies } from '@/lib/cards'
import { GAMES, type GameSlug } from '@/lib/games'
import { CardRow, rowGrid } from './card-row'
import { CardSheet, Rarity } from './card-sheet'
import { Stepper } from './controls'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { type FoundPrinting, Scanner } from './scanner'
import { BackBar } from './set-cards'
import { toast } from './toast'
import { Copies, noteChange, Reload, useQuantity } from './use-change'

type Printing = FoundPrinting['rarities'][number]

/** Scans one card after the other into the collection, one copy each. */
export function ScanToAdd({ slug }: { slug: GameSlug }) {
  const { game } = GAMES[slug]
  /** What was added since this screen opened, the latest first. */
  const [cards, setCards] = useState<ShownCard[]>([])
  const [openId, setOpenId] = useState<string>()

  /** Asks which rarity it is, when the code does not tell. */
  const [asking, setAsking] = useState<{ rarities: FoundPrinting['rarities']; answer: (chosen?: Printing) => void }>()

  const add = useCallback(async ({ rarities, ...printing }: FoundPrinting) => {
    if (rarities.length > 0) navigator.vibrate?.(60)
    const chosen =
      rarities.length > 0 ? await new Promise<Printing | undefined>((answer) => setAsking({ rarities, answer })) : printing
    setAsking(undefined)
    if (!chosen) return false
    const { card, setName, setCode } = chosen
    const result = await addCopy(card.game, card.name, card.id)
    if ('error' in result) {
      toast(result.error)
      return false
    }
    noteChange()
    navigator.vibrate?.(60)
    setCards((before) => [{ ...card, setName, setCode, ...result }, ...before.filter((c) => c.id !== card.id)])
    return true
  }, [])

  const reload = async (card: ShownCard) => {
    const now = (await findPrintings(game, card.name)).find((p) => p.card.id === card.id)
    if (now) setCards((all) => all.map((c) => (c.id === card.id ? { ...c, quantity: now.owned, foilQuantity: now.foilQuantity, favorite: now.favorite } : c)))
  }

  const count = (id: string, delta: number, foil: boolean) =>
    setCards((all) => all.map((c) => (c.id === id ? withCopies(c, delta, foil) : c)))

  const open = cards.find((c) => c.id === openId)
  return (
    <Copies value={count}>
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
                <AddedCard key={card.id} card={card} onOpen={() => setOpenId(card.id)} />
              ))}
            </ul>
          </section>
        )}
      </main>
      {asking && (
        <Dialog title="Which rarity is it?" onClose={() => asking.answer()}>
          <p className="text-sm text-dim">
            {asking.rarities[0]!.card.name} has {asking.rarities.length} rarities with this code.
          </p>
          <ul className="mt-4 grid gap-2">
            {asking.rarities.map((printing) => (
              <li key={printing.card.id}>
                <button
                  type="button"
                  className="press panel flex w-full items-center gap-3 px-4 py-3 text-left hover:border-muted"
                  onClick={() => asking.answer(printing)}
                >
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: rarityColor(game, printing.card.rarity) }} />
                  <span className="flex-1 font-medium">{printing.card.rarity}</span>
                  <Icon name="add" className="size-5 text-dim" />
                </button>
              </li>
            ))}
          </ul>
        </Dialog>
      )}
      {open && (
        <Reload value={() => reload(open)}>
          <CardSheet card={open} onClose={() => setOpenId(undefined)} />
        </Reload>
      )}
    </Copies>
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
