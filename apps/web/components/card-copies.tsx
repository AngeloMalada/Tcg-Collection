'use client'

import { type FormEvent, useContext, useEffect, useState, useTransition } from 'react'
import { changeCopies, moveCopies, readCopies } from '@/lib/actions'
import type { ShownCard } from '@/lib/cards'
import { CONDITIONS, type CopyKind, isSame, LANGUAGES, USUAL, usualCopies, withMore } from '@/lib/copies'
import type { Binder, CopyGroup } from '@/lib/types'
import { actionButton, FoilBadge, Stepper, Switch } from './controls'
import { Icon } from './icons'
import { Copies, noteChange, Reload, save } from './use-change'

type Place = Pick<Binder, 'id' | 'name'>
type Group = CopyGroup & { cardId: string }

const byId = (card: ShownCard) => (card.versions ?? [card]).filter((v) => v.quantity > 0 || v.id === card.id)

/**
 * The copies the user has of a card, by condition, language and binder. New ones are near mint and
 * English unless they say otherwise.
 */
export function CardCopies({ card }: { card: ShownCard }) {
  const count = useContext(Copies)
  const reload = useContext(Reload)
  const stays = count !== null
  const versions = byId(card)
  const ids = versions.map((v) => v.id).join('\n')
  const hasFoil = card.game === 'MTG' && !card.id.startsWith('custom:')
  // Until they are here, all copies look the usual kind.
  const [groups, setGroups] = useState<Group[]>(() => versions.flatMap((v) => usualCopies(v).map((g) => ({ ...g, cardId: v.id }))))
  const [binders, setBinders] = useState<Place[]>([])
  const [form, setForm] = useState<Group | 'new'>()
  const [busy, startSaving] = useTransition()

  const load = () =>
    readCopies(card.game, ids.split('\n')).then((found) => {
      setBinders(found.binders)
      return Object.entries(found.copies).flatMap(([cardId, of]) => of.map((g) => ({ ...g, cardId })))
    })
  useEffect(() => {
    let current = true
    load().then((found) => current && setGroups(found), console.error)
    return () => {
      current = false
    }
  }, [card.game, ids]) // the rest of the card does not matter

  const of = (cardId: string) => groups.filter((g) => g.cardId === cardId)
  const replace = (cardId: string, next: CopyGroup[]) =>
    setGroups((all) => {
      const at = all.findIndex((g) => g.cardId === cardId)
      const others = all.filter((g) => g.cardId !== cardId)
      return others.toSpliced(at < 0 ? others.length : at, 0, ...next.map((g) => ({ ...g, cardId })))
    })

  const step = async (cardId: string, kind: CopyKind, delta: number) => {
    const { foil, condition, language, binderId } = kind
    replace(cardId, withMore(of(cardId), kind, delta))
    if (await save(changeCopies(cardId, { foil, condition, language, binderId }, delta, stays))) {
      if (count) noteChange()
      count?.(cardId, delta, foil)
      await reload()
    } else setGroups(await load().catch(() => groups))
  }
  const move = (from: Group, to: CopyKind, quantity: number) =>
    startSaving(async () => {
      const { cardId, foil, condition, language, binderId } = from
      if (!(await save(moveCopies(cardId, { foil, condition, language, binderId }, to, quantity, stays)))) return
      noteChange()
      replace(cardId, withMore(withMore(of(cardId), from, -quantity), to, quantity).filter((g) => g.quantity > 0))
      setForm(undefined)
    })

  /** The usual kinds are always there to add to. */
  const rows = [
    ...[false, ...(hasFoil ? [true] : [])].map((foil): Group => groups.find((g) => g.cardId === card.id && isSame(g, { ...USUAL, foil })) ?? { ...USUAL, foil, quantity: 0, cardId: card.id }),
    ...groups.filter((g) => !(g.cardId === card.id && isSame(g, { ...USUAL, foil: g.foil })) || (g.foil && !hasFoil)),
  ]
  const total = groups.reduce((sum, g) => sum + g.quantity, 0)
  return (
    <section className="mt-4" aria-busy={busy}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-medium">
          Your copies <span className={`font-mono ${total > 0 ? 'text-emerald' : 'text-muted'}`}>{total}</span>
        </h3>
        {form === undefined && (
          <button type="button" className="pill" onClick={() => setForm('new')}>
            <Icon name="add" className="size-4" />
            Other condition or language
          </button>
        )}
      </div>
      {form === 'new' && (
        <KindForm
          binders={binders}
          hasFoil={hasFoil}
          busy={busy}
          onCancel={() => setForm(undefined)}
          onSave={(kind, quantity) =>
            startSaving(async () => {
              await step(card.id, kind, quantity)
              setForm(undefined)
            })
          }
        />
      )}
      <ul className="mt-2 grid gap-1.5">
        {rows.map((group) => {
          const { cardId, foil, condition, language, binderId, quantity } = group
          const binder = binders.find((b) => b.id === binderId)
          const version = versions.length > 1 && versions.find((v) => v.id === cardId)
          const name = [version && `#${version.collectorNumber}`, CONDITIONS[condition], LANGUAGES[language], foil && 'foil'].filter(Boolean).join(', ')
          const isEditing = typeof form === 'object' && form.cardId === cardId && isSame(form, group)
          return (
            <li
              key={[cardId, foil, condition, language, binderId].join('|')}
              className={`rounded-lg border bg-raised px-3 py-2 transition-colors ${quantity > 0 ? 'border-emerald/55' : 'border-border'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  disabled={quantity === 0}
                  aria-expanded={isEditing}
                  aria-label={quantity > 0 ? `Change ${name}` : name}
                  onClick={() => setForm(isEditing ? undefined : group)}
                >
                  <span className="flex items-center gap-1.5 text-sm font-medium">
                    <span className="truncate">
                      {CONDITIONS[condition]} · {LANGUAGES[language]}
                    </span>
                    {foil && <FoilBadge game={card.game} />}
                    {quantity > 0 && <Icon name="edit" className="size-3.5 text-muted" />}
                  </span>
                  <span className="block truncate text-xs text-muted">
                    {[version && `#${version.collectorNumber} ${version.rarity}`, binder ? `In ${binder.name}` : quantity > 0 ? 'In collection' : 'Not in collection'].filter(Boolean).join(' · ')}
                  </span>
                </button>
                <Stepper value={quantity} of={`${name} copies of ${card.name}`} onStep={(delta) => void step(cardId, group, delta)} />
              </div>
              {isEditing && (
                <KindForm
                  start={group}
                  most={quantity}
                  binders={binders}
                  hasFoil={hasFoil}
                  busy={busy}
                  onCancel={() => setForm(undefined)}
                  onSave={(kind, copies) => (isSame(kind, group) ? setForm(undefined) : move(group, kind, copies))}
                />
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

const options = (names: Record<string, string>) =>
  Object.entries(names).map(([key, name]) => (
    <option key={key} value={key}>
      {name}
    </option>
  ))

export const ConditionOptions = () => options(CONDITIONS)
export const LanguageOptions = () => options(LANGUAGES)

/** Describes copies: new ones, or [most] that the user has and [start] describes now. */
function KindForm(props: {
  start?: CopyKind
  most?: number
  binders: Place[]
  hasFoil: boolean
  busy: boolean
  onCancel: () => void
  onSave: (kind: CopyKind, quantity: number) => void
}) {
  const { start = USUAL, most, binders } = props
  const [foil, setFoil] = useState(start.foil)
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    props.onSave(
      {
        foil,
        condition: data.get('condition') as CopyKind['condition'],
        language: data.get('language') as CopyKind['language'],
        binderId: (data.get('binder') as string | null) || null,
      },
      Number(data.get('copies')),
    )
  }
  return (
    <form className="enter mt-2.5 mb-1 grid grid-cols-2 gap-3" onSubmit={submit}>
      <label className="field-label">
        Condition
        <select name="condition" className="field" defaultValue={start.condition}>
          <ConditionOptions />
        </select>
      </label>
      <label className="field-label">
        Language
        <select name="language" className="field" defaultValue={start.language}>
          <LanguageOptions />
        </select>
      </label>
      <label className="field-label">
        Copies
        <input name="copies" type="number" inputMode="numeric" min={1} max={most ?? 1000} required defaultValue={most ?? 1} className="field" />
      </label>
      {binders.length > 0 && (
        <label className="field-label">
          Binder or box
          <select name="binder" className="field" defaultValue={start.binderId ?? ''}>
            <option value="">None</option>
            {binders.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {props.hasFoil && (
        <div className="col-span-2">
          <Switch label="Foil" checked={foil} onChange={setFoil} />
        </div>
      )}
      <button type="button" className={actionButton()} onClick={props.onCancel}>
        Cancel
      </button>
      <button type="submit" className={actionButton(true)} disabled={props.busy}>
        {most === undefined ? 'Add' : 'Save'}
      </button>
    </form>
  )
}
