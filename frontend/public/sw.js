// Shows the notes the game's server sends and opens Today when one is tapped. It has no fetch handler and keeps no
// cache, so every page, answer and photo still comes straight from the server.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('push', (event) => {
  const { title, body, tag } = event.data.json()
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' }),
  )
})

async function openToday() {
  const [open] = await self.clients.matchAll({ type: 'window' })
  if (!open) return self.clients.openWindow('/#today')
  const game = await open.focus()
  if (new URL(game.url).pathname === '/') game.postMessage('open-today')
  else await game.navigate('/#today')
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(openToday())
})
