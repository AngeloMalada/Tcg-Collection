'use client'

import Link from 'next/link'
import { useState, useTransition } from 'react'
import { deleteTrade } from '@/lib/actions'
import { CONDITIONS, LANGUAGES } from '@/lib/copies'
import { GAMES, type GameSlug } from '@/lib/games'
import { longDate } from '@/lib/portfolio'
import { tradeKind } from '@/lib/trade-draft'
import type { RecordedTrade, Trades as AllTrades } from '@/lib/types'
import { CardImage } from './card-sheet'
import { ActionLabel, actionButton, EmptyMessage, FoilBadge, GameBadge } from './controls'
import { Dialog } from './dialog'
import { tone } from './portfolio'
import { euros, signedEuros } from './price'
import { save } from './use-change'

/** Every trade and sale the user wrote down, with how it turned out. */
export function Trades({ slug, trades, totals }: { slug: GameSlug } & AllTrades) {
  const [openId, setOpenId] = useState<number>()
  const open = trades.find((t) => t.id === openId)
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Trades and sales</h1>
        <div>
          <Link href={`/app/${slug}/collection/trades/new`} className={`px-4 ${actionButton(true)}`}>
            <ActionLabel icon="add">Record</ActionLabel>
          </Link>
        </div>
      </div>
      {trades.length === 0 ? (
        <EmptyMessage title="No trades yet">
          Write down what you traded, sold or bought. Your collection changes along, and you see how much you gained or lost with each one,
          on that day and at today’s prices.
        </EmptyMessage>
      ) : (
        <>
          <div className="panel mt-2.5 text-center">
            <dl className="grid grid-cols-2 divide-x divide-border py-3">
              <Total label="At the time" amount={totals.then} />
              <Total label="At today’s prices" amount={totals.now} />
            </dl>
            {totals.realised !== null && (
              <p className="border-t border-border px-3 py-2.5 text-sm">
                <span className={`font-medium ${tone(totals.realised)}`}>{signedEuros(totals.realised)}</span>{' '}
                <span className="text-muted">over what you had paid for the cards you gave away</span>
              </p>
            )}
          </div>
          <ul className="mt-2.5 grid grid-cols-1 gap-2 lg:grid-cols-2">
            {trades.map((trade) => (
              <li key={trade.id} className="panel relative px-3.5 py-3 transition-colors hover:border-muted">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <button
                      type="button"
                      className="block max-w-full truncate text-left text-sm font-semibold after:absolute after:inset-0 after:rounded-lg"
                      onClick={() => setOpenId(trade.id)}
                    >
                      {titleOf(trade)}
                    </button>
                    <p className="mono mt-0.5">{longDate(trade.day)}</p>
                  </div>
                  <p className="shrink-0 text-right font-mono text-sm font-medium">
                    <span className={tone(trade.now.result)}>{signedEuros(trade.now.result)}</span>
                    <span className="block text-xs font-normal text-muted">then {signedEuros(trade.then.result)}</span>
                  </p>
                </div>
                <Side label={trade.received.length === 0 ? 'Sold' : 'Gave'} cards={trade.given} money={trade.moneyOut} />
                <Side label="Got" cards={trade.received} money={trade.moneyIn} />
              </li>
            ))}
          </ul>
        </>
      )}
      {open && <TradeSheet slug={slug} trade={open} onClose={() => setOpenId(undefined)} />}
    </>
  )
}

const titleOf = (trade: RecordedTrade) => {
  const kind = tradeKind(trade)
  return trade.partner ? `${kind} ${kind === 'Sale' ? 'to' : kind === 'Purchase' ? 'from' : 'with'} ${trade.partner}` : kind
}

function Total({ label, amount }: { label: string; amount: number }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-0.5 font-mono text-xl font-semibold ${tone(amount)}`}>{signedEuros(amount)}</dd>
    </div>
  )
}

type Cards = RecordedTrade['given']

function Side({ label, cards, money }: { label: string; cards: Cards; money: number }) {
  if (cards.length === 0 && money === 0) return null
  return (
    <p className="mt-1.5 truncate text-sm">
      <span className="text-muted">{label} </span>
      {[money > 0 && euros(money), ...cards.map((c) => `${c.quantity}× ${c.name}`)].filter(Boolean).join(', ')}
    </p>
  )
}

/** Everything about one trade: each card with its price then and now. */
function TradeSheet({ slug, trade, onClose }: { slug: GameSlug; trade: RecordedTrade; onClose: () => void }) {
  const [deleting, setDeleting] = useState(false)
  const [busy, startSaving] = useTransition()
  const [closed, setClosed] = useState(false)
  const remove = (undo: boolean) =>
    startSaving(async () => {
      if (await save(deleteTrade(trade.id, undo))) setClosed(true)
    })
  const row = (label: string, then: number, now: number, colored = false) => (
    <tr>
      <th scope="row" className="py-1.5 text-left font-normal">
        {label}
      </th>
      <td className={`text-right font-mono ${colored ? tone(then) : ''}`}>{colored ? signedEuros(then) : euros(then)}</td>
      <td className={`text-right font-mono ${colored ? tone(now) : ''}`}>{colored ? signedEuros(now) : euros(now)}</td>
    </tr>
  )
  const { then, now, moneyIn, moneyOut } = trade
  return (
    <Dialog title={titleOf(trade)} closed={closed} onClose={onClose}>
      <p className="-mt-2 text-sm text-muted">{longDate(trade.day)}</p>
      <table className="mt-3 w-full text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <td />
            <th scope="col" className="w-28 text-right font-normal">
              On that day
            </th>
            <th scope="col" className="w-28 text-right font-normal">
              Today
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {trade.received.length > 0 && row('Cards you got', then.got, now.got)}
          {moneyIn > 0 && row('Money you got', moneyIn, moneyIn)}
          {trade.given.length > 0 && row('Cards you gave', then.gave, now.gave)}
          {moneyOut > 0 && row('Money you gave', moneyOut, moneyOut)}
          {row(now.result < 0 ? 'Loss' : 'Profit', then.result, now.result, true)}
        </tbody>
      </table>
      {trade.realised !== null && (
        <p className="mt-2 text-sm">
          <span className={`font-medium ${tone(trade.realised)}`}>{signedEuros(trade.realised)}</span>{' '}
          <span className="text-muted">over what you had paid for the cards you gave</span>
        </p>
      )}
      {trade.unpriced > 0 && (
        <p className="mt-2 text-sm text-muted">
          {trade.unpriced} {trade.unpriced === 1 ? 'card had' : 'cards had'} no known price and {trade.unpriced === 1 ? 'counts' : 'count'} as nothing on that day.
        </p>
      )}
      {trade.note && <p className="mt-3 rounded-lg bg-raised px-3 py-2 text-sm whitespace-pre-line">{trade.note}</p>}
      <CardsOf title="You gave" slug={slug} cards={trade.given} />
      <CardsOf title="You got" slug={slug} cards={trade.received} />
      {deleting ? (
        <div className="mt-5 grid gap-2">
          <p className="text-sm">Delete this record? Your collection can go back to how it was before, or stay as it is now.</p>
          <button type="button" className={actionButton()} disabled={busy} onClick={() => remove(true)}>
            Delete and put the cards back
          </button>
          <button type="button" className={actionButton()} disabled={busy} onClick={() => remove(false)}>
            Delete only the record
          </button>
          <button type="button" className={actionButton()} disabled={busy} onClick={() => setDeleting(false)}>
            Keep it
          </button>
        </div>
      ) : (
        <button type="button" className="mt-4 h-10 w-full text-sm text-danger" onClick={() => setDeleting(true)}>
          Delete…
        </button>
      )}
    </Dialog>
  )
}

function CardsOf({ slug, title, cards }: { slug: GameSlug; title: string; cards: Cards }) {
  if (cards.length === 0) return null
  const price = (amount: number | null) => (amount === null ? '?' : euros(amount))
  return (
    <section className="mt-4">
      <h3 className="mono font-semibold uppercase text-accent">{title}</h3>
      <ul className="mt-1 divide-y divide-border">
        {cards.map((card, i) => (
          <li key={i} className="flex items-center gap-2.5 py-1.5">
            <CardImage src={card.imageUrl} className="w-8 rounded" fallback={<GameBadge game={GAMES[slug].game} />} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-1.5 text-sm">
                <span className="truncate">
                  {card.quantity}× {card.name}
                </span>
                {card.foil && <FoilBadge game={GAMES[slug].game} />}
              </p>
              <p className="text-xs text-muted">
                {CONDITIONS[card.condition]} · {LANGUAGES[card.language]}
              </p>
            </div>
            <span className="shrink-0 font-mono text-xs" aria-label={`${price(card.price)} each then, ${price(card.now)} now`}>
              {price(card.price)} → {price(card.now)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
