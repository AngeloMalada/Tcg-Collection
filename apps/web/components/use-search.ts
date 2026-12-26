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

/** The API looks for part of a name from three letters on. */
export const nobodyCalled = (wanted: string) =>
  wanted.length < 3 ? 'Type at least three letters, or the whole name.' : `Nobody is called “${wanted}”.`

/** Usernames that contain what was typed; none before that. Null when they could not be loaded. */
export function usePeople(query: string, find: (q: string) => Promise<string[]>) {
  const [found, setFound] = useState<string[] | null>()
  const wanted = query.trim()
  useEffect(() => {
    let current = true
    const timer = setTimeout(
      () => {
        find(wanted).then(
          (people) => current && setFound(people),
          () => current && setFound(null),
        )
      },
      wanted ? PAUSE_MS : 0,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [wanted, find])
  return { found, wanted }
}
