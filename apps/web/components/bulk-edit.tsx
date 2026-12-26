'use client'

import { useState, useTransition } from 'react'
import { changeMany, undoChange } from '@/lib/actions'
import { CONDITIONS, type Condition, type Language, LANGUAGES } from '@/lib/copies'
import type { Binder, BulkAction } from '@/lib/types'
import { actionButton, Menu, Spinner } from './controls'
import { Icon } from './icons'
import { toast } from './toast'
import { save } from './use-change'

type Place = Pick<Binder, 'id' | 'name'>
const count = (n: number) => `${n.toLocaleString('en')} ${n === 1 ? 'card' : 'cards'}`

/** Changes many cards at once, and can take the last change back. */
export function useBulkEdit(onDone: () => void) {
  const [busy, startSaving] = useTransition()
  /** What was done last, while it can be undone. */
  const [last, setLast] = useState<string>()
  const undo = () =>
    startSaving(async () => {
      if (!(await save(undoChange()))) return
      setLast(undefined)
      toast('Undone.')
    })
  const change = (ids: string[], action: BulkAction, done: string) =>
    startSaving(async () => {
      if (!(await save(changeMany(ids, action)))) return
      setLast(done)
      toast(done, { label: 'Undo', run: undo })
      onDone()
    })
  return { busy, last, undo, change }
}

/** Above the cards while some are being chosen: what to do with them. */
export function BulkBar(props: {
  /** The ids of the chosen cards; [shown] is how many entries on the screen those are. */
  ids: string[]
  shown: number
  all: number
  binders: Place[]
  /** The binder that cards are being chosen for. */
  into?: Place
  edit: ReturnType<typeof useBulkEdit>
  onAll: () => void
  onClose: () => void
}) {
  const { ids, shown, binders, into, edit } = props
  const disabled = ids.length === 0 || edit.busy
  const pill = 'pill disabled:opacity-40'
  const choose = <K extends string>(label: string, names: Record<K, string>, onSelect: (key: K) => void) => (
    <Menu
      label={label}
      className={pill}
      disabled={disabled}
      items={(Object.keys(names) as K[]).map((key) => ({ key, label: names[key], onSelect: () => onSelect(key) }))}
    >
      {label}
      <Icon name="down" className="size-3.5" />
    </Menu>
  )
  const isAll = shown === props.all
  return (
    <div role="toolbar" aria-label="Change the chosen cards" className="panel enter sticky top-[58px] z-10 mb-2.5 px-3 py-2.5 shadow-lg">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Stop choosing" className="press -ml-1.5 p-1.5 text-dim" onClick={props.onClose}>
          <Icon name="close" />
        </button>
        <p className="min-w-0 flex-1 truncate text-sm font-semibold" aria-live="polite">
          {shown > 0 ? `${count(shown)} chosen` : into ? `Choose cards for ${into.name}` : 'Choose cards'}
        </p>
        {edit.busy && <Spinner />}
        <button type="button" className="pill" onClick={props.onAll}>
          {isAll ? 'None' : `All ${props.all.toLocaleString('en')}`}
        </button>
      </div>
      {into ? (
        <button
          type="button"
          className={`mt-2 ${actionButton(true)}`}
          disabled={disabled}
          onClick={() => edit.change(ids, { type: 'binder', binderId: into.id }, `Put ${count(shown)} in ${into.name}.`)}
        >
          Put in {into.name}
        </button>
      ) : (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {choose('Condition', CONDITIONS, (condition: Condition) =>
            edit.change(ids, { type: 'condition', condition }, `${count(shown)} set to ${CONDITIONS[condition].toLowerCase()}.`),
          )}
          {choose('Language', LANGUAGES, (language: Language) =>
            edit.change(ids, { type: 'language', language }, `${count(shown)} set to ${LANGUAGES[language]}.`),
          )}
          <Menu
            label="Binder"
            className={pill}
            disabled={disabled}
            items={[
              ...binders.map(({ id, name }) => ({
                key: id,
                label: name,
                onSelect: () => edit.change(ids, { type: 'binder', binderId: id }, `Put ${count(shown)} in ${name}.`),
              })),
              { key: '', label: 'In no binder', onSelect: () => edit.change(ids, { type: 'binder', binderId: null }, `Took ${count(shown)} out of binders.`) },
            ]}
          >
            Binder
            <Icon name="down" className="size-3.5" />
          </Menu>
          <button
            type="button"
            className={pill}
            disabled={disabled}
            onClick={() => edit.change(ids, { type: 'add', copies: 1 }, `Added a copy of ${count(shown)}.`)}
          >
            Add a copy
          </button>
          <button
            type="button"
            className={`text-danger! ${pill}`}
            disabled={disabled}
            onClick={() => edit.change(ids, { type: 'remove' }, `Removed ${count(shown)} from your collection.`)}
          >
            Remove
          </button>
        </div>
      )}
    </div>
  )
}

/** Stays on the screen after a change of many cards, for those who miss the message. */
export function UndoLast({ edit }: { edit: ReturnType<typeof useBulkEdit> }) {
  if (!edit.last) return null
  return (
    <p className="panel mb-2.5 flex items-center justify-between gap-3 px-3.5 py-2 text-sm">
      <span className="min-w-0">{edit.last}</span>
      <button type="button" className="pill" disabled={edit.busy} onClick={edit.undo}>
        <Icon name="undo" className="size-4" />
        Undo
      </button>
    </p>
  )
}
