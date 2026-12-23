import { createContext, useContext, useOptimistic, useTransition } from 'react'
import { changeQuantity } from '@/lib/actions'
import { idToRemove, type ShownCard } from '@/lib/cards'
import { toast } from './toast'

type Result = { error: string } | undefined

/** Set by screens whose data is not part of the page, to load it again after every change. */
export const Reload = createContext<() => Promise<void>>(async () => {})

/** Waits for a change to be saved and says so if it was not. */
export async function save(request: Promise<Result>): Promise<boolean> {
  try {
    const result = await request
    if (result) toast(result.error)
    return !result
  } catch (err) {
    // Redirects travel as errors and belong to Next.js.
    if (err instanceof Error && 'digest' in err) throw err
    toast('Could not save. Check your connection and try again.')
    return false
  }
}

/** A value that shows its new state at once, and goes back with a message if saving it fails. */
export function useChange<T>(value: T) {
  const [shown, setShown] = useOptimistic(value)
  const [pending, startTransition] = useTransition()
  const reload = useContext(Reload)
  const change = (next: T, request: () => Promise<Result>, done?: string) =>
    startTransition(async () => {
      setShown(next)
      if (await save(request())) {
        if (done) toast(done)
        await reload()
      }
    })
  return [shown, change, pending] as const
}

/** The owned copies of a card, and a function that adds or removes one. */
export function useQuantity(card: ShownCard) {
  const [quantity, change] = useChange(card.quantity)
  const step = (delta: 1 | -1) =>
    change(quantity + delta, () => changeQuantity(delta > 0 ? card.id : idToRemove(card), delta))
  return [quantity, step] as const
}
