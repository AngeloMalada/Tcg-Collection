import type { Banlist } from './types'

/** Which tournament decks to show. Empty is all of them, or for the banlist the current format. */
export type DeckFilters = { top: keyof typeof TOPS; days: keyof typeof TIMES; banlist: string; sort: keyof typeof SORTS }

export const TOPS = { '': 'All places', p1: 'Winners', p4: 'Top 4', p8: 'Top 8' } as const
export const TIMES = { '': 'Any time', d7: 'Last week', d14: 'Last 2 weeks', d30: 'Last month', d90: 'Last 3 months' } as const
export const SORTS = {
  new: { label: 'Newest first', short: 'New' },
  place: { label: 'Best place first', short: 'Place' },
  players: { label: 'Largest tournament first', short: 'Players' },
} as const

export const NO_FILTERS: DeckFilters = { top: '', days: '', banlist: '', sort: 'new' }
export const isFiltering = ({ top, days, banlist }: DeckFilters) => Boolean(top || days || banlist)

/** As the API wants them. */
export const filtersAsQuery = ({ top, days, banlist, sort }: DeckFilters): Record<string, string> => ({
  ...(top && { top: top.slice(1) }),
  ...(days && { days: days.slice(1) }),
  ...(banlist && { banlist }),
  sort,
})

/** For the address of an archetype, which opens with the same filters. */
export function filtersAsSearch(filters: DeckFilters): string {
  const chosen = Object.entries(filters).filter(([key, value]) => value !== NO_FILTERS[key as keyof DeckFilters])
  return chosen.length > 0 ? `?${new URLSearchParams(chosen)}` : ''
}

type Search = Record<string, string | string[] | undefined>
export function filtersFrom(search: Search, banlists: Banlist[]): DeckFilters {
  const pick = <K extends string>(key: keyof DeckFilters, options: Record<K, unknown>) => {
    const value = search[key]
    return typeof value === 'string' && Object.hasOwn(options, value) ? (value as K) : (NO_FILTERS[key] as K)
  }
  return {
    top: pick('top', TOPS),
    days: pick('days', TIMES),
    banlist: banlists.find((b) => b.since === search.banlist)?.since ?? '',
    sort: pick('sort', SORTS),
  }
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** "19 Oct 2026 to now". */
export const periodName = ({ since, until }: Banlist) => `${day(since)} to ${until ? day(until) : 'now'}`
