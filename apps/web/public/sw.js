// Shows the notifications sent by the API (apps/api/src/push.ts).
self.addEventListener('push', (event) => {
  const { title, body, url, tag } = event.data.json()
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window' })
      // Nobody has to be told of a message in the chat they are looking at.
      const chat = /\/friends\/[^/]+\/chat$/.exec(url)?.[0]
      if (chat && windows.some((w) => w.visibilityState === 'visible' && new URL(w.url).pathname.endsWith(chat))) return
      await self.registration.showNotification(title, { body, icon: '/icons/icon-192.png', data: { url }, tag, renotify: Boolean(tag) })
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.openWindow(event.notification.data.url))
})
