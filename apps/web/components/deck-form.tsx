'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useState, useTransition } from 'react'
import { createDeck, deleteDeck, updateDeck } from '@/lib/actions'
import { GAMES, type GameSlug } from '@/lib/games'
import type { BuiltDeck, DeckFormat } from '@/lib/types'
import { ActionLabel, actionButton, Spinner, Switch } from './controls'
import { Dialog } from './dialog'
import { toast } from './toast'
import { save } from './use-change'

const MAX_NAME = 80 // the API's limit too

/** The API's formats for those of TopDeck.gg that have another name there. */
const FORMAT_OF: Record<string, string> = { edh: 'commander', standard: 'standard', pioneer: 'pioneer', modern: 'modern', legacy: 'legacy', vintage: 'vintage', pauper: 'pauper' }

/** "Unknown: X, Y and 3 more" for the lines of a decklist that no card matches. */
function tellUnknown(unknown: string[]) {
  if (unknown.length === 0) return
  const named = unknown.slice(0, 3).join(', ')
  toast(`Left out, as no card is called that: ${named}${unknown.length > 3 ? ` and ${unknown.length - 3} more` : ''}.`)
}

/** Makes a new deck, or changes or deletes one. */
export function DeckForm(props: { slug: GameSlug; formats: DeckFormat[]; deck?: BuiltDeck; onClose: () => void }) {
  const { slug, formats, deck, onClose } = props
  const router = useRouter()
  const [isPublic, setPublic] = useState(deck?.public ?? false)
  const [deleting, setDeleting] = useState(false)
  const [busy, startSaving] = useTransition()
  const [saved, setSaved] = useState(false)
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const settings = { name: String(data.get('name')), format: String(data.get('format')), public: isPublic }
    startSaving(async () => {
      if (deck) {
        if (await save(updateDeck(deck.id, settings))) setSaved(true)
        return
      }
      const made = await createDeck(GAMES[slug].game, settings, { text: String(data.get('text')).trim() || undefined })
      if ('error' in made) return toast(made.error)
      tellUnknown(made.unknown)
      router.push(`/decks/${made.id}`)
    })
  }
  return (
    <Dialog title={deck ? 'Edit deck' : 'New deck'} closed={saved} onClose={onClose}>
      <form className="grid gap-4" onSubmit={submit}>
        <label className="field-label">
          Name
          <input name="name" className="field" required maxLength={MAX_NAME} defaultValue={deck?.name} placeholder="Friday night deck" autoFocus={!deck} />
        </label>
        <label className="field-label">
          Format
          <select name="format" className="field" defaultValue={deck?.format}>
            {formats.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <span className="font-normal text-muted">Its rules and banned cards are checked. Casual has none.</span>
        </label>
        {!deck && (
          <label className="field-label">
            Decklist, if you have one
            <textarea name="text" rows={5} className="field h-auto py-2 font-mono" placeholder={'3 Card name\n1 Another card'} />
          </label>
        )}
        <Switch
          label="Public"
          description="Everyone can see it under Community, and with its link. You can change this at any time."
          checked={isPublic}
          onChange={setPublic}
        />
        <button className={actionButton(true)} disabled={busy}>
          {busy ? <Spinner label="Saving…" /> : deck ? 'Save' : 'Create deck'}
        </button>
        {deck &&
          (deleting ? (
            <div className="grid gap-2">
              <p className="text-sm">Delete {deck.name}? Your collection stays as it is.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" className={actionButton()} onClick={() => setDeleting(false)}>
                  Keep it
                </button>
                <button
                  type="button"
                  className={`text-danger ${actionButton()}`}
                  disabled={busy}
                  onClick={() => startSaving(async () => void (await save(deleteDeck(deck.id, slug))))}
                >
                  Delete deck
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className="h-10 text-sm text-danger" onClick={() => setDeleting(true)}>
              Delete deck…
            </button>
          ))}
      </form>
    </Dialog>
  )
}

/** Starts a deck of the user's own from one they look at. */
export function CopyDeck({ slug, deck }: { slug: GameSlug; deck: { id: string; name: string; format?: string } }) {
  const [busy, startSaving] = useTransition()
  const router = useRouter()
  /** Magic's tournament decks have their format in the id: "mtg:commander:…". */
  const format = deck.format ?? (slug === 'mtg' ? FORMAT_OF[deck.id.split(':')[1]?.toLowerCase() ?? ''] ?? 'CASUAL' : 'TCG')
  return (
    <button
      type="button"
      className={actionButton(true)}
      disabled={busy}
      onClick={() =>
        startSaving(async () => {
          const made = await createDeck(GAMES[slug].game, { name: deck.name.slice(0, MAX_NAME), format, public: false }, { copyOf: deck.id })
          if ('error' in made) return toast(made.error)
          router.push(`/decks/${made.id}`)
        })
      }
    >
      {busy ? <Spinner /> : <ActionLabel icon="edit">Build it</ActionLabel>}
    </button>
  )
}
