'use client'

import { useEffect, useState } from 'react'
import { type DeviceState, notificationState, renewNotifications, startNotifications, stopNotifications } from '@/lib/push'
import { actionButton, Switch } from './controls'
import { toast } from './toast'

const HINTS: Partial<Record<DeviceState, string>> = {
  blocked: 'Notifications are blocked for this site. Allow them in your browser’s settings, then try again.',
  unsupported:
    'This browser cannot show notifications. On an iPhone or iPad, first add this app to your Home Screen and open it from there.',
}

/** Whether this browser shows notifications, undefined until known, and a function to change that from a click. */
export function useDeviceNotifications() {
  const [device, setDevice] = useState<DeviceState>()
  useEffect(() => {
    notificationState().then((state) => {
      setDevice(state)
      if (state === 'on') renewNotifications().catch(console.error)
    }, console.error)
  }, [])
  const change = (on: boolean) =>
    (on ? startNotifications() : stopNotifications().then((): DeviceState => 'off')).then(setDevice, (err) => {
      console.error(err)
      toast('Notifications could not be changed in this browser. Please try again.')
    })
  return [device, change] as const
}

/** The switch in the settings, for everything there are notifications about. */
export function DeviceNotifications() {
  const [device, change] = useDeviceNotifications()
  if (device && HINTS[device]) return <p className="text-sm text-muted">{HINTS[device]}</p>
  return (
    <Switch
      label="Notifications on this device"
      description="About messages, friend requests and price alerts. Turn this on in every browser that should notify you. The Android app has its own switch."
      checked={device === 'on'}
      onChange={change}
    />
  )
}

/** Offers notifications where somebody would miss them. Nothing if they are on, or cannot be. */
export function NotificationOffer({ children }: { children: string }) {
  const [device, change] = useDeviceNotifications()
  if (device !== 'off') return null
  return (
    <button type="button" className={`mb-3 ${actionButton()}`} onClick={() => change(true)}>
      {children}
    </button>
  )
}
