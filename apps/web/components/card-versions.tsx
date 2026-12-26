'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState, useTransition } from 'react'
import { changeQuantity, openPrintings } from '@/lib/actions'
import { withCopies } from '@/lib/cards'
import { type Game, slugOf } from '@/lib/games'
import type { Printing } from '@/lib/types'
import { PrintingOption } from './add-card'
import { CardSheet } from './card-sheet'
import { Spinner, StepButton } from './controls'
import { Dialog } from './dialog'
import { Copies, Reload, save } from './use-change'

/** For a card in any version: its printings to choose from, and then everything about the chosen one. */
export function CardVersions(props: { game: Game; name: string; signedIn: boolean; onClose: () => void }) {
  const { game, name, signedIn } = props
  const [printings, setPrintings] = useState<Printing[] | null>()
  const [chosenId, setChosenId] = useState<string>()
  const load = useCallback(() => openPrintings(game, name, signedIn).then(setPrintings), [game, name, signedIn])
  useEffect(() => {
    load().catch(() => setPrintings(null))
  }, [load])

  // The screen below shows how many copies there are too, but only needs to know once this closes.
  const router = useRouter()
  const [changed, setChanged] = useState(false)
  const close = () => {
    if (changed) router.refresh()
    props.onClose()
  }
  const count = (id: string, delta: number, foil: boolean) => {
    setChanged(true)
    setPrintings((all) =>
      all?.map((p) => {
        if (p.card.id !== id) return p
        const { quantity, foilQuantity } = withCopies({ quantity: p.owned, foilQuantity: p.foilQuantity }, delta, foil)
        return { ...p, owned: quantity, foilQuantity }
      }),
    )
  }

  const chosen = printings?.length === 1 ? printings[0] : printings?.find((p) => p.card.id === chosenId)
  if (chosen) {
    const { card, setName, setCode, owned: quantity, foilQuantity, favorite } = chosen
    return (
      <Copies value={count}>
        <Reload value={load}>
          <CardSheet card={{ ...card, setName, setCode, quantity, foilQuantity, favorite }} signedIn={signedIn} still onClose={close} />
        </Reload>
      </Copies>
    )
  }
  return (
    <Dialog title={name} onClose={close}>
      <p className="mb-3 text-sm text-muted">
        Choose a version to see its details{signedIn && ', or press + to add it to your collection'}.
      </p>
      {printings ? (
        <ul className="grid grid-cols-1 gap-1.5">
          {printings.map((printing) => (
            <li key={printing.card.id} className="flex items-center gap-2">
              <PrintingOption
                slug={slugOf(game)}
                printing={printing}
                owned={printing.owned}
                onSelect={() => setChosenId(printing.card.id)}
              />
              {signedIn && <AddButton printing={printing} onAdded={() => count(printing.card.id, 1, false)} />}
            </li>
          ))}
          {printings.length === 0 && <li className="py-2 text-sm text-muted">No versions of this card were found.</li>}
        </ul>
      ) : (
        <p className="py-2 text-sm text-muted">
          {printings === null ? 'The versions could not be loaded. Please try again.' : <Spinner label="Finding versions..." />}
        </p>
      )}
    </Dialog>
  )
}

function AddButton({ printing, onAdded }: { printing: Printing; onAdded: () => void }) {
  const [busy, startSaving] = useTransition()
  return (
    <StepButton
      icon="add"
      primary
      label={`Add ${printing.setName} #${printing.card.collectorNumber}`}
      disabled={busy}
      onClick={() =>
        startSaving(async () => {
          if (await save(changeQuantity(printing.card.id, 1, true))) onAdded()
        })
      }
    />
  )
}
