'use client'

import { type KeyboardEvent, type PointerEvent, useState } from 'react'
import { type History, longDate, shortDate, ticksFor, timeOf } from '@/lib/portfolio'
import { euros } from './price'

const LINE = {
  fill: 'none',
  strokeWidth: 2,
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
  vectorEffect: 'non-scaling-stroke',
} as const

/** Where a point is, in percent of the chart's width and height. */
function place(history: History, low: number, high: number) {
  const [first, last] = [timeOf(history[0]!.day), timeOf(history.at(-1)!.day)]
  return history.map((h) => ({
    x: ((timeOf(h.day) - first) / (last - first)) * 100,
    y: 100 - ((h.value - low) / (high - low)) * 100,
  }))
}

const pathOf = (history: History, low: number, high: number) =>
  place(history, low, high)
    .map(({ x, y }, i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`)
    .join('')

/** A value in euros by day; [label] says of what. */
export function ValueChart({ history, label }: { history: History; label: string }) {
  const ticks = ticksFor(history.map((h) => h.value))
  const [low, high] = [ticks[0]!, ticks.at(-1)!]
  const points = place(history, low, high)
  const line = pathOf(history, low, high)
  const last = history.length - 1
  /** The day under the pointer, or chosen with the arrow keys. */
  const [active, setActive] = useState<number>()
  const shown = active ?? last
  const at = points[shown]!

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - left) / width) * 100
    setActive(points.reduce((best, p, i) => (Math.abs(p.x - x) < Math.abs(points[best]!.x - x) ? i : best), 0))
  }
  const step = (e: KeyboardEvent) => {
    const to = { ArrowLeft: shown - 1, ArrowRight: shown + 1, Home: 0, End: last }[e.key]
    if (to === undefined) return
    e.preventDefault()
    setActive(Math.min(last, Math.max(0, to)))
  }
  const decimals = ticks.every(Number.isInteger) ? 0 : 2
  return (
    <figure className="panel mt-3 p-3">
      <div className="flex">
        <div
          role="slider"
          tabIndex={0}
          aria-label={`${label} by day`}
          aria-valuemin={0}
          aria-valuemax={last}
          aria-valuenow={shown}
          aria-valuetext={`${longDate(history[shown]!.day)}: ${euros(history[shown]!.value)}`}
          className="relative my-2 h-48 flex-1 cursor-crosshair touch-pan-y sm:h-64"
          onPointerDown={follow}
          onPointerMove={follow}
          onPointerLeave={() => setActive(undefined)}
          onKeyDown={step}
          onBlur={() => setActive(undefined)}
        >
          {ticks.map((tick) => (
            <div key={tick} className="absolute inset-x-0 h-px bg-border" style={{ top: `${100 - ((tick - low) / (high - low)) * 100}%` }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
            <path d={`${line}L100 100L0 100Z`} className="fill-accent/10" />
            <path d={line} className="stroke-accent" {...LINE} />
          </svg>
          {active !== undefined && <div className="absolute inset-y-0 w-px bg-muted" style={{ left: `${at.x}%` }} />}
          <div
            className="absolute size-2.5 -translate-1/2 rounded-full bg-accent ring-2 ring-surface"
            style={{ left: `${at.x}%`, top: `${at.y}%` }}
          />
          {active !== undefined && (
            <div
              className="pointer-events-none absolute -top-2 z-1 rounded-md border border-border bg-raised px-2 py-1 text-center whitespace-nowrap shadow-lg"
              style={{ left: `${at.x}%`, translate: `${-at.x}% 0` }}
            >
              <span className="block text-sm font-semibold">{euros(history[active]!.value)}</span>
              <span className="block text-xs text-muted">{longDate(history[active]!.day)}</span>
            </div>
          )}
        </div>
        <div className="relative my-2 ml-2.5 w-max font-mono text-[11px] text-muted" aria-hidden>
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute right-0 -translate-y-1/2 tabular-nums"
              style={{ top: `${100 - ((tick - low) / (high - low)) * 100}%` }}
            >
              {euros(tick, decimals)}
            </span>
          ))}
          {/* As wide as the widest label. */}
          <span className="invisible tabular-nums">{euros(high, decimals)}</span>
        </div>
      </div>
      <div className="mt-1 flex justify-between font-mono text-[11px] text-muted" aria-hidden>
        <span>{shortDate(history[0]!.day)}</span>
        <span>Today</span>
      </div>
      <details className="mt-2 text-xs text-muted">
        <summary>Show as a table</summary>
        <table className="mt-2 w-full tabular-nums">
          <thead className="sr-only">
            <tr>
              <th>Day</th>
              <th>{label}</th>
            </tr>
          </thead>
          <tbody>
            {history.toReversed().map((h) => (
              <tr key={h.day} className="border-t border-border">
                <td className="py-1">{longDate(h.day)}</td>
                <td className="py-1 text-right text-ink">{euros(h.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
