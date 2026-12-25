'use client'

import { useEffect, useState, useTransition } from 'react'
import { saveAlerts } from '@/lib/actions'
import { type DeviceState, notificationState, renewNotifications, startNotifications, stopNotifications } from '@/lib/push'
import type { AlertSettings } from '@/lib/types'
import { Switch } from './controls'
import { toast } from './toast'

const DEFAULT_PERCENT = 10

const HINTS: Partial<Record<DeviceState, string>> = {
  blocked: 'Notifications are blocked for this site. Allow them in your browser’s settings, then try again.',
  unsupported:
    'This browser cannot show notifications. On an iPhone or iPad, first add this app to your Home Screen and open it from there.',
}

/** Which price changes to tell about, and whether to do so in this browser. */
export function AlertSettingsForm({ alerts }: { alerts: AlertSettings }) {
  const [percentages, setPercentages] = useState({ collection: alerts.collection, wants: alerts.wants })
  const [device, setDevice] = useState<DeviceState>()
  const [busy, startSaving] = useTransition()
  const isOn = percentages.collection !== null || percentages.wants !== null

  useEffect(() => {
    notificationState().then((state) => {
      setDevice(state)
      if (state === 'on') renewNotifications().catch(console.error)
    }, console.error)
  }, [])

  const notifyHere = (on: boolean) =>
    (on ? startNotifications(alerts.pushKey) : stopNotifications().then((): DeviceState => 'off')).then(setDevice, (err) => {
      console.error(err)
      toast('Notifications could not be changed in this browser. Please try again.')
    })

  const change = (next: Partial<typeof percentages>) => {
    const before = percentages
    const all = { ...percentages, ...next }
    // Before anything else happens: browsers only let a click ask for this.
    if (!isOn && device === 'off') void notifyHere(true)
    setPercentages(all)
    startSaving(async () => {
      const failed = await saveAlerts(all)
      if (!failed) return
      setPercentages(before)
      toast(failed.error)
    })
  }

  return (
    <div className="grid gap-4" aria-busy={busy}>
      <p className="text-sm text-muted">
        Get a notification when a card becomes cheaper or dearer by your percentage. Prices are renewed once a day. A change
        of less than €0.50 is left out.
      </p>
      <Source label="Cards in my collection" percent={percentages.collection} onChange={(collection) => change({ collection })} />
      <Source label="Cards on my want lists" percent={percentages.wants} onChange={(wants) => change({ wants })} />
      {isOn && device && (
        <div className="border-t border-border pt-4">
          {HINTS[device] ? (
            <p className="text-sm text-muted">{HINTS[device]} You also find the alerts under Collection value.</p>
          ) : (
            <Switch
              label="Notifications on this device"
              description="Turn this on in every browser that should notify you. The Android app has its own switch."
              checked={device === 'on'}
              onChange={notifyHere}
            />
          )}
        </div>
      )}
    </div>
  )
}

function Source(props: { label: string; percent: number | null; onChange: (percent: number | null) => void }) {
  const { label, percent, onChange } = props
  return (
    <div>
      <Switch label={label} checked={percent !== null} onChange={(on) => onChange(on ? DEFAULT_PERCENT : null)} />
      {percent !== null && (
        <form
          className="enter mt-1 flex items-center gap-2 text-sm text-muted"
          onSubmit={(e) => {
            e.preventDefault()
            ;(document.activeElement as HTMLElement | null)?.blur()
          }}
        >
          From
          <input
            key={percent}
            type="number"
            inputMode="numeric"
            min={1}
            max={1000}
            required
            defaultValue={percent}
            aria-label={`${label}: percent`}
            className="field h-10 w-20 text-right"
            onBlur={(e) => {
              const typed = e.target.valueAsNumber
              if (!Number.isInteger(typed) || typed < 1 || typed > 1000) e.target.value = String(percent)
              else if (typed !== percent) onChange(typed)
            }}
          />
          % up or down
        </form>
      )}
    </div>
  )
}
