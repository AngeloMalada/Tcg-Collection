'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { GAMES, type GameSlug, isGameSlug } from '@/lib/games'
import { cards, countCards, totalPrice } from '@/lib/lists'
import { leaveDraft } from '@/lib/chat'
import { balanceOf, offerAsText } from '@/lib/trade'
import { draftCard, leaveTrade } from '@/lib/trade-draft'
import type { Friend, Trade, TradeCard } from '@/lib/types'
import { CardRow } from './card-row'
import { CardVersions } from './card-versions'
import { ActionLabel, actionButton, EmptyMessage, FoilBadge, Stepper } from './controls'
import { friendHref, RemoveFriend } from './friends'
import { ListRows } from './lists'
import { euros, Price } from './price'
import { BackBar } from './set-cards'

/** A friend: what the two could trade, and the lists the user may see. */
export function FriendView({ slug, friend, trade }: { slug: GameSlug; friend: Friend; trade: Trade }) {
  const { username, lists } = friend
  return (
    <>
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page">
          <BackBar href={`/app/${slug}/friends`} title={username} subtitle={<p className="mono">Friend</p>} />
        </div>
      </header>
      <main className="enter page pt-3 pb-28">
        <Link href={`${friendHref(slug, username)}/chat`} className={`mb-5 ${actionButton(true)}`}>
          <ActionLabel icon="chat">Message</ActionLabel>
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Possible trade</h2>
          <nav aria-label="Game" className="flex gap-1.5">
            {Object.keys(GAMES)
              .filter(isGameSlug)
              .map((key) => (
                <Link
                  key={key}
                  replace
                  href={friendHref(key, username)}
                  className="pill"
                  aria-current={key === slug ? 'page' : undefined}
                  aria-pressed={key === slug}
                >
                  {GAMES[key].name}
                </Link>
              ))}
          </nav>
        </div>
        {trade.give.length + trade.get.length === 0 ? (
          <EmptyMessage title="Nothing to trade right now">
            Cards show up here when {username} has a want list with cards you own, or a trade list with cards on your want lists. Their
            lists must be public or shared with you.
          </EmptyMessage>
        ) : (
          <TradeTable key={slug} slug={slug} name={username} trade={trade} />
        )}

        <h2 className="mt-8 text-lg font-semibold">Lists</h2>
        {lists.length === 0 ? (
          <p className="mt-1 text-sm text-muted">{username} has no public lists, and has shared none with you.</p>
        ) : (
          <ListRows lists={lists} detail={(list) => (list.public ? 'Public' : 'Shared with you')} badge />
        )}
        <RemoveFriend slug={slug} name={username} />
      </main>
    </>
  )
}

const keyOf = (card: TradeCard) => `${card.foil}|${card.cardId ?? card.cardName}`

/** Both sides of a trade, where the user chooses how many copies of each card change hands. */
function TradeTable({ slug, name, trade }: { slug: GameSlug; name: string; trade: Trade }) {
  /** By key, where it differs from what the server suggests. */
  const [chosen, setChosen] = useState<Record<string, number>>({})
  const router = useRouter()
  const [openCard, setOpenCard] = useState<string>()
  const side = (which: 'give' | 'get') =>
    trade[which].map((card) => {
      const key = `${which}|${keyOf(card)}`
      return { ...card, key, max: card.quantity, quantity: chosen[key] ?? card.suggested }
    })
  const [give, get] = [side('give'), side('get')]
  const totals = { give: totalPrice(give), get: totalPrice(get) }
  const unpriced = totals.give.unpriced + totals.get.unpriced

  const column = (title: string, rows: typeof give, none: string) => (
    <section>
      <h3 className="mono mt-5 flex justify-between font-semibold uppercase text-accent">
        {title}
        <span>{cards(countCards(rows))}</span>
      </h3>
      {rows.length === 0 && <p className="mt-2 text-sm text-muted">{none}</p>}
      <ul className="mt-2.5 grid grid-cols-1 gap-2">
        {rows.map((card) => (
          <CardRow
            key={card.key}
            game={GAMES[slug].game}
            name={card.cardName}
            imageUrl={card.card?.imageUrl}
            accent={card.quantity > 0 ? 'var(--emerald)' : undefined}
            onOpen={() => setOpenCard(card.cardName)}
            details={
              <>
                <p className="mono flex gap-1.5">
                  <span className="truncate">{card.card ? `${card.card.setCode} ${card.card.collectorNumber} · ${card.card.rarity}` : 'Any version'}</span>
                  {card.foil && <FoilBadge game={GAMES[slug].game} />}
                </p>
                <p className="mono truncate">
                  <Price price={card.price} />
                  {!card.listed && ' · not on a trade list'}
                </p>
              </>
            }
          >
            <Stepper
              value={card.quantity}
              max={card.max}
              of={`Copies of ${card.cardName}`}
              primary={false}
              onStep={(delta) => setChosen((c) => ({ ...c, [card.key]: card.quantity + delta }))}
            />
          </CardRow>
        ))}
      </ul>
    </section>
  )

  return (
    <>
      <div className="panel mt-3 grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-3.5" aria-live="polite">
        <Total label="You give" amount={totals.give.amount} />
        <Total label="You get" amount={totals.get.amount} />
        <p className="col-span-2 border-t border-border pt-3 text-sm">
          <span className="font-semibold">{balanceOf(totals.give.amount, totals.get.amount, name)}</span>
          {unpriced > 0 && <span className="text-muted"> {cards(unpriced)} without a known price {unpriced === 1 ? 'is' : 'are'} not counted.</span>}
        </p>
      </div>
      <div className="lg:grid lg:grid-cols-2 lg:gap-4">
        {column(`${name} wants`, give, `You have nothing from the want lists of ${name} you can see.`)}
        {column(`${name} offers`, get, `Nothing on the trade lists of ${name} you can see is on your want lists.`)}
      </div>
      <p className="mt-3 text-sm text-muted">Set how many copies of each card change hands. Your collection stays as it is until you record the trade. Cards in any version are left out of the record, as you choose which one it was there.</p>
      <button
        type="button"
        className={`mt-3 ${actionButton()}`}
        disabled={countCards(give) + countCards(get) === 0}
        onClick={() => {
          leaveDraft(name, offerAsText(give, get, { give: totals.give.amount, get: totals.get.amount }))
          router.push(`${friendHref(slug, name)}/chat`)
        }}
      >
        <ActionLabel icon="chat">Write as a message</ActionLabel>
      </button>
      <button
        type="button"
        className={`mt-2 ${actionButton()}`}
        disabled={countCards(give) + countCards(get) === 0}
        onClick={() => {
          const chosen = (cards: typeof give) =>
            cards.flatMap(({ card, foil, quantity, price }) =>
              card && quantity > 0 ? [draftCard(card, card.setCode, { foil, quantity, price: price?.amount ?? null })] : [],
            )
          leaveTrade({ partner: name, given: chosen(give), received: chosen(get) })
          router.push(`/app/${slug}/collection/trades/new`)
        }}
      >
        <ActionLabel icon="check">Record this trade</ActionLabel>
      </button>
      {openCard && <CardVersions game={GAMES[slug].game} name={openCard} signedIn onClose={() => setOpenCard(undefined)} />}
    </>
  )
}

function Total({ label, amount }: { label: string; amount: number }) {
  return (
    <div>
      <p className="text-sm text-muted">{label}</p>
      <p className="font-mono text-xl font-semibold">{euros(amount)}</p>
    </div>
  )
}
