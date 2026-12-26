'use client'

import { useRouter } from 'next/navigation'
import { useState, useTransition } from 'react'
import { readWantLists, wantMissing } from '@/lib/actions'
import { cards } from '@/lib/lists'
import type { OwnedSet } from '@/lib/types'
import { ActionLabel, actionButton, Spinner } from './controls'
import { Dialog } from './dialog'
import { Icon } from './icons'
import { toast } from './toast'

/** Puts the missing cards of a set on a want list: with one press on that of the set, or on another one. */
export function WantMissing({ set, unique }: { set: Pick<OwnedSet, 'id' | 'name' | 'game'>; unique: boolean }) {
  const [lists, setLists] = useState<{ id: string; name: string }[] | null>()
  const [choosing, setChoosing] = useState(false)
  const [busy, startSaving] = useTransition()
  const router = useRouter()
  const want = (listId: string | null) =>
    startSaving(async () => {
      const result = await wantMissing(set, listId, unique).catch(() => ({ error: 'Could not save. Check your connection and try again.' }))
      if ('error' in result) return toast(result.error)
      setChoosing(false)
      toast(result.added > 0 ? `Put ${cards(result.added)} on a want list.` : 'All missing cards are on that list already.', {
        label: 'Open list',
        run: () => router.push(`/lists/${result.listId}`),
      })
    })
  return (
    <div className="flex gap-1.5">
      <button type="button" className={`px-3.5 ${actionButton(true)}`} disabled={busy} onClick={() => want(null)}>
        {busy ? <Spinner /> : <ActionLabel icon="add">Want the missing cards</ActionLabel>}
      </button>
      <button
        type="button"
        aria-label="Choose another list"
        className="press flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-border bg-surface"
        onClick={() => {
          setChoosing(true)
          readWantLists(set.game).then(setLists, () => setLists(null))
        }}
      >
        <Icon name="down" />
      </button>
      {choosing && (
        <Dialog title="Put the missing cards on" onClose={() => setChoosing(false)}>
          {!lists ? (
            <p className="text-sm text-muted">{lists === null ? 'Your lists could not be loaded.' : <Spinner label="Loading your lists..." />}</p>
          ) : (
            <ul className="grid gap-1.5">
              <li>
                <button type="button" className={actionButton(true)} disabled={busy} onClick={() => want(null)}>
                  A list for this set
                </button>
              </li>
              {lists.map((list) => (
                <li key={list.id}>
                  <button type="button" className={actionButton()} disabled={busy} onClick={() => want(list.id)}>
                    <span className="truncate px-3">{list.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Dialog>
      )}
    </div>
  )
}
