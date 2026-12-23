import { useOptimistic, useTransition } from 'react'
import { toast } from './toast'

type Result = { error: string } | undefined

/** A value that shows its new state at once, and goes back with a message if saving it fails. */
export function useChange<T>(value: T) {
  const [shown, setShown] = useOptimistic(value)
  const [, startTransition] = useTransition()
  const change = (next: T, save: () => Promise<Result>) =>
    startTransition(async () => {
      setShown(next)
      try {
        const result = await save()
        if (result) toast(result.error)
      } catch (err) {
        // Redirects travel as errors and belong to Next.js.
        if (err instanceof Error && 'digest' in err) throw err
        toast('Could not save. Check your connection and try again.')
      }
    })
  return [shown, change] as const
}
