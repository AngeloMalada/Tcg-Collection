import type { Portfolio } from './types'

/** One value a day, oldest first. */
export type History = Portfolio['history']

export const RANGES = {
  '7d': { label: '7D', days: 7, name: 'in the last 7 days' },
  '1m': { label: '1M', days: 30, name: 'in the last 30 days' },
  '3m': { label: '3M', days: 91, name: 'in the last 3 months' },
  '6m': { label: '6M', days: 182, name: 'in the last 6 months' },
  max: { label: 'Max', days: undefined, name: '' },
} satisfies Record<string, { label: string; days: number | undefined; name: string }>
export type Range = keyof typeof RANGES
export const DEFAULT_RANGE: Range = '1m'
export const isRange = (value: unknown): value is Range => typeof value === 'string' && Object.hasOwn(RANGES, value)

export const timeOf = (day: string) => Date.parse(`${day}T00:00:00Z`)
const DAY_MS = 24 * 3600_000

const dates = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const longDates = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
export const shortDate = (day: string) => dates.format(timeOf(day))
export const longDate = (day: string) => longDates.format(timeOf(day))

/** Which time a change is about: all of the range, or as far back as values were recorded. */
export function periodOf(range: Range, history: History): string {
  const [first, last] = [history[0]!, history.at(-1)!]
  const { days, name } = RANGES[range]
  return days && timeOf(last.day) - timeOf(first.day) >= days * DAY_MS ? name : `since ${longDate(first.day)}`
}

/** Round numbers around [values], three to five of them, for the axis of a chart. */
export function ticksFor(values: number[]): number[] {
  const [low, high] = [Math.min(...values), Math.max(...values)]
  // A steady value gets a scale that does not blow up its cents.
  const span = Math.max(high - low, high * 0.02, 0.1)
  const rough = span / 3
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((n) => n * power).find((s) => s >= rough)!
  const start = Math.floor(low / step)
  const end = Math.max(Math.ceil(high / step), start + 1)
  return Array.from({ length: end - start + 1 }, (_, i) => Number(((start + i) * step).toFixed(2)))
}
