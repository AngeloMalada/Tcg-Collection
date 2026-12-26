'use client'

import { type FormEvent, useEffect, useState, useTransition } from 'react'
import { readCopies, recordTrade } from '@/lib/actions'
import { CONDITIONS, type CopyKind, LANGUAGES } from '@/lib/copies'
import { GAMES, type GameSlug } from '@/lib/games'
import { draftBalance, draftCard, type DraftCard, takeTrade, tradeKind } from '@/lib/trade-draft'
import type { Printing } from '@/lib/types'
import { NameSearch, PrintingOption, usePrintings } from './add-card'
import { ConditionOptions, LanguageOptions } from './card-copies'
import { CardImage } from './card-sheet'
import { ActionLabel, actionButton, GameBadge, Spinner, Stepper } from './controls'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { tone } from './portfolio'
import { euros, signedEuros } from './price'
import { BackBar } from './set-cards'
import { save } from './use-change'

type Side = 'given' | 'received'
/** [id] tells apart two entries of the same card. */
type Entry = DraftCard & { id: string }
/** What the user has of a card, for the cards they give. */
type Kind = Pick<CopyKind, 'foil' | 'condition' | 'language'> & { quantity: number }

const entry = (card: DraftCard): Entry => ({ ...card, id: crypto.randomUUID() })
const today = () => new Date().toLocaleDateString('en-CA') // as in 2026-12-31, where the user is
const amount = (text: string) => Math.max(0, Number(text.replace(',', '.')) || 0)

/** Writes down a trade, a sale or a purchase. */
export function TradeForm({ slug }: { slug: GameSlug }) {
  const { game } = GAMES[slug]
  const [partner, setPartner] = useState('')
  const [day, setDay] = useState('')
  const [note, setNote] = useState('')
  const [sides, setSides] = useState<Record<Side, Entry[]>>({ given: [], received: [] })
  const [moneyIn, setMoneyIn] = useState('')
  const [moneyOut, setMoneyOut] = useState('')
  const [adding, setAdding] = useState<Side>()
  const [busy, startSaving] = useTransition()

  useEffect(() => {
    setDay(today())
    const draft = takeTrade()
    if (!draft) return
    setPartner(draft.partner ?? '')
    setSides({ given: draft.given.map(entry), received: draft.received.map(entry) })
  }, [])

  const change = (side: Side, id: string, next: Partial<Entry> | null) =>
    setSides((all) => ({ ...all, [side]: all[side].flatMap((e) => (e.id !== id ? [e] : next ? [{ ...e, ...next }] : [])) }))
  const { given, received } = sides
  const { gave, got, result } = draftBalance(given, received, amount(moneyIn), amount(moneyOut))
  const unpriced = [...given, ...received].some((c) => c.foil || c.price === null)
  const isEmpty = given.length + received.length === 0
  const kind = tradeKind(sides).toLowerCase()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const plain = (cards: Entry[]) => cards.map(({ cardId, foil, condition, language, quantity }) => ({ cardId, foil, condition, language, quantity }))
    const trade = { game, partner, note, day, given: plain(given), received: plain(received), moneyIn: amount(moneyIn), moneyOut: amount(moneyOut) }
    startSaving(async () => void (await save(recordTrade(trade, slug))))
  }
  const side = (key: Side, title: string, money: string, setMoney: (text: string) => void, moneyLabel: string) => (
    <section className="panel px-3.5 py-3">
      <h2 className="flex items-center justify-between gap-3 text-sm font-semibold">
        {title}
        <button type="button" className="pill" onClick={() => setAdding(key)}>
          <Icon name="add" className="size-4" />
          Add card
        </button>
      </h2>
      {sides[key].length > 0 && (
        <ul className="mt-2 divide-y divide-border">
          {sides[key].map((card) => (
            <Row key={card.id} slug={slug} card={card} isGiven={key === 'given'} onChange={(next) => change(key, card.id, next)} />
          ))}
        </ul>
      )}
      <label className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3 text-sm">
        {moneyLabel}
        <input inputMode="decimal" className="field w-28 text-right font-mono" placeholder="0.00" value={money} onChange={(e) => setMoney(e.target.value)} />
      </label>
    </section>
  )
  return (
    <form onSubmit={submit}>
      <BackBar href={`/app/${slug}/collection/trades`} title="Record a trade or sale" />
      <p className="mb-3 text-sm text-muted">
        Cards you give leave your collection, and those you get are added to it. For a sale, enter only the money you got.
      </p>
      <div className="grid gap-3 lg:grid-cols-2">
        {side('given', 'You give', moneyOut, setMoneyOut, 'Money you give, in €')}
        {side('received', 'You get', moneyIn, setMoneyIn, 'Money you get, in €')}
      </div>
      <dl className="panel mt-3 grid grid-cols-3 divide-x divide-border py-3 text-center text-sm" aria-live="polite">
        <div>
          <dt className="text-xs text-muted">You give</dt>
          <dd className="font-mono font-semibold">{euros(gave + amount(moneyOut))}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">You get</dt>
          <dd className="font-mono font-semibold">{euros(got + amount(moneyIn))}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">{result < 0 ? 'Loss' : 'Profit'}</dt>
          <dd className={`font-mono font-semibold ${tone(result)}`}>{signedEuros(result)}</dd>
        </div>
      </dl>
      {unpriced && <p className="mt-1.5 text-xs text-muted">Foil cards and those without a price are not in these sums yet. Known prices are filled in when you save.</p>}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <label className="field-label">
          With whom
          <input className="field" maxLength={100} placeholder="Name, shop or event" value={partner} onChange={(e) => setPartner(e.target.value)} />
        </label>
        <label className="field-label">
          Date
          <input type="date" className="field" required max={today()} value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
        <label className="field-label col-span-2">
          Note
          <textarea rows={2} maxLength={1000} className="field h-auto py-2" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </div>
      <button className={`mt-4 ${actionButton(true)}`} disabled={busy || isEmpty || !day}>
        {busy ? <Spinner label="Saving…" /> : isEmpty ? 'Add at least one card' : `Save ${kind}`}
      </button>
      {adding && (
        <PickCard
          slug={slug}
          isGiven={adding === 'given'}
          onPick={(card) => {
            setSides((all) => ({ ...all, [adding]: [...all[adding], entry(card)] }))
            setAdding(undefined)
          }}
          onClose={() => setAdding(undefined)}
        />
      )}
    </form>
  )
}

const kindOf = ({ foil, condition, language }: Omit<Kind, 'quantity'>) => [foil, condition, language].join('|')

function Row(props: { slug: GameSlug; card: Entry; isGiven: boolean; onChange: (next: Partial<Entry> | null) => void }) {
  const { slug, card, isGiven, onChange } = props
  const { game } = GAMES[slug]
  const [kinds, setKinds] = useState<Kind[]>()
  // Only what the user has can be given: the first of it, unless it was said which.
  useEffect(() => {
    if (!isGiven) return
    let current = true
    readCopies(game, [card.cardId]).then(({ copies }) => {
      if (!current) return
      const groups = Map.groupBy(copies[card.cardId] ?? [], kindOf)
      const found = [...groups.values()].map((same) => ({ ...same[0]!, quantity: same.reduce((sum, g) => sum + g.quantity, 0) }))
      setKinds(found)
      const chosen = found.find((k) => kindOf(k) === kindOf(card)) ?? found.find((k) => k.foil === card.foil) ?? found[0]
      if (chosen) onChange({ foil: chosen.foil, condition: chosen.condition, language: chosen.language, quantity: Math.min(card.quantity, chosen.quantity) })
    }, console.error)
    return () => {
      current = false
    }
  }, [game, card.cardId, isGiven]) // what is chosen later must stay
  const most = isGiven ? kinds?.find((k) => kindOf(k) === kindOf(card))?.quantity : undefined
  const small = 'field h-8! w-auto! px-1.5! text-xs!'
  return (
    <li className="py-2.5">
      <div className="flex items-center gap-2.5">
        <CardImage src={card.imageUrl} className="w-9 rounded" fallback={<GameBadge game={game} />} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{card.name}</p>
          <p className="mono truncate">{card.detail}</p>
          <p className="font-mono text-xs">{card.foil ? '' : card.price === null ? 'No price' : euros(card.price)}</p>
        </div>
        <Stepper value={card.quantity} max={most} of={`${card.name} to ${isGiven ? 'give' : 'get'}`} primary={false} onStep={(delta) => onChange(card.quantity + delta > 0 ? { quantity: card.quantity + delta } : null)} />
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {!isGiven ? (
          <>
            <select aria-label="Condition" className={small} value={card.condition} onChange={(e) => onChange({ condition: e.target.value as Entry['condition'] })}>
              <ConditionOptions />
            </select>
            <select aria-label="Language" className={small} value={card.language} onChange={(e) => onChange({ language: e.target.value as Entry['language'] })}>
              <LanguageOptions />
            </select>
            {game === 'MTG' && (
              <button type="button" className="pill" aria-pressed={card.foil} onClick={() => onChange({ foil: !card.foil })}>
                Foil
              </button>
            )}
          </>
        ) : kinds?.length === 0 ? (
          <p className="text-xs text-danger">You have no copies of this version.</p>
        ) : (
          kinds && (
            <select
              aria-label="Which copies"
              className={small}
              value={kindOf(card)}
              onChange={(e) => {
                const { foil, condition, language, quantity } = kinds.find((k) => kindOf(k) === e.target.value)!
                onChange({ foil, condition, language, quantity: Math.min(card.quantity, quantity) })
              }}
            >
              {kinds.map((k) => (
                <option key={kindOf(k)} value={kindOf(k)}>
                  {[CONDITIONS[k.condition], LANGUAGES[k.language], k.foil && GAMES[slug].foil, `${k.quantity} owned`].filter(Boolean).join(' · ')}
                </option>
              ))}
            </select>
          )
        )}
      </div>
    </li>
  )
}

/** Finds one printing by name; of cards to give only those the user has. */
function PickCard(props: { slug: GameSlug; isGiven: boolean; onPick: (card: DraftCard) => void; onClose: () => void }) {
  const { slug, isGiven, onClose } = props
  const [name, setName] = useState<string>()
  return (
    <Dialog title={isGiven ? 'Card you give' : 'Card you get'} onClose={onClose}>
      {name ? (
        <>
          <button type="button" className="press -mt-1 mb-2 -ml-1.5 flex h-9 items-center gap-1.5 text-sm font-medium" onClick={() => setName(undefined)}>
            <Icon name="back" />
            {name}
          </button>
          <Versions {...props} name={name} />
        </>
      ) : (
        <NameSearch slug={slug} onPick={setName} />
      )}
    </Dialog>
  )
}

function Versions({ slug, isGiven, name, onPick }: { slug: GameSlug; isGiven: boolean; name: string; onPick: (card: DraftCard) => void }) {
  const printings = usePrintings(GAMES[slug].game, name)
  if (!printings) return <Spinner label="Finding versions..." />
  const shown = isGiven ? printings.filter((p) => p.owned > 0) : printings
  const pick = ({ card, setCode, price }: Printing) => onPick(draftCard(card, setCode, { price: price?.amount ?? null }))
  if (shown.length === 0) return <p className="py-2 text-sm text-muted">{isGiven ? 'No copies of this card were found in your collection.' : 'No versions of this card were found.'}</p>
  return (
    <ul className="grid grid-cols-1 gap-1.5">
      {shown.map((printing) => (
        <li key={printing.card.id} className="flex">
          <PrintingOption slug={slug} printing={printing} owned={printing.owned} onSelect={() => pick(printing)} />
        </li>
      ))}
    </ul>
  )
}
