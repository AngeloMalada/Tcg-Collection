'use client'

import { useState, useTransition } from 'react'
import { saveAlerts } from '@/lib/actions'
import type { AlertSettings } from '@/lib/types'
import { Switch } from './controls'
import { useDeviceNotifications } from './device-notifications'
import { toast } from './toast'

const DEFAULT_PERCENT = 10

/** Which price changes to tell about. */
export function AlertSettingsForm({ alerts }: { alerts: AlertSettings }) {
  const [percentages, setPercentages] = useState({ collection: alerts.collection, wants: alerts.wants })
  const [device, notifyHere] = useDeviceNotifications()
  const [busy, startSaving] = useTransition()
  const isOn = percentages.collection !== null || percentages.wants !== null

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
        of less than €0.50 is left out. You also find the alerts under Collection value.
      </p>
      <Source label="Cards in my collection" percent={percentages.collection} onChange={(collection) => change({ collection })} />
      <Source label="Cards on my want lists" percent={percentages.wants} onChange={(wants) => change({ wants })} />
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
