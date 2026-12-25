'use client'

import { type FormEvent, useCallback, useContext, useEffect, useState, useTransition } from 'react'
import { addPurchase, readPurchases, removePurchase } from '@/lib/actions'
import type { CardPurchases as Purchases } from '@/lib/types'
import { actionButton } from './controls'
import { Icon } from './icons'
import { percent, tone } from './portfolio'
import { euros, signedEuros } from './price'
import { Copies, noteChange, save } from './use-change'

/** What the user paid for a card, and gained or lost with it. Only for cards they have or had. */
export function CardPurchases({ cardId, quantity }: { cardId: string; quantity: number }) {
  const [found, setFound] = useState<Purchases | null>()
  const [adding, setAdding] = useState(false)
  /** Whether the screen below shows nothing of this, and can stay as it is. */
  const stays = useContext(Copies) !== null
  const [busy, startSaving] = useTransition()
  const load = useCallback(() => readPurchases(cardId), [cardId])
  useEffect(() => {
    let current = true
    load().then(
      (next) => current && setFound(next),
      () => current && setFound(null),
    )
    return () => {
      current = false
    }
  }, [load, quantity])

  if (!found) return found === null ? <p className="mt-4 text-sm text-muted">What you paid could not be loaded.</p> : null
  const { purchases, profit } = found
  if (quantity === 0 && purchases.length === 0) return null

  const change = (request: () => ReturnType<typeof removePurchase>) =>
    startSaving(async () => {
      if (!(await save(request()))) return
      noteChange()
      setAdding(false)
      setFound(await load())
    })
  const add = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    change(() => addPurchase(cardId, { copies: Number(data.get('copies')), price: Number(data.get('price')) }, stays))
  }
  const missing = quantity - purchases.reduce((sum, p) => sum + p.copies, 0)

  return (
    <section className="enter mt-4" aria-busy={busy}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">What you paid</h3>
        {!adding && (
          <button type="button" className="pill" onClick={() => setAdding(true)}>
            <Icon name="add" className="size-4" />
            Add
          </button>
        )}
      </div>
      {profit && (
        <p className="mt-1 text-sm">
          <span className={`font-medium ${tone(profit.change)}`}>
            {signedEuros(profit.change)}
            {profit.paid > 0 && ` (${percent(profit.change / profit.paid)})`}
          </span>{' '}
          <span className="text-muted">
            on {profit.copies} {profit.copies === 1 ? 'copy' : 'copies'}: paid {euros(profit.paid)}, now {euros(profit.worth)}
          </span>
        </p>
      )}
      {purchases.length > 0 ? (
        <ul className="mt-1 divide-y divide-border">
          {purchases.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="font-mono">
                {p.copies} × {euros(p.price)}
              </span>
              <button
                type="button"
                className="press -mr-2 p-2 text-muted"
                aria-label={`Remove ${p.copies} for ${euros(p.price)} each`}
                disabled={busy}
                onClick={() => change(() => removePurchase(p.id, stays))}
              >
                <Icon name="close" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !adding && <p className="mt-1 text-sm text-muted">Add what this card cost you to see your profit or loss.</p>
      )}
      {adding && (
        <form className="enter mt-2 grid grid-cols-2 gap-3" onSubmit={add}>
          <label className="field-label">
            Copies
            <input name="copies" type="number" inputMode="numeric" min={1} max={100000} required defaultValue={Math.max(missing, 1)} className="field" />
          </label>
          <label className="field-label">
            Price of one, in €
            <input name="price" type="number" inputMode="decimal" min={0} max={1000000} step={0.01} required autoFocus placeholder="0.00" className="field" />
          </label>
          <button type="button" className={actionButton()} disabled={busy} onClick={() => setAdding(false)}>
            Cancel
          </button>
          <button type="submit" className={actionButton(true)} disabled={busy}>
            Save
          </button>
        </form>
      )}
    </section>
  )
}
