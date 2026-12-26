import { expect, it } from 'vitest'
import { filtersAsQuery, filtersAsSearch, filtersFrom, NO_FILTERS, periodName } from '../lib/meta-filters'

const banlists = [
  { since: '2026-10-19', until: null },
  { since: '2026-09-21', until: '2026-10-18' },
]

it('keeps the filters in the address of an archetype', () => {
  const filters = { top: 'p1', days: 'd14', banlist: '2026-10-19', sort: 'place' } as const
  const search = Object.fromEntries(new URLSearchParams(filtersAsSearch(filters)))
  expect(filtersFrom(search, banlists)).toEqual(filters)
  expect(filtersAsSearch(NO_FILTERS)).toBe('')
})

it('ignores what is not a filter', () => {
  expect(filtersFrom({ top: 'p3', days: ['d7'], banlist: '2020-01-01', sort: 'toString' }, banlists)).toEqual(NO_FILTERS)
})

it('asks the API only for what is chosen', () => {
  expect(filtersAsQuery(NO_FILTERS)).toEqual({ sort: 'new' })
  expect(filtersAsQuery({ ...NO_FILTERS, top: 'p4', days: 'd30' })).toEqual({ top: '4', days: '30', sort: 'new' })
})

it('names a banlist by its days', () => {
  expect(banlists.map(periodName)).toEqual(['19 Oct 2026 to now', '21 Sept 2026 to 18 Oct 2026'])
})
