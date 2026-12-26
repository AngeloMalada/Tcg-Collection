'use client'

import { type FormEvent, useCallback, useContext, useEffect, useState, useTransition } from 'react'
import { addTarget, readTargets, removeTarget } from '@/lib/actions'
import type { ShownCard } from '@/lib/cards'
import type { PriceTarget } from '@/lib/types'
import { actionButton } from './controls'
import { NotificationOffer } from './device-notifications'
import { Icon } from './icons'
import { euros } from './price'
import { toast } from './toast'
import { Copies, noteChange, save } from './use-change'

/** "Below €5.00" or "Above €20.00, foil". */
export const targetAsText = ({ direction, price, foil }: Pick<PriceTarget, 'direction' | 'price' | 'foil'>) =>
  `${direction === 'BELOW' ? 'Below' : 'Above'} ${euros(price)}${foil ? ', foil' : ''}`

/** The prices of a card the user waits for. */
export function CardTargets({ card }: { card: ShownCard }) {
  const [targets, setTargets] = useState<PriceTarget[] | null>()
  const [adding, setAdding] = useState(false)
  const [busy, startSaving] = useTransition()
  const stays = useContext(Copies) !== null
  const load = useCallback(() => readTargets(card.id), [card.id])
  useEffect(() => {
    let current = true
    load().then(
      (found) => current && setTargets(found),
      () => current && setTargets(null),
    )
    return () => {
      current = false
    }
  }, [load])
  if (!targets) return targets === null ? <p className="mt-4 text-sm text-muted">Your target prices could not be loaded.</p> : null

  const change = (request: ReturnType<typeof removeTarget>, done?: string) =>
    startSaving(async () => {
      if (!(await save(request))) return
      noteChange()
      setAdding(false)
      setTargets(await load())
      if (done) toast(done)
    })
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const target = {
      direction: data.get('direction') as PriceTarget['direction'],
      price: Number(data.get('price')),
      foil: data.get('foil') === 'on',
    }
    change(addTarget(card.id, target), 'You will be told when it costs that.')
  }
  return (
    <section className="enter mt-4" aria-busy={busy}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">Target price</h3>
        {!adding && (
          <button type="button" className="pill" onClick={() => setAdding(true)}>
            <Icon name="bell" className="size-4" />
            Set a price
          </button>
        )}
      </div>
      {targets.length > 0 ? (
        <ul className="mt-1 divide-y divide-border">
          {targets.map((target) => (
            <li key={target.id} className="flex items-center justify-between gap-3 text-sm">
              <span>
                <span className="font-mono">{targetAsText(target)}</span>
                {target.reachedPrice !== null && <span className="text-emerald"> · reached at {euros(target.reachedPrice)}</span>}
              </span>
              <button
                type="button"
                className="press -mr-2 p-2 text-muted"
                aria-label={`Remove ${targetAsText(target)}`}
                disabled={busy}
                onClick={() => change(removeTarget(target.id, stays))}
              >
                <Icon name="close" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !adding && <p className="mt-1 text-sm text-muted">Be told when this card costs as little, or as much, as you want.</p>
      )}
      {adding && (
        <form className="enter mt-2 grid grid-cols-2 gap-3" onSubmit={add}>
          <label className="field-label">
            Tell me when it is
            <select name="direction" className="field">
              <option value="BELOW">at or below</option>
              <option value="ABOVE">at or above</option>
            </select>
          </label>
          <label className="field-label">
            Price, in €
            <input name="price" type="number" inputMode="decimal" min={0.01} max={1000000} step={0.01} required autoFocus placeholder="5.00" className="field" />
          </label>
          {card.game === 'MTG' && (
            <label className="col-span-2 flex items-center gap-2 text-sm">
              <input name="foil" type="checkbox" className="size-4 accent-(--primary)" />
              The foil version
            </label>
          )}
          <button type="button" className={actionButton()} disabled={busy} onClick={() => setAdding(false)}>
            Cancel
          </button>
          <button type="submit" className={actionButton(true)} disabled={busy}>
            Save
          </button>
        </form>
      )}
      {targets.length > 0 && (
        <div className="mt-2">
          <NotificationOffer>Notify me on this device</NotificationOffer>
        </div>
      )}
    </section>
  )
}
