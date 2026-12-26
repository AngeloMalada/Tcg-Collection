'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { importCards, readCardFile, readLastImport, undoImport } from '@/lib/actions'
import { GAMES, type GameSlug } from '@/lib/games'
import { actionButton, Spinner } from './controls'
import { Dialog } from './dialog'
import { toast } from './toast'
import { save as saveChange } from './use-change'

type Found = Awaited<ReturnType<typeof readCardFile>>

const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`

/** The collection of a game as a file, and cards from one. */
export function Transfer({ slug }: { slug: GameSlug }) {
  const { game, name } = GAMES[slug]
  const input = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const [found, setFound] = useState<Found>()
  const [busy, startSaving] = useTransition()
  const [closed, setClosed] = useState(false)

  const [last, setLast] = useState<Awaited<ReturnType<typeof readLastImport>>>(null)
  useEffect(() => {
    readLastImport().then(setLast, console.error)
  }, [])
  const undo = () =>
    startSaving(async () => {
      if (!(await saveChange(undoImport()))) return
      setLast(null)
      toast('The import is undone.')
    })

  const open = async (file: File | undefined) => {
    if (!file) return
    if (file.size > 3_000_000) return toast('That file is too large. It can have up to 10,000 lines.')
    setReading(true)
    setClosed(false)
    setFound(await readCardFile(game, await file.text()).catch(() => ({ error: 'Could not reach the server. Please try again.' })))
    setReading(false)
  }
  const save = (replace: boolean) =>
    startSaving(async () => {
      if (!found || 'error' in found) return
      const failed = await importCards(found.cards, replace)
      if (failed) return toast(failed.error)
      toast('Your cards are imported.')
      setLast(await readLastImport().catch(() => null))
      setClosed(true)
    })

  const foils = found?.cards ? found.cards.reduce((sum, c) => sum + c.foilQuantity, 0) : 0
  return (
    <>
      <p className="text-sm text-muted">
        Save your {name} cards as a file, for a backup or a spreadsheet. You can import that file again, and files from most
        other apps: a CSV, or a text with lines like “3x Sol Ring (C21) 263”.
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a className={actionButton()} href={`/app/${slug}/export`} download>
          Export
        </a>
        <button className={actionButton()} disabled={reading} onClick={() => input.current!.click()}>
          {reading ? <Spinner label="Reading…" /> : 'Import'}
        </button>
      </div>
      {last && (
        <p className="mt-3 flex items-center justify-between gap-3 text-sm text-muted">
          <span>
            Last import: {count(last.cards, 'different card')}, {new Date(last.importedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}
          </span>
          <button type="button" className="pill shrink-0" disabled={busy} onClick={undo}>
            Undo
          </button>
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept=".csv,.txt,.tsv,text/csv,text/plain"
        hidden
        aria-label="File to import"
        onChange={(e) => {
          void open(e.target.files?.[0])
          e.target.value = '' // so that the same file can be chosen again
        }}
      />
      {found && (
        <Dialog title={`Import ${name} cards`} closed={closed} onClose={() => setFound(undefined)}>
          {'error' in found ? (
            <p className="text-sm">{found.error}</p>
          ) : (
            <div className="grid gap-3 text-sm">
              <p>
                {found.cards.length > 0
                  ? `Found ${count(found.cards.reduce((sum, c) => sum + c.quantity, 0), 'card')}, ${found.cards.length.toLocaleString('en')} different${foils > 0 ? `, ${foils.toLocaleString('en')} of them foil` : ''}.`
                  : `There are no ${name} cards in this file that we know.`}
              </p>
              {found.unknown.length > 0 && (
                <details open={found.cards.length === 0}>
                  <summary>{count(found.unknown.length, 'line is', 'lines are')} left out</summary>
                  <p className="mt-1.5 text-muted">
                    These cards are unknown, or the file does not say which version they are. Add a set code or card number.
                  </p>
                  <ul className="mt-1.5 max-h-48 overflow-y-auto rounded-lg border border-border bg-bg px-3 py-2">
                    {found.unknown.map((line, i) => (
                      <li key={i}>{line}</li>
                    ))}
                  </ul>
                </details>
              )}
              {found.cards.length > 0 && (
                <>
                  <button className={actionButton(true)} disabled={busy} onClick={() => save(false)}>
                    Add to my collection
                  </button>
                  <button className={actionButton()} disabled={busy} onClick={() => save(true)}>
                    Use the counts in the file
                  </button>
                  <p className="text-muted">
                    The second sets each card in the file to the count it has there, as when you restore a backup. Your other
                    cards stay as they are.
                  </p>
                </>
              )}
            </div>
          )}
        </Dialog>
      )}
    </>
  )
}
