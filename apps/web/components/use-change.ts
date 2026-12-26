import { usePathname, useRouter } from 'next/navigation'
import { createContext, useCallback, useContext, useEffect, useMemo, useOptimistic, useState, useTransition } from 'react'
import { changeQuantity } from '@/lib/actions'
import { copiesOf, type CopyKind, idToRemove, type ShownCard, withCopies } from '@/lib/cards'
import type { OwnedCard } from '@/lib/types'
import { toast } from './toast'

type Result = { error: string } | undefined

/** Set by screens whose data is not part of the page, to load it again after every change. */
export const Reload = createContext<() => Promise<void>>(async () => {})

/** Set by screens that count copies themselves, so that the whole screen need not be loaded after each one. */
export const Copies = createContext<((cardId: string, delta: number, foil: boolean) => void) | null>(null)

/** The [cards] with the copies added and removed since they were loaded, and the value for [Copies]. */
export function useCopies<C extends OwnedCard>(cards: C[]) {
  const [state, setState] = useState({ cards, deltas: new Map<string, [delta: number, foil: boolean][]>() })
  const add = useCallback(
    (id: string, delta: number, foil: boolean) =>
      setState((before) => {
        const deltas = new Map(before.cards === cards ? before.deltas : [])
        return { cards, deltas: deltas.set(id, [...(deltas.get(id) ?? []), [delta, foil]]) }
      }),
    [cards],
  )
  // Cards loaded later have them already.
  const deltas = state.cards === cards ? state.deltas : undefined
  const counted = useMemo(
    () => (deltas?.size ? cards.map((c) => (deltas.get(c.id) ?? []).reduce((card, [delta, foil]) => withCopies(card, delta, foil), c)) : cards),
    [cards, deltas],
  )
  return [counted, add] as const
}

/** When something was last saved without loading the screen again, and when each screen was loaded. */
let changedAt = 0
const loadedAt = new Map<string, number>()
let wentBack = false
export const noteChange = () => {
  changedAt = Date.now()
}

/** Going back shows a screen as it was, so it is loaded again if something changed since. */
export function useFreshScreens() {
  const path = usePathname()
  const router = useRouter()
  useEffect(() => {
    const note = () => {
      wentBack = true
    }
    window.addEventListener('popstate', note)
    return () => window.removeEventListener('popstate', note)
  }, [])
  useEffect(() => {
    if (wentBack && (loadedAt.get(path) ?? 0) > changedAt) return void (wentBack = false)
    if (wentBack && changedAt > 0) router.refresh()
    wentBack = false
    loadedAt.set(path, Date.now())
  }, [path, router])
}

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
export function useChange<T>(value: T, reloads = true) {
  const [shown, setShown] = useOptimistic(value)
  const [pending, startTransition] = useTransition()
  const reload = useContext(Reload)
  const change = (next: T, request: () => Promise<Result>, done?: string) =>
    startTransition(async () => {
      setShown(next)
      if (await save(request())) {
        if (done) toast(done)
        if (reloads) await reload()
      }
    })
  return [shown, change, pending] as const
}

/** The owned copies of a card, all or of one [kind], and a function that adds or removes one. */
export function useQuantity(card: ShownCard, kind?: CopyKind) {
  const count = useContext(Copies)
  const [quantity, change] = useChange(copiesOf(card, kind), !count)
  const step = (delta: 1 | -1) => {
    const id = delta > 0 ? card.id : idToRemove(card, kind)
    change(quantity + delta, async () => {
      const failed = await changeQuantity(id, delta, count !== null, kind === 'foil')
      if (!failed && count) {
        noteChange()
        count(id, delta, kind === 'foil')
      }
      return failed
    })
  }
  return [quantity, step] as const
}
