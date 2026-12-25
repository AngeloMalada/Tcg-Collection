import { expect, test } from 'vitest'
import { periodOf, ticksFor } from '../lib/portfolio'

const history = (...days: string[]) => days.map((day) => ({ day, value: 1 }))

test('a period is only named once it has been recorded from end to end', () => {
  expect(periodOf('7d', history('2026-12-18', '2026-12-25'))).toBe('in the last 7 days')
  expect(periodOf('7d', history('2026-12-20', '2026-12-25'))).toBe('since 20 Dec 2026')
  expect(periodOf('max', history('2026-12-01', '2026-12-25'))).toBe('since 1 Dec 2026')
})

test('the axis has a few round numbers around all values', () => {
  expect(ticksFor([38.2, 47])).toEqual([35, 40, 45, 50])
  for (const values of [[0], [39.12], [1234.5, 1234.6], [0.02, 9800]]) {
    const ticks = ticksFor(values)
    expect(ticks.length).toBeGreaterThan(1)
    expect(ticks.length).toBeLessThan(6)
    expect(ticks[0]).toBeLessThanOrEqual(Math.min(...values))
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(Math.max(...values))
  }
})
