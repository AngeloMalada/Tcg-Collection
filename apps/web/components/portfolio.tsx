'use client'

import { useRouter } from 'next/navigation'
import { type ReactNode, useState, useTransition } from 'react'
import { readAllByWorth } from '@/lib/actions'
import { GAMES, type GameSlug } from '@/lib/games'
import { periodOf, type Range, RANGES } from '@/lib/portfolio'
import type { CollectedCard, Portfolio as PortfolioData } from '@/lib/types'
import { CardRow } from './card-row'
import { CardSheet } from './card-sheet'
import { actionButton, EmptyMessage, Spinner } from './controls'
import { euros, signedEuros } from './price'
import { toast } from './toast'
import { ValueChart } from './value-chart'

export const tone = (amount: number) => (amount > 0 ? 'text-emerald' : amount < 0 ? 'text-danger' : 'text-muted')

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
export const percent = (share: number) => `${(Math.abs(share) * 100).toFixed(1)}%`

/** What the collection is worth, how that changed, and because of which cards. */
export function Portfolio(props: { slug: GameSlug; range: Range; portfolio: PortfolioData; alerts: ReactNode }) {
  const { slug, range, portfolio, alerts } = props
  const { change, gained, lost, profit } = portfolio
  /** All cards by worth, once asked for, as of the [portfolio] on the page. */
  const [all, setAll] = useState<{ of: PortfolioData; top: PortfolioData['top'] }>()
  const [loadingAll, startLoadingAll] = useTransition()
  const top = all?.of === portfolio ? all.top : portfolio.top
  const router = useRouter()
  const [loading, startLoading] = useTransition()
  const [chosen, setChosen] = useState(range)
  const [openId, setOpenId] = useState<string>()
  const open = [...gained, ...lost, ...top].find(({ card }) => card.id === openId)?.card

  const choose = (next: Range) => {
    setChosen(next)
    startLoading(() => router.replace(`/app/${slug}/value?range=${next}`, { scroll: false }))
  }
  const showAll = () =>
    startLoadingAll(async () => {
      const found = await readAllByWorth(GAMES[slug].game).catch(() => null)
      if (found) setAll({ of: portfolio, top: found })
      else toast('The other cards could not be loaded. Please try again.')
    })
  return (
    <>
      <div className="enter pt-2">
        {portfolio.copies === 0 && portfolio.history.length < 2 ? (
          <>
            <EmptyMessage title="No cards collected yet">Add cards to your collection to see what they are worth.</EmptyMessage>
            {alerts}
          </>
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
              <ValueChart key={range} history={portfolio.history} label="Value of the collection" />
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
            <Profit profit={profit} realised={portfolio.realised} />
            {alerts}
            <Cards title="Biggest risers" cards={gained} onOpen={setOpenId} detail={(c) => <Move {...c} />} />
            <Cards title="Biggest droppers" cards={lost} onOpen={setOpenId} detail={(c) => <Move {...c} />} />
            {profit && (
              <Cards
                title={`Profit and loss · ${profit.cards.length}`}
                cards={profit.cards}
                onOpen={setOpenId}
                each={(c) => `${euros(c.paid)} → ${euros(c.worth)}${c.copies < c.card.quantity ? ` for ${c.copies}` : ''}`}
                detail={(c) => <Move from={c.paid} to={c.worth} change={c.change} />}
              />
            )}
            <Cards
              title={`Worth the most · ${portfolio.different}`}
              cards={top}
              onOpen={setOpenId}
              detail={(c) => (c.card.price ? euros(c.worth) : <span className="text-muted">No price</span>)}
            />
            {top.length < portfolio.different && (
              <button type="button" className={`mt-3 ${actionButton()}`} disabled={loadingAll} onClick={showAll}>
                {loadingAll ? <Spinner label="Loading…" /> : `Show all ${portfolio.different.toLocaleString('en')}`}
              </button>
            )}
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

/** What the cards the user entered a purchase for brought them. */
function Profit({ profit, realised }: Pick<PortfolioData, 'profit' | 'realised'>) {
  return (
    <section className="panel mt-3 px-3 py-2.5 text-sm">
      <h2 className="flex items-center justify-between gap-3">
        Profit and loss
        {profit && (
          <span className={`font-mono font-medium ${tone(profit.change)}`}>
            {signedEuros(profit.change)}
            {profit.paid > 0 && ` (${percent(profit.change / profit.paid)})`}
          </span>
        )}
      </h2>
      <p className="text-xs text-muted">
        {profit
          ? `You paid ${euros(profit.paid)} for ${profit.copies} ${profit.copies === 1 ? 'copy' : 'copies'}, now worth ${euros(profit.worth)}`
          : 'Open a card you own and add what you paid for it.'}
      </p>
      {realised !== null && (
        <p className="mt-1.5 flex items-center justify-between gap-3 border-t border-border pt-1.5">
          <span>
            On cards traded and sold
            <span className="block text-xs text-muted">Over what you had paid for them</span>
          </span>
          <span className={`font-mono font-medium ${tone(realised)}`}>{signedEuros(realised)}</span>
        </p>
      )}
    </section>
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
  /** In place of the price of one copy. */
  each?: (card: T) => string
  onOpen: (id: string) => void
}) {
  if (props.cards.length === 0) return null
  return (
    <section className="mt-5">
      <h2 className="mono font-semibold uppercase text-accent">{props.title}</h2>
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
                    {props.each
                      ? props.each(entry)
                      : from !== undefined && to !== undefined
                        ? `${euros(from)} → ${euros(to)} each`
                        : card.foilQuantity > 0 && card.foilQuantity < card.quantity
                          ? `${card.foilQuantity} foil` // which have another price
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
