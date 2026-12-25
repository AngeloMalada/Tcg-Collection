import { useEffect, useState } from 'react'
import { readRanking } from '@/lib/actions'
import type { Ranking } from '@/lib/types'
import { useRemembered } from './use-remembered'

/** The tournament decks of a format of Magic, read when they are first [shown]. */
export function useMagicRanking(format: string | undefined, shown: boolean) {
  const [rankings, setRankings] = useRemembered<Record<string, Ranking>>('magic-rankings', {})
  const [failed, setFailed] = useState<{ format: string; error: string }>()
  const ranking = format === undefined ? undefined : rankings[format]
  const error = failed?.format === format ? failed?.error : undefined
  const wanted = shown && !ranking && !error ? format : undefined
  useEffect(() => {
    if (!wanted) return
    let stale = false
    readRanking(wanted).then((result) => {
      if (stale) return
      if ('error' in result) setFailed({ format: wanted, error: result.error })
      else setRankings({ ...rankings, [wanted]: result })
    })
    return () => {
      stale = true
    }
  }, [wanted]) // the rankings only change through this
  return { ranking, error, retry: () => setFailed(undefined) }
}
