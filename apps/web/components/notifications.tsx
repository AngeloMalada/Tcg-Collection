'use client'

import Link from 'next/link'
import { useEffect, useState, useTransition } from 'react'
import { clearNotifications, markNotificationsSeen } from '@/lib/actions'
import type { GameSlug } from '@/lib/games'
import type { Notifications as AllNotifications } from '@/lib/types'
import { setNews } from './chrome'
import { EmptyMessage } from './controls'
import { NotificationOffer } from './device-notifications'
import { Icon, type IconName } from './icons'
import { save } from './use-change'

/** By how the tag of a notification begins, see the API's news.ts, alerts.ts and targets.ts. */
const ICONS: [string, IconName][] = [
  ['chat', 'chat'],
  ['friend', 'person'],
  ['target', 'sell'],
  ['price', 'value'],
]

const MINUTE = 60_000
/** "5 min ago", "3 h ago", or the date. */
export function timeAgo(sentAt: number, now: number): string {
  const minutes = Math.floor((now - sentAt) / MINUTE)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h ago`
  return new Date(sentAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })
}

/** Everything the user was told, the latest first. Opening it marks all as seen, but the new ones stand out until it is left. */
export function Notifications({ slug, notifications }: { slug: GameSlug } & Pick<AllNotifications, 'notifications'>) {
  const [busy, startSaving] = useTransition()
  // Only known in the browser, where the time zone is.
  const [now, setNow] = useState<number>()
  useEffect(() => setNow(Date.now()), [])
  const last = notifications.find((n) => !n.seen)?.id
  useEffect(() => {
    if (last !== undefined) markNotificationsSeen(last).then(() => setNews({ notifications: 0 }), console.error)
  }, [last])
  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-2.5 flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Notifications</h1>
        {notifications.length > 0 && (
          <button type="button" className="pill" disabled={busy} onClick={() => startSaving(async () => void (await save(clearNotifications())))}>
            Clear all
          </button>
        )}
      </div>
      <NotificationOffer>Notify me on this device</NotificationOffer>
      {notifications.length === 0 ? (
        <EmptyMessage title="Nothing here yet">Friend requests, messages, price alerts and target prices you reach show up here.</EmptyMessage>
      ) : (
        <ul className="grid gap-2">
          {notifications.map(({ id, title, body, url, tag, sentAt, seen }) => (
            <li key={id}>
              <Link href={url} className={`panel flex items-start gap-3 px-3.5 py-3 transition-colors hover:border-muted ${seen ? '' : 'border-accent/60'}`}>
                <Icon name={ICONS.find(([start]) => tag.startsWith(start))?.[1] ?? 'bell'} className={`mt-0.5 size-5 ${seen ? 'text-muted' : 'text-accent'}`} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${seen ? 'font-medium' : 'font-semibold'}`}>
                    {title}
                    {!seen && <span className="sr-only"> (new)</span>}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-sm text-dim">{body}</span>
                  <span className="mono mt-1 block">{now !== undefined && timeAgo(sentAt, now)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-sm text-muted">
        Choose what you are told about in the{' '}
        <Link href={`/app/${slug}/settings`} className="underline underline-offset-4">
          settings
        </Link>
        .
      </p>
    </div>
  )
}
