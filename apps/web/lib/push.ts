import { addPushTarget, readPushKey, removePushTarget } from './actions'

/*
 * Notifications in this browser. The messages come from the API (its push.ts) by way of the browser's
 * maker, and public/sw.js shows them.
 */

export type DeviceState = 'on' | 'off' | 'blocked' | 'unsupported'

const isSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function currentSubscription() {
  if (!isSupported()) return null
  return (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription()) ?? null
}

export async function notificationState(): Promise<DeviceState> {
  if (!isSupported()) return 'unsupported'
  if (Notification.permission === 'denied') return 'blocked'
  return (await currentSubscription()) && Notification.permission === 'granted' ? 'on' : 'off'
}

/** Has to be called from a click: the browser asks for permission. */
export async function startNotifications(): Promise<DeviceState> {
  if (!isSupported()) return 'unsupported'
  const permission = await Notification.requestPermission()
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off'
  await navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
  const { pushManager } = await navigator.serviceWorker.ready
  await save(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: await readPushKey() }))
  return 'on'
}

/** Tells the server again: it may have forgotten this browser, or known it as somebody else's. */
export async function renewNotifications() {
  const subscription = await currentSubscription()
  if (subscription) await save(subscription)
}

async function save(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON()
  const failed = await addPushTarget({ endpoint: endpoint!, keys: { p256dh: keys!.p256dh!, auth: keys!.auth! } })
  if (failed) throw new Error(failed.error)
}

export async function stopNotifications() {
  const subscription = await currentSubscription()
  if (!subscription) return
  await subscription.unsubscribe()
  await removePushTarget(subscription.endpoint)
}
