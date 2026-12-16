import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { demoPush, server } from '../test/handlers'
import { NotificationsPanel } from './NotificationsPanel'
import { useTodayAsked, useWeatherAsked } from './openToday'

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/stand-in-registration'

// A browser's side of push: one worker registration with at most one subscription.
function browser({ permission = 'default', answer = 'granted', subscribed = false } = {}) {
  const state = { asked: 0, registered: [] as string[], subscription: null as null | Record<string, unknown>, key: null as unknown }
  const subscription = () => ({
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }),
    unsubscribe: async () => {
      state.subscription = null
      return true
    },
  })
  if (subscribed) state.subscription = subscription()
  const registration = {
    pushManager: {
      getSubscription: async () => state.subscription,
      subscribe: async (options: { applicationServerKey: Uint8Array }) => {
        state.key = options.applicationServerKey
        state.subscription = subscription()
        return state.subscription
      },
    },
  }
  const notification = {
    permission,
    requestPermission: async () => {
      state.asked += 1
      notification.permission = answer
      return answer
    },
  }
  vi.stubGlobal('Notification', notification)
  vi.stubGlobal('PushManager', class {})
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: async () => (state.registered.length || subscribed ? registration : undefined),
      register: async (url: string) => {
        state.registered.push(url)
        return registration
      },
      ready: Promise.resolve(registration),
      addEventListener() {},
      removeEventListener() {},
    },
  })
  return state
}

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

function renderPanel() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <NotificationsPanel className="" />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), toggle: () => screen.getByRole('switch', { name: 'Tell me on frost and gale nights' }) }
}

test('the switch says where a note travels and what it holds', () => {
  renderPanel()
  expect(screen.getByText(/goes through your browser maker's notification service/)).toHaveTextContent(
    'says only the cause and how many pots, never your place, your garden\'s name or your plants',
  )
})

test('nothing is asked, registered or fetched until the switch is tapped', async () => {
  const state = browser()
  const asked = vi.fn()
  server.use(http.get('/api/push', asked))
  const { toggle } = renderPanel()

  await waitFor(() => expect(toggle()).toBeEnabled())
  expect(toggle()).not.toBeChecked()
  expect(state).toMatchObject({ asked: 0, registered: [], subscription: null })
  expect(asked).not.toHaveBeenCalled()
})

test('turning it on asks once, registers the worker and stores the subscription', async () => {
  const state = browser()
  const stored: unknown[] = []
  server.use(
    http.put('/api/push/subscription', async ({ request }) => {
      stored.push(await request.json())
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user, toggle } = renderPanel()
  await waitFor(() => expect(toggle()).toBeEnabled())

  await user.click(toggle())

  await waitFor(() => expect(toggle()).toBeChecked())
  expect(state).toMatchObject({ asked: 1, registered: ['/sw.js'] })
  expect(state.key).toBeInstanceOf(Uint8Array)
  expect(state.key).toHaveLength(65)
  expect(stored).toEqual([{ endpoint: ENDPOINT, expirationTime: null, keys: { p256dh: 'p', auth: 'a' } }])
})

test('a refusal leaves it off and says how to allow it', async () => {
  const state = browser({ answer: 'denied' })
  const stored = vi.fn()
  server.use(http.put('/api/push/subscription', stored))
  const { user, toggle } = renderPanel()
  await waitFor(() => expect(toggle()).toBeEnabled())

  await user.click(toggle())

  expect(await screen.findByText(/blocked in this browser's settings/)).toBeVisible()
  expect(toggle()).not.toBeChecked()
  expect(toggle()).toBeDisabled()
  expect(state.registered).toEqual([])
  expect(stored).not.toHaveBeenCalled()
})

test('it is on only while the server still holds this browser, and turning it off forgets it', async () => {
  const state = browser({ permission: 'granted', subscribed: true })
  const removed: unknown[] = []
  let subscribed = [await digest(ENDPOINT)]
  server.use(
    http.get('/api/push', () => HttpResponse.json({ ...demoPush, subscribed })),
    http.delete('/api/push/subscription', async ({ request }) => {
      removed.push(await request.json())
      subscribed = []
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user, toggle } = renderPanel()
  await waitFor(() => expect(toggle()).toBeChecked())

  await user.click(toggle())

  await waitFor(() => expect(toggle()).not.toBeChecked())
  expect(removed).toEqual([{ endpoint: ENDPOINT }])
  expect(state.subscription).toBeNull()
})

test('a push service that refuses the first note leaves it off and says so', async () => {
  const state = browser()
  const detail = 'The notification service did not take the first note, so notifications are still off. Try again.'
  server.use(http.put('/api/push/subscription', () => HttpResponse.json({ detail }, { status: 502 })))
  const { user, toggle } = renderPanel()
  await waitFor(() => expect(toggle()).toBeEnabled())

  await user.click(toggle())

  expect(await screen.findByText(detail)).toBeVisible()
  expect(toggle()).not.toBeChecked()
  expect(toggle()).toBeEnabled()
  expect(state.subscription).toBeNull()
})

test('a browser whose last note was refused stays on and offers off and on again', async () => {
  browser({ permission: 'granted', subscribed: true })
  const mine = [await digest(ENDPOINT)]
  server.use(http.get('/api/push', () => HttpResponse.json({ ...demoPush, subscribed: mine, refused: mine })))
  const { toggle } = renderPanel()

  expect(await screen.findByText(/last note could not be delivered to this device. Turn this off and on again/)).toBeVisible()
  expect(toggle()).toBeChecked()
  expect(toggle()).toBeEnabled()
})

test('a browser the server no longer holds shows off', async () => {
  browser({ permission: 'granted', subscribed: true })
  const { toggle } = renderPanel()
  await waitFor(() => expect(toggle()).toBeEnabled())
  expect(toggle()).not.toBeChecked()
})

test('an iPhone in Safari is told to add the game to the Home Screen', async () => {
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)')
  const { toggle } = renderPanel()
  expect(await screen.findByText(/add the game to the Home Screen first/)).toBeVisible()
  expect(toggle()).toBeDisabled()
  vi.restoreAllMocks()
})

test('a browser without push says so', async () => {
  const { toggle } = renderPanel()
  expect(await screen.findByText('This browser cannot show notifications from the game.')).toBeVisible()
  expect(toggle()).toBeDisabled()
})

async function digest(text: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

type Listener = (event: Record<string, unknown>) => void

// Runs the worker file as a browser would, against a stand-in worker scope.
function worker(windows: Record<string, unknown>[] = []) {
  const listeners: Record<string, Listener> = {}
  const scope = {
    shown: [] as unknown[],
    opened: [] as string[],
    addEventListener: (type: string, listener: Listener) => {
      listeners[type] = listener
    },
    skipWaiting: vi.fn(),
    registration: { showNotification: async (...shown: unknown[]) => scope.shown.push(shown) },
    clients: {
      claim: async () => {},
      matchAll: async () => windows,
      openWindow: async (url: string) => scope.opened.push(url),
    },
  }
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self: scope, URL })
  const fire = async (type: string, event: Record<string, unknown>) => {
    let done: unknown
    listeners[type]({ ...event, waitUntil: (work: unknown) => (done = work) })
    await done
  }
  return { scope, listeners, fire }
}

test('the worker shows a pushed note and nothing else', async () => {
  const { scope, listeners, fire } = worker()
  const note = { title: 'Frost tonight', body: '3 pots may want shelter.', tag: 'shelter-cold-2026-12-15' }

  await fire('push', { data: { json: () => note } })

  expect(scope.shown).toEqual([
    ['Frost tonight', { body: '3 pots may want shelter.', tag: 'shelter-cold-2026-12-15', icon: '/icons/icon-192.png', badge: '/icons/icon-192.png' }],
  ])
  // No fetch handler and no cache: it never stores an answer or a photo.
  expect(Object.keys(listeners).sort()).toEqual(['activate', 'install', 'notificationclick', 'push'])
  expect(readFileSync('public/sw.js', 'utf8')).not.toMatch(/caches|fetch\(|importScripts/)
})

test('a push that arrives empty still shows a note', async () => {
  const { scope, fire } = worker()

  await fire('push', { data: null })

  expect(scope.shown).toEqual([['Skyline Patch', expect.objectContaining({ icon: '/icons/icon-192.png' })]])
})

test('tapping a note opens Today, in the open game if there is one', async () => {
  const closed = worker()
  const close = vi.fn()
  await closed.fire('notificationclick', { notification: { close } })
  expect(close).toHaveBeenCalled()
  expect(closed.scope.opened).toEqual(['/#today'])

  const farm = { url: 'https://garden-laptop.local:5181/', postMessage: vi.fn(), navigate: vi.fn(), focus: async () => farm }
  const onFarm = worker([farm])
  await onFarm.fire('notificationclick', { notification: { close } })
  expect(farm.postMessage).toHaveBeenCalledWith('open-today')
  expect(onFarm.scope.opened).toEqual([])

  const setup = { url: 'https://garden-laptop.local:5181/setup', postMessage: vi.fn(), navigate: vi.fn(), focus: async () => setup }
  await worker([setup]).fire('notificationclick', { notification: { close } })
  expect(setup.navigate).toHaveBeenCalledWith('/#today')
})

function Asked({ ready, open }: { ready: boolean; open: () => void }) {
  useTodayAsked(ready, open)
  return <p>{useLocation().hash || 'no hash'}</p>
}

function WeatherAsked({ ready, open }: { ready: boolean; open: () => void }) {
  useWeatherAsked(ready, open)
  return <p>{useLocation().hash || 'no hash'}</p>
}

test('the game opened from a note opens Today once it has loaded, and forgets it was asked', async () => {
  const open = vi.fn()
  const page = (ready: boolean) => (
    <MemoryRouter initialEntries={['/#today']}>
      <Asked ready={ready} open={open} />
    </MemoryRouter>
  )
  const { rerender } = render(page(false))
  expect(open).not.toHaveBeenCalled()

  rerender(page(true))

  expect(await screen.findByText('no hash')).toBeVisible()
  expect(open).toHaveBeenCalledTimes(1)
})

test('the game opened from a home-screen shortcut opens Weather once it has loaded, and forgets it was asked', async () => {
  const open = vi.fn()
  const page = (ready: boolean) => (
    <MemoryRouter initialEntries={['/#weather']}>
      <WeatherAsked ready={ready} open={open} />
    </MemoryRouter>
  )
  const { rerender } = render(page(false))
  expect(open).not.toHaveBeenCalled()

  rerender(page(true))

  expect(await screen.findByText('no hash')).toBeVisible()
  expect(open).toHaveBeenCalledTimes(1)
})

test('a weather hash is not taken for Today, nor a Today hash for Weather', () => {
  const today = vi.fn()
  const weather = vi.fn()
  const { unmount } = render(
    <MemoryRouter initialEntries={['/#weather']}>
      <Asked ready open={today} />
    </MemoryRouter>,
  )
  expect(screen.getByText('#weather')).toBeVisible()
  expect(today).not.toHaveBeenCalled()
  unmount()

  render(
    <MemoryRouter initialEntries={['/#today']}>
      <WeatherAsked ready open={weather} />
    </MemoryRouter>,
  )
  expect(screen.getByText('#today')).toBeVisible()
  expect(weather).not.toHaveBeenCalled()
})

test('an open game is told by the worker to open Today', () => {
  const listeners: Record<string, (event: MessageEvent) => void> = {}
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      addEventListener: (type: string, listener: (event: MessageEvent) => void) => (listeners[type] = listener),
      removeEventListener: (type: string) => delete listeners[type],
    },
  })
  const open = vi.fn()
  const { unmount } = render(
    <MemoryRouter>
      <Asked ready open={open} />
    </MemoryRouter>,
  )

  listeners.message(new MessageEvent('message', { data: 'something else' }))
  listeners.message(new MessageEvent('message', { data: 'open-today' }))

  expect(open).toHaveBeenCalledTimes(1)
  unmount()
  expect(listeners.message).toBeUndefined()
})
