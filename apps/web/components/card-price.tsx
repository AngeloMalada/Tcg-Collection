'use client'

import { useEffect, useState } from 'react'
import { readCardPrices } from '@/lib/actions'
import { periodOf, type Range, RANGES } from '@/lib/portfolio'
import type { CardPrices } from '@/lib/types'
import { Spinner } from './controls'
import { percent, tone } from './portfolio'
import { euros } from './price'
import { ValueChart } from './value-chart'

const CHOICES: Range[] = ['1m', '3m', '6m', 'max']

/** What a card costs, sold for on average lately, and cost on each day we know of. */
export function CardPrice({ cardId }: { cardId: string }) {
  const [prices, setPrices] = useState<CardPrices | null>()
  const [range, setRange] = useState<Range>('3m')
  useEffect(() => {
    let current = true
    readCardPrices(cardId).then(
      (found) => current && setPrices(found),
      () => current && setPrices(null),
    )
    return () => {
      current = false
    }
  }, [cardId])

  if (prices === undefined) {
    return (
      <p className="mt-4 text-sm text-muted">
        <Spinner label="Loading prices..." />
      </p>
    )
  }
  if (!prices) return <p className="mt-4 text-sm text-muted">The price could not be loaded.</p>
  if (!prices.price) return <p className="mt-4 text-sm text-muted">Cardmarket has no price for this card.</p>

  const { price, week, month } = prices
  const history = prices.history.slice(-((RANGES[range].days ?? Infinity) + 1))
  const [first, last] = [history[0]!, history.at(-1)!]
  const averages = [
    ['7 days', week],
    ['30 days', month],
  ].filter((a): a is [string, number] => a[1] !== null)
  return (
    <section className="enter mt-4 border-t border-border pt-3">
      <h3 className="text-sm text-muted">{price.from ? 'Price from' : 'Price'}</h3>
      <p className="text-3xl font-semibold tracking-tight">{euros(price.amount)}</p>
      {history.length > 1 && (
        <p className="mt-0.5 text-sm">
          <span className={`font-medium ${tone(last.value - first.value)}`}>
            {last.value === first.value ? 'No change' : `${last.value > first.value ? '▲' : '▼'} ${percent(last.value / first.value - 1)}`}
          </span>{' '}
          <span className="text-muted">{periodOf(range, history)}</span>
        </p>
      )}
      {averages.length > 0 && (
        <p className="mt-0.5 text-sm text-muted">
          Sold on average for{' '}
          {averages.map(([time, amount], i) => (
            <span key={time}>
              {i > 0 && ', '}
              <span className="text-ink">{euros(amount)}</span> in {time}
            </span>
          ))}
        </p>
      )}
      {prices.history.length > 31 && (
        <div role="group" aria-label="Time" className="mt-3 flex gap-1.5">
          {CHOICES.map((key) => (
            <button key={key} type="button" className="pill flex-1 justify-center" aria-pressed={key === range} onClick={() => setRange(key)}>
              {RANGES[key].label}
            </button>
          ))}
        </div>
      )}
      {history.length > 1 ? (
        <ValueChart key={range} history={history} label="Price" />
      ) : (
        <p className="mt-2 text-sm text-muted">The chart starts tomorrow: this card’s price is recorded daily from today.</p>
      )}
    </section>
  )
}
