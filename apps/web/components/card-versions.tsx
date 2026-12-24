'use client'

import { useCallback, useEffect, useState } from 'react'
import { openPrintings } from '@/lib/actions'
import { type Game, slugOf } from '@/lib/games'
import type { Printing } from '@/lib/types'
import { PrintingOption } from './add-card'
import { CardSheet } from './card-sheet'
import { Spinner } from './controls'
import { Dialog } from './dialog'
import { Reload } from './use-change'

/** For a card in any version: its printings to choose from, and then everything about the chosen one. */
export function CardVersions(props: { game: Game; name: string; signedIn: boolean; onClose: () => void }) {
  const { game, name, signedIn } = props
  const [printings, setPrintings] = useState<Printing[] | null>()
  const [chosenId, setChosenId] = useState<string>()
  const load = useCallback(() => openPrintings(game, name, signedIn).then(setPrintings), [game, name, signedIn])
  useEffect(() => {
    load().catch(() => setPrintings(null))
  }, [load])

  const chosen = printings?.length === 1 ? printings[0] : printings?.find((p) => p.card.id === chosenId)
  if (chosen) {
    const { card, setName, setCode, owned: quantity, favorite } = chosen
    return (
      <Reload value={load}>
        <CardSheet card={{ ...card, setName, setCode, quantity, favorite }} signedIn={signedIn} still onClose={props.onClose} />
      </Reload>
    )
  }
  return (
    <Dialog title={name} onClose={props.onClose}>
      <p className="mb-3 text-sm text-muted">Any version will do. Choose one to see its details.</p>
      {printings ? (
        <ul className="grid grid-cols-1 gap-1.5">
          {printings.map((printing) => (
            <li key={printing.card.id} className="grid">
              <PrintingOption
                slug={slugOf(game)}
                printing={printing}
                owned={printing.owned}
                onSelect={() => setChosenId(printing.card.id)}
              />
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
