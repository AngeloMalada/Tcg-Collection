'use client'

import { type FormEvent, useCallback, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react'
import { deleteMessage, markRead, readMessages, sendMessage } from '@/lib/actions'
import { mergeMessages, takeDraft, withLinks } from '@/lib/chat'
import type { GameSlug } from '@/lib/games'
import type { Message, Messages } from '@/lib/types'
import { BlockOrReport, type Trouble } from './block-report'
import { Menu } from './controls'
import { NotificationOffer } from './device-notifications'
import { friendHref } from './friends'
import { Icon } from './icons'
import { BackBar } from './set-cards'
import { toast } from './toast'

const LONGEST = 2000 // the API's limit too
/** How often to look for new messages: while something happens, and once it has been quiet. */
const BUSY_MS = 4000
const QUIET_MS = 20_000
const QUIET_AFTER_MS = 2 * 60_000

const toEnd = () => window.scrollTo(0, document.documentElement.scrollHeight)
const isNearEnd = () => document.documentElement.scrollHeight - window.scrollY - window.innerHeight < 400

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const day = (at: number) => {
  const date = new Date(at)
  if (date.toDateString() === new Date().toDateString()) return 'Today'
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

export function Chat({ slug, name, latest }: { slug: GameSlug; name: string; latest: Messages }) {
  const [messages, setMessages] = useState(latest.messages)
  const [more, setMore] = useState(latest.more)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [trouble, setTrouble] = useState<Trouble>()
  /** The server does not know the visitor's time zone, so times are shown once the page runs. */
  const [ready, setReady] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const lastId = messages.at(-1)?.id
  const lastTheirs = messages.findLast((m) => !m.mine)?.id

  useEffect(() => {
    setReady(true)
    setText(takeDraft(name))
  }, [name])

  // The box grows with what is in it.
  useLayoutEffect(() => {
    const el = box.current!
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 160)}px`
  }, [text])

  // Down to the newest message, but not away from older ones someone is reading.
  const seenLast = useRef<number>(undefined)
  useLayoutEffect(() => {
    const isFirst = seenLast.current === undefined
    // The router goes to the top of a page it opens, right after this.
    if (isFirst) requestAnimationFrame(toEnd)
    else if (lastId !== seenLast.current && (isNearEnd() || messages.at(-1)?.mine)) toEnd()
    seenLast.current = lastId ?? 0
  }, [lastId, messages])
  // The box and the times take room of their own.
  useLayoutEffect(() => {
    if (isNearEnd()) toEnd()
  }, [text, ready])

  const lastNews = useRef(0)
  const look = useEffectEvent(async () => {
    const page = await readMessages(name).catch(() => null)
    if (!page) return
    if (page.messages.at(-1)?.id !== lastId) lastNews.current = Date.now()
    setMessages((shown) => mergeMessages(shown, page.messages, true))
  })
  useEffect(() => {
    lastNews.current = Date.now()
    let timer: ReturnType<typeof setTimeout>
    let stopped = false
    const next = () => {
      clearTimeout(timer)
      if (stopped || document.hidden) return
      timer = setTimeout(() => look().finally(next), Date.now() - lastNews.current > QUIET_AFTER_MS ? QUIET_MS : BUSY_MS)
    }
    const onShown = () => {
      if (document.hidden) return clearTimeout(timer)
      lastNews.current = Date.now()
      void look().finally(next)
    }
    next()
    document.addEventListener('visibilitychange', onShown)
    return () => {
      stopped = true
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onShown)
    }
  }, [])

  // Only what somebody looks at has been read.
  useEffect(() => {
    if (!lastTheirs) return
    const mark = () => {
      if (document.hidden) return
      document.removeEventListener('visibilitychange', mark)
      markRead(name, lastTheirs).catch(console.error)
    }
    document.addEventListener('visibilitychange', mark)
    mark()
    return () => document.removeEventListener('visibilitychange', mark)
  }, [name, lastTheirs])

  const loadOlder = useCallback(async () => {
    const page = await readMessages(name, messages[0]!.id).catch(() => null)
    if (!page) return toast('Older messages could not be loaded. Please try again.')
    const height = document.documentElement.scrollHeight
    setMessages((shown) => mergeMessages(shown, page.messages, false))
    setMore(page.more)
    // Stay at the message that was on top.
    requestAnimationFrame(() => window.scrollBy(0, document.documentElement.scrollHeight - height))
  }, [name, messages])

  const submit = async (e?: FormEvent) => {
    e?.preventDefault()
    if (!text.trim() || sending) return
    setSending(true)
    const result = await sendMessage(name, text).catch(() => ({ error: 'Could not send. Check your connection and try again.' }))
    setSending(false)
    if ('error' in result) return toast(result.error)
    lastNews.current = Date.now()
    setText('')
    setMessages((shown) => mergeMessages(shown, [result], false))
    box.current?.focus()
  }

  const remove = async (id: number) => {
    const failed = await deleteMessage(id)
    if (failed) toast(failed.error)
    else setMessages((shown) => shown.filter((m) => m.id !== id))
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-10 border-b border-border bg-bg">
        <div className="page flex items-center justify-between gap-2">
          <BackBar href={friendHref(slug, name)} title={name} subtitle={<p className="mono">Chat</p>} />
          <Menu
            label="Chat options"
            className="-mr-2.5 flex size-11 items-center justify-center text-muted"
            align="right"
            items={[
              { key: 'report', label: `Report ${name}…`, onSelect: () => setTrouble('report') },
              { key: 'block', label: `Block ${name}…`, onSelect: () => setTrouble('block') },
            ]}
          >
            <Icon name="more" className="size-5" />
          </Menu>
        </div>
      </header>
      {trouble && <BlockOrReport trouble={trouble} name={name} leaveTo={slug} onClose={() => setTrouble(undefined)} />}
      <main className="page flex flex-1 flex-col justify-end py-3">
        <NotificationOffer>{`Notify me when ${name} writes`}</NotificationOffer>
        {more && (
          <button type="button" className="mx-auto mb-3 h-10 px-4 text-sm font-medium" onClick={loadOlder}>
            Show older messages
          </button>
        )}
        {messages.length === 0 && (
          <p className="py-16 text-center text-sm text-muted">Nothing here yet. Say hello, or ask {name} about a card.</p>
        )}
        <ol role="log" aria-label={`Messages with ${name}`} className="grid gap-1.5">
          {messages.map((message, i) => {
            const isNewDay = ready && (i === 0 || day(messages[i - 1]!.sentAt) !== day(message.sentAt))
            return (
              <li key={message.id} className="contents">
                {isNewDay && <p className="mono my-2 text-center">{day(message.sentAt)}</p>}
                <Bubble message={message} time={ready ? time(message.sentAt) : ''} onDelete={() => remove(message.id)} />
              </li>
            )
          })}
        </ol>
      </main>
      <form
        onSubmit={submit}
        className="sticky bottom-0 z-10 border-t border-border bg-bg pt-2 pb-[calc(max(0.75rem,env(safe-area-inset-bottom))+4.5rem)]"
      >
        <div className="page flex items-end gap-2">
          <textarea
            ref={box}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // On a phone, Enter makes a new line.
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || matchMedia('(pointer: coarse)').matches) return
              e.preventDefault()
              void submit()
            }}
            maxLength={LONGEST}
            placeholder="Message"
            aria-label={`Message to ${name}`}
            className="field min-h-11 flex-1 resize-none py-2.5 leading-snug"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={!text.trim() || sending}
            className="press flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary text-on-primary disabled:opacity-40"
          >
            <Icon name="send" className="size-5" />
          </button>
        </div>
      </form>
    </div>
  )
}

function Bubble({ message, time, onDelete }: { message: Message; time: string; onDelete: () => void }) {
  const { mine } = message
  return (
    <div className={`flex max-w-[85%] items-center gap-1 sm:max-w-[65%] ${mine ? 'ml-auto' : 'mr-auto'}`}>
      {mine && (
        <Menu
          label="Message options"
          className="flex size-8 items-center justify-center text-muted"
          items={[{ key: 'delete', label: 'Delete for both', onSelect: onDelete }]}
        >
          <Icon name="more" className="size-4" />
        </Menu>
      )}
      <div className={`min-w-0 rounded-2xl border px-3.5 py-2 text-sm ${mine ? 'rounded-br-md border-accent/40 bg-accent/12' : 'rounded-bl-md border-border bg-surface'}`}>
        <p className="whitespace-pre-wrap wrap-anywhere">
          {withLinks(message.text).map(({ text, href }, i) =>
            href ? (
              <a key={i} href={href} target="_blank" rel="noreferrer nofollow" className="underline underline-offset-2">
                {text}
              </a>
            ) : (
              text
            ),
          )}
        </p>
        <p className="mt-0.5 min-h-4 text-right text-[11px] text-muted">
          <span className="sr-only">{mine ? 'You, ' : ''}</span>
          {time}
        </p>
      </div>
    </div>
  )
}
