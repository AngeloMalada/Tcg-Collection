import { useCallback, useEffect, useState } from 'react'
import type { Game } from '@/lib/games'

const PAUSE_MS = 300

/**
 * Asks the server with [find] once typing [query] pauses. What was found last stays until there is
 * something newer; [found] is null when the last search failed. [refresh] searches again.
 */
export function useSearch<T>(game: Game, query: string, find: (game: Game, q: string) => Promise<T[]>) {
  const wanted = query.trim()
  const enough = wanted.length >= 2
  const [results, setResults] = useState<{ query: string; found: T[] | null }>()

  useEffect(() => {
    if (!enough) return
    let current = true
    const timer = setTimeout(() => {
      find(game, wanted).then(
        (found) => current && setResults({ query: wanted, found }),
        () => current && setResults({ query: wanted, found: null }),
      )
    }, PAUSE_MS)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [game, wanted, enough, find])

  const refresh = useCallback(
    () => find(game, wanted).then((found) => setResults({ query: wanted, found })).catch(() => {}),
    [game, wanted, find],
  )
  return {
    wanted,
    enough,
    searching: enough && results?.query !== wanted,
    found: enough ? results?.found : undefined,
    refresh,
  }
}
