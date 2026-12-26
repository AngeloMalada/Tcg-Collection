'use client'

import { useRouter } from 'next/navigation'
import { type FormEvent, useState, useTransition } from 'react'
import { blockPerson, reportPerson } from '@/lib/actions'
import type { GameSlug } from '@/lib/games'
import { actionButton } from './controls'
import { Dialog } from './dialog'
import { toast } from './toast'
import { save } from './use-change'

export type Trouble = 'block' | 'report'

/** Blocks somebody or reports them, or both. [leaveTo] is the game to go on with when this was about a friend. */
export function BlockOrReport(props: { trouble: Trouble; name: string; leaveTo?: GameSlug; onClose: () => void }) {
  const { trouble, name, leaveTo, onClose } = props
  const [busy, start] = useTransition()
  const [closed, setClosed] = useState(false)
  const router = useRouter()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = new FormData(e.currentTarget)
    start(async () => {
      if (trouble === 'report' && !(await save(reportPerson(name, String(form.get('reason')))))) return
      const isBlocking = trouble === 'block' || form.has('block')
      if (isBlocking && !(await save(blockPerson(name)))) return
      toast(trouble === 'report' ? 'Thank you. We will look into it.' : `${name} is blocked.`)
      setClosed(true)
      if (isBlocking && leaveTo) router.replace(`/app/${leaveTo}/friends`)
    })
  }
  return (
    <Dialog title={trouble === 'block' ? `Block ${name}?` : `Report ${name}`} closed={closed} onClose={onClose}>
      <form className="grid gap-3.5 text-sm" onSubmit={submit}>
        {trouble === 'report' && (
          <>
            <label className="field-label">
              What is wrong?
              <textarea className="field h-28 py-2" name="reason" maxLength={1000} required autoFocus placeholder="Insults, spam, a scam…" />
            </label>
            <p className="text-muted">We get this together with the last messages {name} wrote to you. {name} is not told.</p>
            <label className="flex items-center gap-2.5">
              <input type="checkbox" name="block" defaultChecked className="size-4 accent-primary" />
              Block {name} too
            </label>
          </>
        )}
        {trouble === 'block' && (
          <p className="text-dim">
            You will no longer be friends, and {name} can neither write to you, find you nor see the lists you shared with them. {name} is
            not told. You can unblock them on the Friends tab.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button type="button" className={actionButton()} disabled={busy} onClick={() => setClosed(true)}>
            Cancel
          </button>
          <button className={`text-danger ${actionButton()}`} disabled={busy}>
            {trouble === 'block' ? 'Block' : 'Report'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
