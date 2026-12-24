'use client'

import { useEffect, useState, useTransition } from 'react'
import { createList, deleteList, findPeople, type ListSettings, sharedWith, updateList } from '@/lib/actions'
import { GAMES, type GameSlug } from '@/lib/games'
import { cards, LIST_TYPES } from '@/lib/lists'
import type { ListSummary, ListType } from '@/lib/types'
import { actionButton, SearchBar, Spinner } from './controls'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { save } from './use-change'

const MAX_NAME = 60 // the API's limit too

/** Makes a new list, or changes or deletes an existing one. */
export function ListForm(props: {
  slug: GameSlug
  list?: Pick<ListSummary, 'id' | 'name' | 'type' | 'public'>
  /** The tournament deck a new list is made from: its cards, and the copies the user lacks. */
  deck?: { id: string; name: string; cards: number; missing: number }
  onClose: () => void
}) {
  const { slug, list, deck, onClose } = props
  const { game } = GAMES[slug]
  const [settings, setSettings] = useState<ListSettings>(
    list ? { name: list.name, type: list.type, public: list.public } : { name: deck?.name.slice(0, MAX_NAME) ?? '', type: 'WANT', public: false },
  )
  /** Undefined until it is known; the list cannot be saved before that. */
  const [people, setPeople] = useState<string[] | null | undefined>(list ? undefined : [])
  const [missingOnly, setMissingOnly] = useState(false)
  const count = deck && (missingOnly ? deck.missing : deck.cards)
  const [deleting, setDeleting] = useState(false)
  const [busy, startSaving] = useTransition()
  const [saved, setSaved] = useState(false)

  const id = list?.id
  useEffect(() => {
    if (id) sharedWith(id).then(setPeople, () => setPeople(null))
  }, [id])

  const submit = () =>
    startSaving(async () => {
      if (!people) return
      const saving = id
        ? updateList(id, settings, people)
        : createList(game, settings, people, deck && { id: deck.id, missingOnly })
      if (await save(saving)) setSaved(true)
    })

  return (
    <Dialog title={list ? 'Edit list' : deck ? 'New list from deck' : 'New list'} closed={saved} onClose={onClose}>
      <form
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label className="field-label">
          Name
          <input
            className="field"
            value={settings.name}
            onChange={(e) => setSettings({ ...settings, name: e.target.value })}
            placeholder="Cards for my next deck"
            maxLength={MAX_NAME}
            required
            autoFocus={!list && !deck}
          />
        </label>
        {deck && (
          <Choice<'all' | 'missing'>
            label="Which cards?"
            value={missingOnly ? 'missing' : 'all'}
            onChange={(value) => setMissingOnly(value === 'missing')}
            options={[
              ['all', 'Whole deck', `All ${cards(deck.cards)}, with the extra and side deck`],
              [
                'missing',
                'Only missing cards',
                deck.missing > 0 ? `The ${cards(deck.missing)} you do not own yet. Cards you add to your collection leave the list by themselves.` : 'You own every card of this deck',
              ],
            ]}
          />
        )}
        <Choice<ListType>
          label="What is it for?"
          value={settings.type}
          onChange={(type) => setSettings({ ...settings, type })}
          options={Object.entries(LIST_TYPES).map(([key, { name, explanation }]) => [
            key as ListType,
            name,
            explanation,
          ])}
        />
        <Choice<'private' | 'public'>
          label="Who can see it?"
          value={settings.public ? 'public' : 'private'}
          onChange={(value) => setSettings({ ...settings, public: value === 'public' })}
          options={[
            ['private', 'Private', 'Only you and the people you choose'],
            ['public', 'Public', 'Everyone with the link, also without an account'],
          ]}
        />
        {!settings.public &&
          (people ? (
            <PeoplePicker chosen={people} onChange={setPeople} />
          ) : people === null ? (
            <p className="text-sm text-danger">The people you share it with could not be loaded. Please try again.</p>
          ) : (
            <Spinner label="Loading who you share it with..." />
          ))}
        <button className={actionButton(true)} disabled={busy || !people || !settings.name.trim() || count === 0}>
          {busy ? 'Saving…' : list ? 'Save' : count ? `Create list with ${cards(count)}` : 'Create list'}
        </button>
        {id &&
          (deleting ? (
            <div className="grid gap-2">
              <p className="text-sm">Delete this list with all cards on it? Your collection stays as it is.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={actionButton()} onClick={() => setDeleting(false)}>
                  Keep it
                </button>
                <button
                  type="button"
                  className={`text-danger ${actionButton()}`}
                  disabled={busy}
                  onClick={() => startSaving(async () => void (await save(deleteList(id, slug))))}
                >
                  Delete list
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="h-10 text-sm text-danger" onClick={() => setDeleting(true)}>
              Delete list…
            </button>
          ))}
      </form>
    </Dialog>
  )
}

function Choice<T extends string>(props: {
  label: string
  value: T
  onChange: (value: T) => void
  options: [value: T, name: string, explanation: string][]
}) {
  return (
    <div role="radiogroup" aria-label={props.label}>
      <p className="text-sm font-medium">{props.label}</p>
      <div className="mt-1.5 flex gap-2">
        {props.options.map(([value, name]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={value === props.value}
            className="press h-10 flex-1 rounded-lg border border-border text-sm text-dim aria-checked:border-ink aria-checked:bg-raised aria-checked:font-semibold aria-checked:text-ink"
            onClick={() => props.onChange(value)}
          >
            {name}
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-sm text-muted">{props.options.find(([value]) => value === props.value)![2]}</p>
    </div>
  )
}

/** Chooses other users by name. */
function PeoplePicker({ chosen, onChange }: { chosen: string[]; onChange: (people: string[]) => void }) {
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<string[] | null>()
  const wanted = query.trim()
  useEffect(() => {
    let current = true
    const timer = setTimeout(
      () => {
        findPeople(wanted).then(
          (people) => current && setFound(people),
          () => current && setFound(null),
        )
      },
      wanted ? 250 : 0,
    )
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [wanted])
  const toggle = (name: string) =>
    onChange(chosen.includes(name) ? chosen.filter((n) => n !== name) : [...chosen, name])

  return (
    <div role="group" aria-label="Share with">
      <p className="mb-1.5 text-sm font-medium">Share with</p>
      {chosen.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-1.5">
          {chosen.map((name) => (
            <li key={name}>
              <button
                type="button"
                className="pill"
                aria-label={`Stop sharing with ${name}`}
                onClick={() => toggle(name)}
              >
                {name}
                <Icon name="close" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <SearchBar value={query} onChange={setQuery} placeholder="Find people by username..." />
      <div className="mt-1.5 h-44 overflow-y-auto">
        {found === undefined ? (
          <Spinner />
        ) : !found?.length ? (
          <p className="py-2 text-sm text-muted">
            {found === null
              ? 'People could not be loaded. Please try again.'
              : wanted
                ? `Nobody is called “${wanted}”.`
                : 'Nobody else is here yet.'}
          </p>
        ) : (
          found.map((name) => (
            <button
              key={name}
              type="button"
              role="checkbox"
              aria-checked={chosen.includes(name)}
              className="flex h-11 w-full items-center justify-between rounded-md px-2 text-left text-sm hover:bg-raised"
              onClick={() => toggle(name)}
            >
              {name}
              {chosen.includes(name) && <Icon name="check" className="size-4 text-emerald" />}
            </button>
          ))
        )}
      </div>
    </div>
  )
}
