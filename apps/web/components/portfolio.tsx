'use client'

import { useRouter } from 'next/navigation'
import { type KeyboardEvent, type PointerEvent, type ReactNode, useState, useTransition } from 'react'
import type { GameSlug } from '@/lib/games'
import { longDate, periodOf, type Range, RANGES, shortDate, ticksFor, timeOf } from '@/lib/portfolio'
import type { CollectedCard, Portfolio as PortfolioData } from '@/lib/types'
import { CardRow } from './card-row'
import { CardSheet } from './card-sheet'
import { EmptyMessage } from './controls'
import { euros, signedEuros } from './price'

type History = PortfolioData['history']

const tone = (amount: number) => (amount > 0 ? 'text-emerald' : amount < 0 ? 'text-danger' : 'text-muted')

function Change({ portfolio, range }: { portfolio: PortfolioData; range: Range }) {
  const { change, history } = portfolio
  if (!change) return <span className="text-muted">Recorded every day from today</span>
  const start = history[0]!.value
  return (
    <>
      <span className={`font-medium ${tone(change.total)}`}>
        {signedEuros(change.total)}
        {start > 0 && ` (${percent(change.total / start)})`}
      </span>{' '}
      <span className="text-muted">{periodOf(range, history)}</span>
    </>
  )
}
const percent = (share: number) => `${(Math.abs(share) * 100).toFixed(1)}%`

/** What the collection is worth, how that changed, and because of which cards. */
export function Portfolio(props: { slug: GameSlug; range: Range; portfolio: PortfolioData }) {
  const { slug, range, portfolio } = props
  const { change, gained, lost, top } = portfolio
  const router = useRouter()
  const [loading, startLoading] = useTransition()
  const [chosen, setChosen] = useState(range)
  const [openId, setOpenId] = useState<string>()
  const open = [...gained, ...lost, ...top].find(({ card }) => card.id === openId)?.card

  const choose = (next: Range) => {
    setChosen(next)
    startLoading(() => router.replace(`/app/${slug}/value?range=${next}`, { scroll: false }))
  }
  return (
    <>
      <div className="enter pt-2">
        {portfolio.copies === 0 && portfolio.history.length < 2 ? (
          <EmptyMessage title="No cards collected yet">Add cards to your collection to see what they are worth.</EmptyMessage>
        ) : (
          <div className={`transition-opacity ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
            <h1 className="text-sm text-muted">Collection value</h1>
            <p className="text-5xl font-semibold tracking-tight">{euros(portfolio.value)}</p>
            <p className="mt-1.5 text-sm">
              <Change portfolio={portfolio} range={range} />
            </p>
            <div role="group" aria-label="Time" className="mt-4 flex gap-1.5">
              {(Object.keys(RANGES) as Range[]).map((key) => (
                <button
                  key={key}
                  type="button"
                  className="pill flex-1 justify-center sm:flex-none sm:px-4"
                  aria-pressed={key === chosen}
                  onClick={() => choose(key)}
                >
                  {RANGES[key].label}
                </button>
              ))}
            </div>
            {portfolio.history.length > 1 ? (
              <ValueChart key={range} history={portfolio.history} />
            ) : (
              <div className="panel mt-3 px-6 py-10 text-center">
                <p className="font-medium">The chart starts tomorrow</p>
                <p className="mt-1 text-sm text-muted">
                  Your collection’s value is recorded once a day from today. Cardmarket does not publish older prices.
                </p>
              </div>
            )}
            {change && (
              <dl className="panel mt-3 divide-y divide-border px-3 text-sm">
                <Part name="Price changes" note="On cards you had all along" amount={change.prices} />
                <Part name="Cards added or removed" note="At today’s prices" amount={change.cards} />
              </dl>
            )}
            <Cards title="Biggest risers" cards={gained} onOpen={setOpenId} detail={(c) => <Move {...c} />} />
            <Cards title="Biggest droppers" cards={lost} onOpen={setOpenId} detail={(c) => <Move {...c} />} />
            <Cards
              title={`Worth the most · ${top.length}`}
              cards={top}
              onOpen={setOpenId}
              detail={(c) => (c.card.price ? euros(c.worth) : <span className="text-muted">No price</span>)}
            />
            <p className="mt-5 text-xs text-muted">
              Cardmarket trend prices, renewed once a day. Where a set has several rarities of a card, the cheapest one counts.
              {portfolio.unpriced > 0 &&
                ` ${portfolio.unpriced} ${portfolio.unpriced === 1 ? 'copy has' : 'copies have'} no known price and ${portfolio.unpriced === 1 ? 'counts' : 'count'} as nothing.`}
            </p>
          </div>
        )}
      </div>
      {open && <CardSheet card={open} onClose={() => setOpenId(undefined)} />}
    </>
  )
}

function Part({ name, note, amount }: { name: string; note: string; amount: number }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <dt>
        {name}
        <span className="block text-xs text-muted">{note}</span>
      </dt>
      <dd className={`font-mono font-medium ${tone(amount)}`}>{signedEuros(amount)}</dd>
    </div>
  )
}

/** What a card gained or lost, of all copies in euros and of one in percent. */
const Move = ({ from, to, change }: { from: number; to: number; change: number }) => (
  <span className={`block text-right ${tone(change)}`}>
    {signedEuros(change)}
    {from > 0 && (
      <span className="block text-xs">
        {change > 0 ? '▲' : '▼'} {percent((to - from) / from)}
      </span>
    )}
  </span>
)

function Cards<T extends { card: CollectedCard; from?: number; to?: number }>(props: {
  title: string
  cards: T[]
  detail: (card: T) => ReactNode
  onOpen: (id: string) => void
}) {
  if (props.cards.length === 0) return null
  return (
    <section className="mt-5">
      <h2 className="mono font-semibold uppercase">{props.title}</h2>
      <ul className="mt-2 grid grid-cols-1 gap-2 lg:grid-cols-2">
        {props.cards.map((entry) => {
          const { card, from, to } = entry
          return (
            <CardRow
              key={card.id}
              game={card.game}
              name={card.name}
              imageUrl={card.imageUrl}
              onOpen={() => props.onOpen(card.id)}
              details={
                <>
                  <p className="mono truncate">
                    {card.setCode} · {card.quantity} {card.quantity === 1 ? 'copy' : 'copies'}
                  </p>
                  <p className="mono truncate">
                    {from !== undefined && to !== undefined
                      ? `${euros(from)} → ${euros(to)} each`
                      : card.price && `${euros(card.price.amount)} each`}
                  </p>
                </>
              }
            >
              <span className="font-mono text-sm font-medium">{props.detail(entry)}</span>
            </CardRow>
          )
        })}
      </ul>
    </section>
  )
}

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

function ValueChart({ history }: { history: History }) {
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
          aria-label="Value of the collection by day"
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
              <th>Value</th>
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
