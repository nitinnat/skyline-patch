import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { ActionOut, HistoryEntry, Quest } from '../api/types'
import App from '../App'
import {
  demoAction,
  demoThread,
  demoFarm,
  demoGarden,
  demoHistory,
  demoJournal,
  demoPhoto,
  demoPostcards,
  demoToday,
  demoWeatherNow,
  server,
} from '../test/handlers'
import { seasonLabel, seasonNow } from '../world/season'
import { bridge } from './bridge'

vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => () => {}) }))
vi.mock('../world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))
vi.mock('./postcard', async (original) => ({
  ...(await original<typeof import('./postcard')>()),
  composePostcard: vi.fn(async () => new Blob(['postcard'], { type: 'image/webp' })),
}))
const plantThumb = vi.hoisted(() => vi.fn((..._drawn: unknown[]) => null))
vi.mock('../components/plantThumbs', () => ({ plantThumb, modelThumb: () => null }))

const BASIL = 1
const TOMATO = 2
const ALOE = 3
const ROSEMARY = 4
const EMPTY = 6

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  window.history.replaceState(null, '', '/')
  window.localStorage.clear()
})

function serveToday() {
  const today = structuredClone(demoToday)
  const reads = vi.fn()
  server.use(
    http.get('/api/today', () => {
      reads()
      return HttpResponse.json(today)
    }),
  )
  return { today, reads }
}

function renderFarm() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup({ pointerEventsCheck: 0 })
}

async function openPot(potId: number, title: string) {
  await screen.findByRole('navigation', { name: 'Game' })
  await screen.findByRole('button', { name: /^Today/ })
  await screen.findByRole('button', { name: 'Zoom in' })
  act(() => bridge.emit('open-pot', potId))
  return within(await screen.findByRole('dialog', { name: title }))
}

async function openToday(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: /^Today/ }))
  return within(await screen.findByRole('dialog', { name: 'Today' }))
}

const coins = () => document.querySelectorAll('[data-flight] > span')

test('a pot tapped on the farm opens its sheet with its quests as reward cards', async () => {
  renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  expect(sheet.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual([
    'Shelter the Tomato',
    'Look in on the Marigold',
    'Watering',
  ])
  expect(within(sheet.getByRole('group', { name: 'Shelter the Tomato' })).getByText('+15')).toBeInTheDocument()
  expect(within(sheet.getByRole('group', { name: 'Watering' })).getByRole('button', { name: 'Watered' })).toBeEnabled()
})

test('a water quest holds the water answers, and the sheet says why it is there', async () => {
  renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  const water = within(sheet.getByRole('group', { name: 'Water the Basil' }))

  expect(water.getByText(demoToday.quests[0].reason)).toBeInTheDocument()
  expect(water.getByRole('button', { name: 'Watered' })).toBeInTheDocument()
  expect(water.getByRole('button', { name: 'Soil still wet' })).toBeInTheDocument()
  expect(sheet.queryByText('No need to water today.')).not.toBeInTheDocument()
})

test("a pot's picture is drawn in the farm's season, as its plant stands outside", async () => {
  renderFarm()
  await openPot(BASIL, 'Basil')

  const season = seasonNow(demoGarden.latitude, demoGarden.timezone)
  await waitFor(() => expect(plantThumb).toHaveBeenCalledWith([expect.objectContaining({ id: expect.any(Number), name: 'Basil' })], expect.any(String), BASIL, { season, snug: true }))
})

test("a journal's picture is drawn in the farm's season too, like its pot's", async () => {
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  const season = seasonNow(demoGarden.latitude, demoGarden.timezone)
  const basil = [[expect.objectContaining({ name: 'Basil' })], expect.any(String), BASIL, { season, snug: true }]
  await waitFor(() => expect(plantThumb).toHaveBeenLastCalledWith(...basil))
  const drawn = plantThumb.mock.calls.length

  await user.click(sheet.getByRole('button', { name: /^Journal/ }))

  await waitFor(() => expect(plantThumb.mock.calls.length).toBeGreaterThan(drawn))
  expect(plantThumb).toHaveBeenLastCalledWith(...basil)
})

test('a resting pot says why and still takes a water answer', async () => {
  renderFarm()
  const sheet = await openPot(ALOE, 'Aloe')

  expect(sheet.getByText('You found the soil still wet.')).toBeInTheDocument()
  expect(sheet.getByText('No need to water today.')).toBeInTheDocument()
  expect(sheet.getByRole('button', { name: 'Watered' })).toBeEnabled()
})

test('Watered posts the answer, toasts the reward and the counter ticks to the new coins', async () => {
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/water', async ({ params, request }) => {
      posted(params.id, await request.json())
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Nice work. +10 coins.')
  expect(posted).toHaveBeenCalledExactlyOnceWith('1', { answer: 'watered', note: null })
  act(() => bridge.emit('visit-landed', { potId: BASIL, at: null }))
  await waitFor(() => expect(coins()).toHaveLength(5))
})

test('a watering on an earlier day sends that garden day, a step past the one-tap Watered', async () => {
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/water', async ({ request }) => {
      posted(await request.json())
      return HttpResponse.json({ ...demoAction, message: 'Logged as watered yesterday.' })
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  expect(sheet.queryByRole('list', { name: 'Watered on' })).not.toBeInTheDocument()
  await user.click(sheet.getByRole('button', { name: 'Watered on an earlier day?' }))
  const days = within(sheet.getByRole('list', { name: 'Watered on' }))
  expect(days.getAllByRole('button').map((day) => day.textContent)).toEqual(['Yesterday', 'Sat', 'Fri', 'Thu', 'Wed', 'Tue'])
  await user.click(days.getByRole('button', { name: 'Watered yesterday' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Logged as watered yesterday.')
  await user.click(days.getByRole('button', { name: 'Watered on Wednesday' }))
  await waitFor(() => expect(posted).toHaveBeenCalledTimes(2))
  expect(posted.mock.calls).toEqual([
    [{ answer: 'watered', note: null, on: '2026-06-14' }],
    [{ answer: 'watered', note: null, on: '2026-06-10' }],
  ])
})

function plantedOn(today: typeof demoToday, potId: number, day: string) {
  for (const pot of today.areas.flatMap(({ pots }) => pots)) if (pot.id === potId) pot.planted_on = day
}

test('an earlier day is offered only from the day the pot was planted', async () => {
  plantedOn(serveToday().today, BASIL, '2026-06-13')
  const user = renderFarm()

  const sheet = await openPot(BASIL, 'Basil')
  await user.click(sheet.getByRole('button', { name: 'Watered on an earlier day?' }))

  const days = within(sheet.getByRole('list', { name: 'Watered on' }))
  expect(days.getAllByRole('button').map((day) => day.textContent)).toEqual(['Yesterday', 'Sat'])
})

test('a pot planted today offers no earlier day', async () => {
  plantedOn(serveToday().today, BASIL, '2026-06-15')
  renderFarm()

  const sheet = await openPot(BASIL, 'Basil')

  expect(sheet.getByRole('button', { name: 'Watered' })).toBeInTheDocument()
  expect(sheet.queryByRole('button', { name: 'Watered on an earlier day?' })).not.toBeInTheDocument()
})

test('coins wait for the visit to land, arc from the pot, then the counter ticks and the ring fills', async () => {
  const farm = structuredClone(demoFarm)
  const reads = vi.fn()
  server.use(
    http.get('/api/farm', () => {
      reads()
      return HttpResponse.json(farm)
    }),
    http.post('/api/pots/:id/water', () => {
      farm.coins += 10
      farm.level_xp += 10
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  const level = () => document.querySelector('[data-level]')
  const read = reads.mock.calls.length

  await user.click(sheet.getByRole('button', { name: 'Watered' }))
  await screen.findByRole('status')
  await waitFor(() => expect(reads.mock.calls.length).toBeGreaterThan(read))

  expect(coins()).toHaveLength(0)
  expect(screen.getByText('120 coins')).toBeInTheDocument()
  expect(level()).toHaveAttribute('aria-label', 'Album: level 2, 106 experience to level 3')

  act(() => bridge.emit('visit-landed', { potId: BASIL, at: { x: 120, y: 340 } }))
  expect(coins()).toHaveLength(5)
  expect(coins()[2]).toHaveStyle({ left: '109px', top: '329px' })
  expect(screen.getByText('120 coins')).toBeInTheDocument()

  expect(await screen.findByText('130 coins')).toBeInTheDocument()
  expect(level()).toHaveAttribute('aria-label', 'Album: level 2, 106 experience to level 3')
  await waitFor(() => expect(level()).toHaveAttribute('aria-label', 'Album: level 2, 96 experience to level 3'))
  await waitFor(() => expect(coins()).toHaveLength(0))
})

test('with no visit to wait for, the coins fly from the answer as soon as the visits end', async () => {
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  act(() => bridge.emit('visits-pending', true))

  await user.click(sheet.getByRole('button', { name: 'Watered' }))
  await screen.findByRole('status')
  expect(coins()).toHaveLength(0)

  act(() => bridge.emit('visits-pending', false))
  expect(coins()).toHaveLength(5)
})

test('an answer tap gives a light buzz', async () => {
  const vibrate = vi.fn()
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true })
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  await waitFor(() => expect(vibrate).toHaveBeenCalledExactlyOnceWith(10))
  Reflect.deleteProperty(navigator, 'vibrate')
})

test('an unpaid answer sends no coins flying', async () => {
  server.use(http.post('/api/pots/:id/water', () => HttpResponse.json({ ...demoAction, coins_earned: 0 })))
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Soil still wet' }))

  await screen.findByRole('status')
  expect(coins()).toHaveLength(0)
})

test('every answer is disabled while one is pending, and Close is not', async () => {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/water', async () => {
      posted()
      await gate
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')
  const buttons = ['Watered', 'Soil still wet', 'Sheltered it', 'Looks good', "Something's off"].map((name) =>
    sheet.getByRole('button', { name }),
  )

  await user.click(buttons[0])

  await waitFor(() => expect(buttons[0]).toBeDisabled())
  for (const button of buttons) expect(button).toBeDisabled()
  expect(sheet.getByRole('button', { name: 'Close' })).toBeEnabled()
  release()
  await waitFor(() => expect(buttons[0]).toBeEnabled())
  expect(posted).toHaveBeenCalledOnce()
})

test.each([
  ['Sheltered it', 'Shelter the Tomato', '3', 'done'],
  ['Looks good', 'Look in on the Marigold', '5', 'looks_good'],
])('%s completes the quest under %s', async (button, title, questId, answer) => {
  const posted = vi.fn()
  server.use(
    http.post('/api/quests/:id/complete', async ({ params, request }) => {
      posted(params.id, await request.json())
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  await user.click(within(sheet.getByRole('group', { name: title })).getByRole('button', { name: button }))

  expect(await screen.findByRole('status')).toHaveTextContent(demoAction.message)
  expect(posted).toHaveBeenCalledExactlyOnceWith(questId, { answer, note: null })
})

test("the note opens from Add a note, goes with Something's off and clears after", async () => {
  const posted = vi.fn()
  const answer: ActionOut = { ...demoAction, message: 'Thanks for looking. +5 coins. Your note is saved.' }
  server.use(
    http.post('/api/quests/:id/complete', async ({ params, request }) => {
      posted(params.id, await request.json())
      return HttpResponse.json(answer)
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  await user.click(sheet.getByRole('button', { name: 'Add a note' }))
  expect(sheet.getByText('Save it on its own, or it goes with the next thing you log.')).toBeInTheDocument()
  await user.type(sheet.getByLabelText('Note (optional)'), ' Yellow lower leaves ')
  await user.click(
    within(sheet.getByRole('group', { name: 'Look in on the Marigold' })).getByRole('button', {
      name: "Something's off",
    }),
  )

  expect(await screen.findByRole('status')).toHaveTextContent(answer.message)
  expect(posted).toHaveBeenCalledExactlyOnceWith('5', { answer: 'something_off', note: 'Yellow lower leaves' })
  expect(sheet.getByLabelText('Note (optional)')).toHaveValue('')
})

test('a note saves on its own, clears and closes the box, and heads the history', async () => {
  const noted = vi.fn()
  const saved: HistoryEntry = {
    ...demoHistory[0],
    id: 9,
    action: 'noted',
    note: 'New buds on the lower stems',
    created_at: '2026-06-15T14:00:00Z',
  }
  server.use(
    http.post('/api/pots/:id/note', async ({ params, request }) => {
      noted(params.id, await request.json())
      server.use(http.get('/api/pots/:id/history', () => HttpResponse.json([saved, ...demoHistory])))
      return HttpResponse.json({ log_id: saved.id }, { status: 201 })
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  await user.click(sheet.getByRole('button', { name: 'Add a note' }))
  const save = sheet.getByRole('button', { name: 'Save note' })
  expect(save).toBeDisabled()
  await user.type(sheet.getByLabelText('Note (optional)'), '   ')
  expect(save).toBeDisabled()
  await user.type(sheet.getByLabelText('Note (optional)'), 'New buds on the lower stems ')
  await user.click(save)

  expect(await screen.findByRole('status')).toHaveTextContent('Note saved.')
  expect(noted).toHaveBeenCalledExactlyOnceWith(String(TOMATO), { note: 'New buds on the lower stems' })
  expect(sheet.getByLabelText('Note (optional)')).toHaveValue('')
  expect(sheet.getByRole('button', { name: 'Add a note' })).toHaveAttribute('aria-expanded', 'false')
  const history = within(await sheet.findByRole('list', { name: 'History' }))
  await waitFor(() => expect(history.getAllByRole('listitem')[0]).toHaveTextContent(/^Note.*New buds on the lower stems$/))
})

test("something's off asks what the plant shows over the pot sheet, which stays open", async () => {
  const symptoms = vi.fn()
  server.use(
    http.post('/api/plants/:id/symptoms', async ({ params, request }) => {
      symptoms(params.id, await request.json())
      return HttpResponse.json(demoThread)
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  await user.click(
    within(sheet.getByRole('group', { name: 'Look in on the Marigold' })).getByRole('button', {
      name: "Something's off",
    }),
  )
  const step = within(await screen.findByRole('dialog', { name: 'Look closer at the Marigold' }))
  await user.click(step.getByRole('button', { name: 'Drooping' }))

  expect(await step.findByText(demoThread.tip)).toBeInTheDocument()
  expect(symptoms).toHaveBeenCalledExactlyOnceWith('3', { symptom: 'drooping' })
  await user.click(step.getByRole('button', { name: 'Got it' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Look closer at the Marigold' })).not.toBeInTheDocument())
  expect(screen.getByRole('dialog', { name: 'Tomato, Marigold' })).toBeInTheDocument()
})

test('a 409 shows its message, refreshes today and keeps the note', async () => {
  const { today, reads } = serveToday()
  server.use(
    http.post('/api/quests/:id/complete', () => {
      today.quests[1].status = 'done'
      return HttpResponse.json({ detail: 'This quest is already closed.' }, { status: 409 })
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')
  await user.click(sheet.getByRole('button', { name: 'Add a note' }))
  await user.type(sheet.getByLabelText('Note (optional)'), 'Windy')
  reads.mockClear()

  await user.click(sheet.getByRole('button', { name: 'Sheltered it' }))

  expect(await sheet.findByRole('alert')).toHaveTextContent('This quest is already closed.')
  await waitFor(() => expect(sheet.queryByRole('button', { name: 'Sheltered it' })).not.toBeInTheDocument())
  expect(reads).toHaveBeenCalled()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(sheet.getByLabelText('Note (optional)')).toHaveValue('Windy')
})

test('a failed care action is sent once and shows the server message', async () => {
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/water', () => {
      posted()
      return HttpResponse.json({ detail: 'The garden is napping.' }, { status: 500 })
    }),
    http.get('/api/pots/:id/history', () => HttpResponse.json([])),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  expect(await sheet.findByRole('alert')).toHaveTextContent('The garden is napping.')
  expect(posted).toHaveBeenCalledOnce()
  expect(sheet.getByRole('button', { name: 'Watered' })).toBeEnabled()
})

test('closing the sheet while the request runs still shows the toast', async () => {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  server.use(
    http.post('/api/pots/:id/water', async () => {
      await gate
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Soil still wet' }))
  await user.click(sheet.getByRole('button', { name: 'Close' }))
  release()

  expect(await screen.findByRole('status')).toHaveTextContent(demoAction.message)
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('a pot watered today says so in its water card, and the buttons stay enabled', async () => {
  renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  const water = within(sheet.getByRole('group', { name: 'Water the Basil' }))

  expect(await water.findByText('Watered today.')).toBeInTheDocument()
  expect(water.getByRole('button', { name: 'Watered' })).toBeEnabled()
})

test.each<[string, HistoryEntry[]]>([
  ['watered yesterday', [{ ...demoHistory[0], created_at: '2026-06-15T03:30:00Z' }]],
  ['only checked today', [{ ...demoHistory[0], action: 'soil_wet' }]],
  ['with no history', []],
])('a pot %s has no Watered today. line', async (_, entries) => {
  server.use(http.get('/api/pots/:id/history', () => HttpResponse.json(entries)))
  renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await (entries.length ? sheet.findByRole('list', { name: 'History' }) : sheet.findByText('Nothing logged for this pot yet.'))

  expect(sheet.queryByText('Watered today.')).not.toBeInTheDocument()
})

test('the title and Close stay outside the part that scrolls', async () => {
  renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  const scrolls = (element: HTMLElement) => element.closest<HTMLElement>('.overflow-y-auto')

  expect(scrolls(sheet.getByRole('heading', { name: 'Basil' }))).toBeNull()
  expect(scrolls(sheet.getByRole('button', { name: 'Close' }))).toBeNull()
  expect(scrolls(sheet.getByRole('heading', { name: 'History' }))).not.toBeNull()
})

test('a photo can be added at any time and goes into the history', async () => {
  const uploaded = vi.fn()
  const history = vi.fn()
  server.use(
    http.post('/api/pots/:id/photo', async ({ params, request }) => {
      uploaded(params.id, (await request.formData()).get('file'))
      return HttpResponse.json({ log_id: 99, photo_url: demoPhoto.photo_url }, { status: 201 })
    }),
    http.get('/api/pots/:id/history', () => {
      history()
      return HttpResponse.json([])
    }),
  )
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:leaf' }))
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  const photo = sheet.getByLabelText('Add photo')

  expect(photo).toBeEnabled()
  expect(photo).toHaveAttribute('type', 'file')
  expect(photo).toHaveAttribute('accept', 'image/*')
  expect(photo).toHaveAttribute('capture', 'environment')
  await user.upload(photo, new File(['leaf'], 'leaf.jpg', { type: 'image/jpeg' }))

  expect(await sheet.findByText('Photo saved')).toBeInTheDocument()
  expect(uploaded).toHaveBeenCalledExactlyOnceWith('1', expect.objectContaining({ type: 'image/jpeg', size: 4 }))
  await waitFor(() => expect(history).toHaveBeenCalledTimes(2))
  expect(sheet.getByLabelText('Add photo')).toBeEnabled()
})

test('Journal in the pot sheet opens that plant’s journal, which clears its milestone badge on the farm', async () => {
  const farmReads = vi.fn()
  const seen = vi.fn()
  server.use(
    http.get('/api/farm', () => {
      farmReads()
      return HttpResponse.json(demoFarm)
    }),
    http.get('/api/plants/:id/journal', ({ params }) =>
      HttpResponse.json({
        plant: { id: Number(params.id), pot_id: BASIL, name: 'Basil', variety: null, species: 'Basil', stage: 'growing', yard: 'Balcony', since: null },
        photos: [],
        milestones: [],
        totals: { watered: 0, sheltered: 0, photos: 0, harvests: 0, picked: null, fed: 0 },
        threads: [],
      }),
    ),
    http.post('/api/plants/:id/journal/seen', ({ params }) => {
      seen(params.id)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  await waitFor(() => expect(farmReads).toHaveBeenCalled())
  const reads = farmReads.mock.calls.length

  await user.click(sheet.getByRole('button', { name: /^Journal/ }))

  expect(await screen.findByRole('dialog', { name: "Basil's journal" })).toBeInTheDocument()
  await waitFor(() => expect(seen).toHaveBeenCalledExactlyOnceWith('1'))
  await waitFor(() => expect(farmReads.mock.calls.length).toBeGreaterThan(reads))
})

test('a photo the server refuses shows its message', async () => {
  server.use(
    http.post('/api/pots/:id/photo', () =>
      HttpResponse.json({ detail: 'Photos can be at most 10 MB.' }, { status: 413 }),
    ),
  )
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:leaf' }))
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.upload(sheet.getByLabelText('Add photo'), new File(['leaf'], 'leaf.jpg', { type: 'image/jpeg' }))

  expect(await sheet.findByRole('alert')).toHaveTextContent('Photos can be at most 10 MB.')
  expect(sheet.queryByText('Photo saved')).not.toBeInTheDocument()
})

test('each plant has a stage control with the current stage chosen, and a change sends the patch', async () => {
  const { today } = serveToday()
  const patched = vi.fn()
  server.use(
    http.patch('/api/plants/:id', async ({ params, request }) => {
      patched(params.id, await request.json())
      today.areas[0].pots[1].plants[1].stage = 'growing'
      return HttpResponse.json(demoGarden.areas[0].pots[1].plants[1])
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')
  const marigold = within(sheet.getByRole('radiogroup', { name: 'Marigold stage' }))

  expect(
    within(sheet.getByRole('radiogroup', { name: 'Tomato stage' })).getByRole('radio', {
      name: 'Flowering or fruiting',
    }),
  ).toBeChecked()
  expect(marigold.getByRole('radio', { name: 'Seedling' })).toBeChecked()
  await user.click(marigold.getByRole('radio', { name: 'Growing' }))

  await waitFor(() => expect(patched).toHaveBeenCalledExactlyOnceWith('3', { stage: 'growing' }))
  await waitFor(() => expect(marigold.getByRole('radio', { name: 'Growing' })).toBeEnabled())
  expect(marigold.getByRole('radio', { name: 'Growing' })).toBeChecked()
})

test('a plant with a growth estimate says when to expect it, gently and as an estimate', async () => {
  renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')
  const plants = within(sheet.getByRole('region', { name: 'Plants' }))

  expect(plants.getAllByText(/^Expected:/)).toHaveLength(1)
  expect(plants.getByText('first fruit around July 20').parentElement).toHaveTextContent(
    'Expected: first fruit around July 20An estimate from typical growing times. Every plant keeps its own pace.',
  )
})

test('an estimate that leans on guessed seasons says so, and one the cold holds back gives no date', async () => {
  const { today } = serveToday()
  const [tomato, marigold] = today.areas[0].pots[1].plants
  Object.assign(tomato, { expected: 'first fruit around May 2027', expected_footing: 'seasons' })
  Object.assign(marigold, { expected: null, expected_footing: 'stalled' })
  renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')
  const plants = within(sheet.getByRole('region', { name: 'Plants' }))

  expect(plants.getByText('first fruit around May 2027').parentElement).toHaveTextContent(
    'Expected: first fruit around May 2027Growth is slow in the cold. This is a rough guess from typical seasons for this latitude, and it will sharpen as the garden records its own weather.',
  )
  expect(plants.getByText('Growth has stalled in the cold. An estimate will come when it warms up.')).toBeInTheDocument()
  expect(plants.queryByText('No growth estimate for this plant')).not.toBeInTheDocument()
})

test('an estimate that leans on the weather the garden has recorded says so', async () => {
  const { today } = serveToday()
  const [tomato] = today.areas[0].pots[1].plants
  Object.assign(tomato, { expected: 'first fruit around late May', expected_footing: 'records' })
  renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  expect(sheet.getByText('first fruit around late May').parentElement).toHaveTextContent(
    'An estimate from typical growing times and the weather this garden has recorded at this time of year. Every plant keeps its own pace.',
  )
})

test('the plants sit above the quests, and a plant with no estimate says what to expect instead', async () => {
  renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')
  const plants = sheet.getByRole('region', { name: 'Plants' })

  expect(plants.compareDocumentPosition(sheet.getByRole('group', { name: 'Shelter the Tomato' }))).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  )
  expect(within(plants).getByText('No growth estimate for this plant')).toBeInTheDocument()
})

test('the Sheltered switch sends the patch', async () => {
  const { today } = serveToday()
  const patched = vi.fn()
  server.use(
    http.patch('/api/pots/:id', async ({ params, request }) => {
      patched(params.id, await request.json())
      today.areas[0].pots[0].sheltered = true
      return HttpResponse.json(demoGarden.areas[0].pots[0])
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  const toggle = sheet.getByRole('switch', { name: 'Sheltered' })

  expect(toggle).not.toBeChecked()
  expect(toggle).toHaveAccessibleDescription('Moved indoors or under cover.')
  await user.click(toggle)

  await waitFor(() => expect(patched).toHaveBeenCalledExactlyOnceWith('1', { sheltered: true }))
  await waitFor(() => expect(toggle).toBeChecked())
})

test.each([
  [TOMATO, 'Tomato, Marigold'],
  [ROSEMARY, 'Rosemary'],
])('the Sheltered switch gives way to an open protect or bring-out quest on pot %i', async (potId, title) => {
  renderFarm()
  const sheet = await openPot(potId, title)
  const toggle = sheet.getByRole('switch', { name: 'Sheltered' })

  expect(toggle).toBeDisabled()
  expect(toggle).toHaveAccessibleDescription('Answer the quest above instead.')
})

test('an empty pot shows no care buttons', async () => {
  renderFarm()
  const sheet = await openPot(EMPTY, 'Empty pot')

  expect(sheet.getByText('This pot is empty. Tap Arrange to add a plant.')).toBeInTheDocument()
  expect(sheet.queryByRole('button', { name: 'Watered' })).not.toBeInTheDocument()
  expect(sheet.queryByLabelText('Add photo')).not.toBeInTheDocument()
  expect(sheet.getByRole('switch', { name: 'Sheltered' })).toBeInTheDocument()
})

test('history entries render as a timeline with their words and day', async () => {
  const asked = vi.fn()
  const entries: HistoryEntry[] = [
    { ...demoHistory[0], id: 9, action: 'soil_wet' },
    ...demoHistory.slice(1),
  ]
  server.use(
    http.get('/api/pots/:id/history', ({ params, request }) => {
      asked(params.id, new URL(request.url).search)
      return HttpResponse.json(entries)
    }),
  )
  renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  const items = within(await sheet.findByRole('list', { name: 'History' })).getAllByRole('listitem')

  expect(items).toHaveLength(entries.length)
  expect(sheet.queryByRole('button', { name: /^Show / })).toBeNull()
  expect(within(items[0]).getByText('Soil was still wet')).toBeInTheDocument()
  expect(within(items[0]).getByText('Today')).toBeInTheDocument()
  expect(within(items[1]).getByText('Yellow lower leaves.')).toBeInTheDocument()
  expect(within(items[1]).getByRole('link', { name: 'Photo' })).toHaveAttribute('href', demoPhoto.photo_url)
  expect(asked).toHaveBeenCalledExactlyOnceWith('2', '?limit=10')
})

test('a new toast replaces the one showing, and an answer\'s toast goes away after 6 seconds, with its Undo', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  server.use(
    http.post('/api/quests/:id/complete', ({ params }) =>
      HttpResponse.json({ ...demoAction, message: `Quest ${String(params.id)} paid.` }),
    ),
  )
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  await user.click(sheet.getByRole('button', { name: 'Sheltered it' }))
  expect(await screen.findByText('Quest 3 paid.')).toBeInTheDocument()
  await waitFor(() => expect(sheet.getByRole('button', { name: 'Looks good' })).toBeEnabled())
  await user.click(sheet.getByRole('button', { name: 'Looks good' }))
  expect(await screen.findByText('Quest 5 paid.')).toBeInTheDocument()
  expect(screen.getAllByRole('status').filter((element) => element.tagName === 'P')).toHaveLength(1)

  act(() => {
    vi.advanceTimersByTime(5000)
  })
  expect(screen.getByText('Quest 5 paid.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  act(() => {
    vi.advanceTimersByTime(1000)
  })
  expect(screen.queryByText('Quest 5 paid.')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
})

function serveUndo(respond = () => HttpResponse.json({ log_ids: [7], message: 'Undone. The quest is open again.' })) {
  const undone = vi.fn()
  server.use(
    http.post('/api/answers/undo', async ({ request }) => {
      undone(await request.json())
      return respond()
    }),
  )
  return undone
}

test('an answer tapped by mistake is undone from its toast: one request, and the quest card comes back with no coins on offer', async () => {
  const { today } = serveToday()
  const [water] = today.quests
  server.use(
    http.post('/api/pots/:id/water', () => {
      water.status = 'done'
      return HttpResponse.json({ ...demoAction, message: "Good check. +10 coins. I'll wait longer next time." })
    }),
  )
  const undone = serveUndo(() => {
    Object.assign(water, { status: 'open', reward_coins: 0 })
    return HttpResponse.json({ log_ids: [7], message: 'Undone. The quest is open again.' })
  })
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  expect(within(sheet.getByRole('group', { name: 'Water the Basil' })).getByText('+10')).toBeInTheDocument()

  await user.click(sheet.getByRole('button', { name: 'Soil still wet' }))
  expect(await screen.findByText("Good check. +10 coins. I'll wait longer next time.")).toBeInTheDocument()
  await waitFor(() => expect(sheet.queryByRole('group', { name: 'Water the Basil' })).not.toBeInTheDocument())
  await user.click(screen.getByRole('button', { name: 'Undo' }))

  expect(await screen.findByText('Undone. The quest is open again.')).toBeInTheDocument()
  expect(undone).toHaveBeenCalledExactlyOnceWith({ log_ids: [7] })
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()
  const card = within(await sheet.findByRole('group', { name: 'Water the Basil' }))
  expect(card.getByRole('button', { name: 'Watered' })).toBeEnabled()
  expect(card.queryByText(/^\+/)).not.toBeInTheDocument()
})

test('an undo the garden refuses says why in a toast, and reads today again', async () => {
  const { reads } = serveToday()
  serveUndo(() => HttpResponse.json({ detail: 'That was already undone.' }, { status: 409 }))
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  await user.click(sheet.getByRole('button', { name: 'Watered' }))
  const offered = await screen.findByRole('button', { name: 'Undo' })
  reads.mockClear()
  await user.click(offered)

  const refused = await screen.findByText('That was already undone.')

  expect(refused.closest('[role=status]')).toHaveAttribute('data-failed')
  await waitFor(() => expect(reads).toHaveBeenCalled())
})

test('Today lists open quests with rewards, then resting pots, then done quests, and badges the dock', async () => {
  const user = renderFarm()

  await waitFor(() => expect(screen.getByRole('button', { name: /^Today/ })).toHaveTextContent('4'))
  const today = await openToday(user)
  const list = within(today.getByRole('list', { name: "Today's quests" }))

  expect(list.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    expect.stringMatching(/^Water the Basil\+10/),
    expect.stringMatching(/^Shelter the Tomato\+15/),
    expect.stringMatching(/^Bring the Rosemary back out\+10/),
    expect.stringMatching(/^Look in on the Marigold\+5/),
    'Let the Aloe restYou found the soil still wet.',
    'Water the TomatoDone',
  ])
  expect(today.getByText('1 of 5 done')).toBeInTheDocument()
})

test('with every quest done the dock shows a soft check, never a 0', async () => {
  const { today } = serveToday()
  today.quests = today.quests.map((quest) => ({ ...quest, status: 'done' }))
  renderFarm()

  const button = await screen.findByRole('button', { name: /^Today/ })
  await waitFor(() => expect(button).toHaveTextContent('Today, all done'))
  expect(button).not.toHaveTextContent('0')
})

const COLD = { cause: 'cold', forecast: 'Down to 28°F tonight' } as const
const WIND = { cause: 'wind', forecast: 'Gusts of 34 mph today' } as const

function frostNight(headline = 'Frost tonight') {
  const served = serveToday()
  served.today.headline = headline
  served.today.quests = served.today.quests.map((quest): Quest => {
    if (quest.kind === 'bring_out') return { ...quest, kind: 'protect', title: 'Shelter the Rosemary', reward_coins: 15, ...COLD }
    return quest.kind === 'protect' ? { ...quest, ...COLD } : quest
  })
  return served
}

// Gusts for the Tomato and the Basil, frost for the Rosemary.
function windAndFrost() {
  const served = frostNight()
  const tomato = served.today.quests.find(({ pot_id, kind }) => pot_id === TOMATO && kind === 'protect')
  if (!tomato) throw new Error('no shelter quest')
  served.today.quests = [
    ...served.today.quests.map((quest) => (quest === tomato ? { ...quest, ...WIND } : quest)),
    { ...tomato, ...WIND, id: 300, pot_id: BASIL, plant_id: BASIL, title: 'Shelter the Basil' },
  ]
  return served
}

const chipsIn = (card: ReturnType<typeof within>, list: string) =>
  within(card.getByRole('list', { name: list })).getAllByRole('button').map((chip) => chip.textContent)

const allShelter = (headline: string) => `${headline}: shelter both pots`

test('a frost night with two pots to shelter offers one card above the list, for their summed pay', async () => {
  frostNight()
  const user = renderFarm()
  const today = await openToday(user)

  const card = within(await today.findByRole('group', { name: allShelter('Frost tonight') }))
  expect(card.getByText('+30')).toBeInTheDocument()
  expect(card.getByRole('button', { name: 'Sheltered them all' })).toBeInTheDocument()
  expect(card.getByRole('button', { name: "I'll do them one by one" })).toBeInTheDocument()
  expect(
    today.getByRole('group', { name: allShelter('Frost tonight') }).compareDocumentPosition(
      today.getByRole('list', { name: "Today's quests" }),
    ) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy()
})

test('the pots to shelter are listed in the card, not again in the list below', async () => {
  frostNight()
  const user = renderFarm()
  const today = await openToday(user)

  const pots = within(await today.findByRole('list', { name: 'Down to 28°F tonight' }))
  expect(pots.getAllByRole('button').map((button) => button.textContent)).toEqual([
    expect.stringMatching(/^Tomato, Marigold/),
    expect.stringMatching(/^Rosemary/),
  ])
  expect(today.queryByRole('button', { name: 'Sheltered it' })).not.toBeInTheDocument()
  expect(within(today.getByRole('list', { name: "Today's quests" })).queryByText(/^Shelter the/)).not.toBeInTheDocument()
})

test('a card for wind and frost lists each pot under its cause with the step for it, and no chip hides a reason', async () => {
  windAndFrost()
  const user = renderFarm()
  const today = await openToday(user)

  const card = within(await today.findByRole('group', { name: 'Shelter all 3 pots' }))
  expect(chipsIn(card, 'Gusts of 34 mph today')).toEqual([expect.stringMatching(/^Tomato, Marigold/), 'Basil'])
  expect(card.getByText('Move them out of the wind.')).toBeInTheDocument()
  expect(chipsIn(card, 'Down to 28°F tonight')).toEqual([expect.stringMatching(/^Rosemary/)])
  expect(card.getByText('Cover them or bring them in.')).toBeInTheDocument()
  for (const chip of card.getAllByRole('button')) expect(chip).not.toHaveAttribute('title')
})

test('pots to shelter from the wind are asked to be moved out of it, never covered', async () => {
  const { today: served } = frostNight()
  served.headline = null
  served.quests = served.quests.map((quest) => (quest.kind === 'protect' ? { ...quest, ...WIND } : quest))
  const user = renderFarm()
  const today = await openToday(user)

  const card = within(await today.findByRole('group', { name: 'Shelter both pots' }))
  expect(card.getAllByRole('list')).toHaveLength(1)
  expect(card.getByText('Move them out of the wind.')).toBeInTheDocument()
  expect(card.queryByText(/cover/i)).not.toBeInTheDocument()
})

test('the card says tomorrow night when the frost is tomorrow', async () => {
  const { today: served } = frostNight('Frost tomorrow night')
  served.quests = served.quests.map((quest) =>
    quest.kind === 'protect' ? { ...quest, forecast: 'Down to 26°F tomorrow night' } : quest,
  )
  const user = renderFarm()
  const today = await openToday(user)

  expect(await today.findByRole('group', { name: allShelter('Frost tomorrow night') })).toBeInTheDocument()
})

test.each(['Down to 23°F tomorrow night', 'Low of 23°F coming'])(
  'a frost headline for another night than "%s" stays off the card',
  async (forecast) => {
    const { today: served } = frostNight()
    served.quests = served.quests.map((quest) => (quest.kind === 'protect' ? { ...quest, forecast } : quest))
    const user = renderFarm()
    const today = await openToday(user)

    const card = within(await today.findByRole('group', { name: 'Shelter both pots' }))
    expect(card.getByText(`${forecast}.`)).toBeInTheDocument()
  },
)

test('a quest an undo opened again shows a quiet paid mark where its coins were', async () => {
  const { today: served } = serveToday()
  served.quests = served.quests.map((quest) => (quest.kind === 'water' ? { ...quest, reward_coins: 0, paid: true } : quest))
  const user = renderFarm()
  const today = await openToday(user)

  const [first] = await today.findAllByRole('group', { name: /^Water the/ })
  const card = within(first)
  expect(card.getByText('Paid')).toBeInTheDocument()
  expect(card.queryByText(/^\+\d/)).not.toBeInTheDocument()
})

test('one pot to shelter offers no card', async () => {
  const user = renderFarm()
  const today = await openToday(user)

  await today.findByRole('list', { name: "Today's quests" })
  expect(today.queryByRole('button', { name: 'Sheltered them all' })).not.toBeInTheDocument()
})

test('sheltering them all answers in one request, sends the farm each pot and the coins once, then the card goes', async () => {
  const { today: served } = frostNight()
  const posted = vi.fn()
  const answered = vi.fn()
  offs.push(bridge.on('quests-answered', answered))
  const paid = served.quests.filter(({ kind }) => kind === 'protect')
  server.use(
    http.post('/api/quests/protect/answer-all', () => {
      posted()
      served.quests = served.quests.map((quest) => (quest.kind === 'protect' ? { ...quest, status: 'done' } : quest))
      return HttpResponse.json({
        ...demoAction,
        coins_earned: 30,
        coins: 150,
        xp_earned: 30,
        message: 'Nice work. +30 coins.',
        answered: paid.map(({ id, pot_id }) => ({ quest_id: id, pot_id, result: { ...demoAction, coins_earned: 15 } })),
      })
    }),
  )
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(await today.findByRole('button', { name: 'Sheltered them all' }))

  await waitFor(() => expect(answered).toHaveBeenCalledExactlyOnceWith({ potIds: [TOMATO, ROSEMARY], kind: 'protect', care: 'sheltered' }))
  expect(posted).toHaveBeenCalledOnce()
  expect(await screen.findByText('Nice work. +30 coins.')).toBeInTheDocument()
  act(() => bridge.emit('visits-pending', true))
  act(() => bridge.emit('visit-landed', { potId: TOMATO, at: { x: 120, y: 340 } }))
  expect(coins()).toHaveLength(0)
  act(() => bridge.emit('visit-landed', { potId: ROSEMARY, at: { x: 220, y: 300 } }))
  expect(coins()).toHaveLength(5)
  await waitFor(() => expect(today.queryByRole('button', { name: 'Sheltered them all' })).not.toBeInTheDocument())
  expect(today.getByText(/^Shelter the Tomato/)).toBeInTheDocument()
})

test('sheltering them all is undone as one from its toast', async () => {
  const { today: served } = frostNight()
  const protects = served.quests.filter(({ kind }) => kind === 'protect')
  server.use(
    http.post('/api/quests/protect/answer-all', () => {
      protects.forEach((quest) => (quest.status = 'done'))
      return HttpResponse.json({
        ...demoAction,
        message: 'Nice work. +30 coins.',
        answered: protects.map(({ id, pot_id }, index) => ({ quest_id: id, pot_id, result: { ...demoAction, log_id: 20 + index } })),
      })
    }),
  )
  const undone = serveUndo(() => {
    protects.forEach((quest) => Object.assign(quest, { status: 'open', reward_coins: 0 }))
    return HttpResponse.json({ log_ids: [20, 21], message: 'Undone. The quests are open again.' })
  })
  const user = renderFarm()
  const today = await openToday(user)
  await user.click(await today.findByRole('button', { name: 'Sheltered them all' }))

  await user.click(await screen.findByRole('button', { name: 'Undo' }))

  expect(await screen.findByText('Undone. The quests are open again.')).toBeInTheDocument()
  expect(undone).toHaveBeenCalledExactlyOnceWith({ log_ids: [20, 21] })
  expect(await today.findByRole('button', { name: 'Sheltered them all' })).toBeEnabled()
})

test('undoing them all while he is still on his way drops his visits and shows the kept coins at once, with no flight or count up', async () => {
  const { today: served } = frostNight()
  const protects = served.quests.filter(({ kind }) => kind === 'protect')
  const farm = structuredClone(demoFarm)
  const reads = vi.fn()
  server.use(
    http.get('/api/farm', () => {
      reads()
      return HttpResponse.json(farm)
    }),
    http.post('/api/quests/protect/answer-all', () => {
      farm.coins += 30
      return HttpResponse.json({
        ...demoAction,
        coins_earned: 30,
        coins: farm.coins,
        xp_earned: 30,
        message: 'Nice work. +30 coins.',
        answered: protects.map(({ id, pot_id }, index) => ({
          quest_id: id,
          pot_id,
          result: { ...demoAction, coins_earned: 15, log_id: 20 + index },
        })),
      })
    }),
  )
  serveUndo(() => HttpResponse.json({ log_ids: [20, 21], message: 'Undone. The quests are open again, and their coins stay yours.' }))
  const undone = vi.fn()
  const off = bridge.on('answers-undone', undone)
  const shown = () => document.querySelector('[data-coins] > span:nth-of-type(2)')?.textContent
  const user = renderFarm()
  const today = await openToday(user)
  act(() => bridge.emit('visits-pending', true))
  const read = reads.mock.calls.length

  await user.click(await today.findByRole('button', { name: 'Sheltered them all' }))
  await waitFor(() => expect(reads.mock.calls.length).toBeGreaterThan(read))
  expect(screen.getByText('120 coins')).toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Undo' }))

  expect(await screen.findByText('Undone. The quests are open again, and their coins stay yours.')).toBeInTheDocument()
  expect(undone).toHaveBeenCalledExactlyOnceWith({ potIds: [TOMATO, ROSEMARY], care: 'sheltered' })
  expect(screen.getByText('150 coins')).toBeInTheDocument()
  expect(shown()).toBe('150')
  act(() => bridge.emit('visits-pending', false))
  expect(coins()).toHaveLength(0)
  expect(shown()).toBe('150')
  off()
})

test('a toast offers Undo only for the entries the garden would take back', async () => {
  const { today: served } = frostNight()
  const protects = served.quests.filter(({ kind }) => kind === 'protect')
  server.use(
    http.post('/api/pots/:id/water', () => HttpResponse.json({ ...demoAction, coins_earned: 0, can_undo: false, message: 'Logged.' })),
    http.post('/api/quests/protect/answer-all', () =>
      HttpResponse.json({
        ...demoAction,
        message: 'Nice work. +15 coins.',
        answered: protects.map(({ id, pot_id }, index) => ({
          quest_id: id,
          pot_id,
          result: { ...demoAction, log_id: 20 + index, can_undo: index > 0 },
        })),
      }),
    ),
  )
  const undone = serveUndo()
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))
  expect(await screen.findByText('Logged.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Undo' })).not.toBeInTheDocument()

  await user.click(sheet.getByRole('button', { name: 'Close' }))
  const today = await openToday(user)
  await user.click(await today.findByRole('button', { name: 'Sheltered them all' }))
  await user.click(await screen.findByRole('button', { name: 'Undo' }))

  await waitFor(() => expect(undone).toHaveBeenCalledExactlyOnceWith({ log_ids: [21] }))
})

test('sheltering a card of wind and frost answers every pot in it with one request', async () => {
  const { today: served } = windAndFrost()
  const posted = vi.fn()
  const answered = vi.fn()
  offs.push(bridge.on('quests-answered', answered))
  const paid = served.quests.filter(({ kind }) => kind === 'protect')
  server.use(
    http.post('/api/quests/protect/answer-all', async ({ request }) => {
      posted(await request.text())
      served.quests = served.quests.map((quest) => (quest.kind === 'protect' ? { ...quest, status: 'done' } : quest))
      return HttpResponse.json({
        ...demoAction,
        answered: paid.map(({ id, pot_id }) => ({ quest_id: id, pot_id, result: { ...demoAction, coins_earned: 15 } })),
      })
    }),
  )
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(await today.findByRole('button', { name: 'Sheltered them all' }))

  await waitFor(() =>
    expect(answered).toHaveBeenCalledExactlyOnceWith({ potIds: [TOMATO, ROSEMARY, BASIL], kind: 'protect', care: 'sheltered' }),
  )
  expect(posted).toHaveBeenCalledExactlyOnceWith('')
})

test('doing them one by one folds the card away and leaves the usual list', async () => {
  frostNight()
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(await today.findByRole('button', { name: "I'll do them one by one" }))

  expect(today.queryByRole('button', { name: 'Sheltered them all' })).not.toBeInTheDocument()
  expect(today.getAllByRole('button', { name: 'Sheltered it' })).toHaveLength(2)
})

function dryDay(potIds: number[]) {
  const served = serveToday()
  const water = demoToday.quests[0]
  served.today.quests = [
    ...served.today.quests.filter(({ kind }) => kind !== 'water'),
    ...potIds.map((potId, index) => ({ ...water, id: 100 + index, pot_id: potId, plant_id: potId, title: `Water pot ${potId}` })),
  ]
  return served
}

const BED = 700

// A raised bed's area in Today, holding the one pot its plantings share.
const bedArea = (served: ReturnType<typeof serveToday>) =>
  served.today.areas.push({
    ...served.today.areas[0],
    id: 60,
    name: 'Kitchen bed',
    kind: 'bed',
    pots: [{ ...served.today.areas[0].pots[0], id: BED, plants: [] }],
  })

test('a bed due for water beside two pots is counted as a bed, in the card and in the round', async () => {
  bedArea(dryDay([BASIL, TOMATO, BED]))
  const user = renderFarm()
  const today = await openToday(user)

  const card = within(await today.findByRole('group', { name: 'Water 2 pots and 1 bed' }))
  expect(within(card.getByRole('list', { name: 'Pots to water' })).getAllByRole('button').map((chip) => chip.textContent)).toEqual([
    'Basil',
    'Tomato, Marigold',
    'Kitchen bed',
  ])
  expect(today.getByRole('button', { name: /Start my round/ })).toHaveTextContent('3 pots and 1 bed')
})

test('two plantings of one bed to shelter on a frost night are one bed to shelter', async () => {
  const served = frostNight()
  const protect = served.today.quests.find(({ kind }) => kind === 'protect')
  if (!protect) throw new Error('no shelter quest')
  served.today.quests = [
    ...served.today.quests.filter(({ kind }) => kind !== 'protect'),
    { ...protect, id: 200, pot_id: BED, plant_id: 201 },
    { ...protect, id: 202, pot_id: BED, plant_id: 203 },
  ]
  bedArea(served)
  const user = renderFarm()
  const today = await openToday(user)

  const card = within(await today.findByRole('group', { name: 'Frost tonight: shelter the bed' }))
  expect(within(card.getByRole('list', { name: 'Down to 28°F tonight' })).getAllByRole('button').map((chip) => chip.textContent)).toEqual([
    'Kitchen bed',
  ])
})

test('a water group with one pot answered from its sheet stays one card for the pots still open', async () => {
  const { today: served } = dryDay([BASIL, TOMATO, ROSEMARY])
  served.quests = served.quests.map((quest) => (quest.pot_id === BASIL ? { ...quest, status: 'done' } : quest))
  const user = renderFarm()
  const today = await openToday(user)

  expect(await today.findByRole('group', { name: 'Water both pots' })).toBeInTheDocument()
  expect(today.queryByRole('button', { name: 'Watered' })).not.toBeInTheDocument()
  expect(today.getByText('4 jobs today')).toBeInTheDocument()
})

test('three pots due for water offer one card above the list, for their summed pay', async () => {
  dryDay([BASIL, TOMATO, ROSEMARY])
  const user = renderFarm()
  const today = await openToday(user)

  const card = within(await today.findByRole('group', { name: 'Water all 3 pots' }))
  expect(card.getByText('+30')).toBeInTheDocument()
  expect(card.getByText(/Found one still wet\? Open it from its chip\./)).toBeInTheDocument()
  expect(card.getByRole('button', { name: 'Watered them all' })).toBeInTheDocument()
  expect(card.getByRole('button', { name: "I'll do them one by one" })).toBeInTheDocument()
  expect(
    within(card.getByRole('list', { name: 'Pots to water' })).getAllByRole('button').map((chip) => chip.textContent),
  ).toEqual(['Basil', 'Tomato, Marigold', 'Rosemary'])
  expect(today.queryByRole('button', { name: 'Watered' })).not.toBeInTheDocument()
  expect(today.queryByRole('button', { name: 'Soil still wet' })).not.toBeInTheDocument()
})

test('two pots due for water keep their own cards', async () => {
  dryDay([BASIL, TOMATO])
  const user = renderFarm()
  const today = await openToday(user)

  expect(await today.findAllByRole('button', { name: 'Watered' })).toHaveLength(2)
  expect(today.queryByRole('button', { name: 'Watered them all' })).not.toBeInTheDocument()
})

test('watering them all on an earlier day sends the shown quests and that garden day', async () => {
  dryDay([BASIL, TOMATO, ROSEMARY])
  const posted = vi.fn()
  server.use(
    http.post('/api/quests/water/answer-all', async ({ request }) => {
      posted(await request.json())
      return HttpResponse.json({ ...demoAction, answered: [] })
    }),
  )
  const user = renderFarm()
  const today = await openToday(user)
  const card = within(await today.findByRole('group', { name: 'Water all 3 pots' }))

  await user.click(card.getByRole('button', { name: 'Watered on an earlier day?' }))
  await user.click(card.getByRole('button', { name: 'Watered yesterday' }))

  await waitFor(() => expect(posted).toHaveBeenCalledExactlyOnceWith({ quest_ids: [100, 101, 102], on: '2026-06-14' }))
})

test('watering them all answers the shown quests in one request, sends the farm each pot and the coins once', async () => {
  const { today: served } = dryDay([BASIL, TOMATO, ROSEMARY])
  const posted = vi.fn()
  const answered = vi.fn()
  offs.push(bridge.on('quests-answered', answered))
  server.use(
    http.post('/api/quests/water/answer-all', async ({ request }) => {
      posted(await request.json())
      const paid = served.quests.filter(({ kind }) => kind === 'water')
      served.quests = served.quests.map((quest) => (quest.kind === 'water' ? { ...quest, status: 'done' } : quest))
      return HttpResponse.json({
        ...demoAction,
        coins_earned: 30,
        coins: 150,
        xp_earned: 30,
        message: 'Nice work. +30 coins.',
        answered: paid.map(({ id, pot_id }) => ({ quest_id: id, pot_id, result: demoAction })),
      })
    }),
  )
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(await today.findByRole('button', { name: 'Watered them all' }))

  await waitFor(() =>
    expect(answered).toHaveBeenCalledExactlyOnceWith({ potIds: [BASIL, TOMATO, ROSEMARY], kind: 'water', care: 'watered' }),
  )
  expect(posted).toHaveBeenCalledExactlyOnceWith({ quest_ids: [100, 101, 102] })
  expect(await screen.findByText('Nice work. +30 coins.')).toBeInTheDocument()
  act(() => bridge.emit('visits-pending', true))
  act(() => bridge.emit('visit-landed', { potId: BASIL, at: { x: 120, y: 340 } }))
  act(() => bridge.emit('visit-landed', { potId: TOMATO, at: { x: 160, y: 320 } }))
  expect(coins()).toHaveLength(0)
  act(() => bridge.emit('visit-landed', { potId: ROSEMARY, at: { x: 220, y: 300 } }))
  expect(coins()).toHaveLength(5)
  await waitFor(() => expect(today.queryByRole('group', { name: 'Water all 3 pots' })).not.toBeInTheDocument())
  expect(['Water pot 1', 'Water pot 2', 'Water pot 4'].map((title) => today.getByText(title))).toHaveLength(3)
  expect(today.queryByRole('button', { name: 'Watered' })).not.toBeInTheDocument()
})

test('watering one by one folds the card away and brings back each pot with its own Soil still wet', async () => {
  dryDay([BASIL, TOMATO, ROSEMARY])
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(await today.findByRole('button', { name: "I'll do them one by one" }))

  expect(today.queryByRole('group', { name: 'Water all 3 pots' })).not.toBeInTheDocument()
  expect(today.getAllByRole('button', { name: 'Watered' })).toHaveLength(3)
  expect(today.getAllByRole('button', { name: 'Soil still wet' })).toHaveLength(3)
})

test('a chip on the water card opens its pot, where Soil still wet is answered', async () => {
  dryDay([BASIL, TOMATO, ROSEMARY])
  const user = renderFarm()
  const today = await openToday(user)

  const chips = within(await today.findByRole('list', { name: 'Pots to water' }))
  await user.click(chips.getByRole('button', { name: 'Basil' }))

  const sheet = within(await screen.findByRole('dialog', { name: 'Basil' }))
  expect(sheet.getByRole('button', { name: 'Soil still wet' })).toBeInTheDocument()
})

test('the card never speaks of loss, streaks or guilt', async () => {
  frostNight()
  const user = renderFarm()
  const today = await openToday(user)

  const card = await today.findByRole('group', { name: allShelter('Frost tonight') })
  expect(card.textContent).not.toMatch(/streak|lose|lost|loss|wilt|die|dead|miss|penalt|guilt|fail|don't forget|or else/i)
})

test('a quest is answered straight from Today without opening its pot', async () => {
  const posted = vi.fn()
  server.use(
    http.post('/api/quests/:id/complete', async ({ params, request }) => {
      posted(params.id, await request.json())
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(
    within(today.getByRole('group', { name: 'Bring the Rosemary back out' })).getByRole('button', {
      name: 'Brought it out',
    }),
  )

  expect(await screen.findByRole('status')).toHaveTextContent(demoAction.message)
  expect(posted).toHaveBeenCalledExactlyOnceWith('4', { answer: 'done', note: null })
})

test("a quest's title in Today opens its pot sheet", async () => {
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(today.getByRole('button', { name: 'Open Rosemary' }))

  expect(await screen.findByRole('dialog', { name: 'Rosemary' })).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Today' })).not.toBeInTheDocument())
})

test('a day with every quest answered is celebrated', async () => {
  const { today } = serveToday()
  today.quests = today.quests.map((quest) => ({ ...quest, status: 'done' }))
  const user = renderFarm()

  const panel = await openToday(user)

  expect(panel.getByText('All done for today')).toBeInTheDocument()
  expect(panel.getByText(/^You earned \d+ coins\./)).toBeInTheDocument()
})

test('says so kindly when today asks for nothing', async () => {
  const { today } = serveToday()
  today.quests = []
  today.areas[0].pots[2].rest_reason = null
  const user = renderFarm()

  const panel = await openToday(user)

  expect(panel.getByText('Nothing needs doing today.')).toBeInTheDocument()
})

function nextWater(today: typeof demoToday, days: Partial<Record<number, string>>) {
  for (const pot of today.areas.flatMap(({ pots }) => pots)) pot.next_water_on = days[pot.id] ?? null
}

test('an answered day says when the pots will next want water, naming the next two days', async () => {
  const { today } = serveToday()
  today.quests = today.quests.map((quest) => ({ ...quest, status: 'done' }))
  nextWater(today, { [BASIL]: '2026-06-16', [ALOE]: '2026-06-16', [ROSEMARY]: '2026-06-18', [TOMATO]: '2026-06-19' })
  const user = renderFarm()

  const panel = await openToday(user)

  expect(panel.getByText('Coming up, if the forecast holds: water the Basil and Aloe tomorrow, the Rosemary on Thursday.')).toBeInTheDocument()
})

test('an answered day with no watering in the forecast says so', async () => {
  const { today } = serveToday()
  today.quests = today.quests.map((quest) => ({ ...quest, status: 'done' }))
  const user = renderFarm()

  const panel = await openToday(user)

  expect(panel.getByText('No watering expected in the days ahead.')).toBeInTheDocument()
})

test('a day that asks for nothing still says what is coming up', async () => {
  const { today } = serveToday()
  today.quests = []
  today.areas[0].pots[2].rest_reason = null
  nextWater(today, { [ROSEMARY]: '2026-06-17' })
  const user = renderFarm()

  const panel = await openToday(user)

  expect(panel.getByText('Nothing asked of you')).toBeInTheDocument()
  expect(panel.getByText('Coming up, if the forecast holds: water the Rosemary on Wednesday.')).toBeInTheDocument()
})

test('a pot with no Water quest says about when it will next want water', async () => {
  const { today } = serveToday()
  nextWater(today, { [ALOE]: '2026-06-16' })
  renderFarm()

  const sheet = await openPot(ALOE, 'Aloe')

  expect(sheet.getByText('Next water about tomorrow. Log it whenever you water.')).toBeInTheDocument()
})

test('a pot with no next water in the forecast keeps the plain wording', async () => {
  serveToday()
  renderFarm()

  const sheet = await openPot(ALOE, 'Aloe')

  expect(sheet.getByText('Log it whenever you water.')).toBeInTheDocument()
})

function laptop(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'),
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal('innerWidth', width)
}

test('on a wide laptop Today is an open side panel, not a drawer, and it can be hidden to a pill', async () => {
  laptop(1600)
  const user = renderFarm()

  expect(await screen.findByRole('list', { name: "Today's quests" })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Today\d/ })).not.toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: "Hide today's quests" }))

  expect(screen.queryByRole('list', { name: "Today's quests" })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Today, 4 jobs' })).toHaveAttribute('aria-expanded', 'false')
})

test('on a narrower laptop Today starts as a pill that opens the panel', async () => {
  laptop(1280)
  const user = renderFarm()

  await user.click(await screen.findByRole('button', { name: 'Today, 4 jobs' }))

  expect(screen.getByRole('list', { name: "Today's quests" })).toBeInTheDocument()
})

// Three cards: shelter all 3 pots, water all 8 pots, and one look in.
function busyDay() {
  const served = serveToday()
  const [water, shelter, , look] = demoToday.quests
  served.today.quests = [
    ...[BASIL, TOMATO, ROSEMARY].map((potId, index) => ({ ...shelter, id: 200 + index, pot_id: potId })),
    ...Array.from({ length: 8 }, (_, index) => ({ ...water, id: 100 + index, pot_id: 100 + index, title: `Water pot ${index}` })),
    look,
  ]
  return served
}

test('Today counts the cards it shows, on the dock badge and in the header, and folding a group counts its pots', async () => {
  busyDay()
  const user = renderFarm()

  const dock = await screen.findByRole('button', { name: 'Today, 3 jobs' })
  expect(dock.querySelector('.tabular')).not.toHaveClass('bg-berry')
  const today = await openToday(user)
  expect(today.getByText('3 jobs today')).toBeInTheDocument()

  await user.click(
    within(today.getByRole('group', { name: 'Water all 8 pots' })).getByRole('button', { name: "I'll do them one by one" }),
  )

  expect(today.getByText('10 jobs today')).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(await screen.findByRole('button', { name: 'Today, 10 jobs' })).toBeInTheDocument()
})

test('the laptop pill counts the same cards in a calm badge, and keeps a folded group folded', async () => {
  laptop(1280)
  busyDay()
  const user = renderFarm()

  const pill = await screen.findByRole('button', { name: 'Today, 3 jobs' })
  expect(within(pill).getByText('3')).not.toHaveClass('bg-berry')
  await user.click(pill)
  await user.click(
    within(screen.getByRole('group', { name: 'Water all 8 pots' })).getByRole('button', { name: "I'll do them one by one" }),
  )
  await user.click(screen.getByRole('button', { name: "Hide today's quests" }))

  expect(screen.getByRole('button', { name: 'Today, 10 jobs' })).toBeInTheDocument()
})

test('watering them all is one of three jobs done', async () => {
  const { today: served } = busyDay()
  server.use(
    http.post('/api/quests/water/answer-all', () => {
      const paid = served.quests.filter(({ kind }) => kind === 'water')
      served.quests = served.quests.map((quest) => (quest.kind === 'water' ? { ...quest, status: 'done' } : quest))
      return HttpResponse.json({
        ...demoAction,
        answered: paid.map(({ id, pot_id }) => ({ quest_id: id, pot_id, result: demoAction })),
      })
    }),
  )
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(await today.findByRole('button', { name: 'Watered them all' }))

  expect(await today.findByText('1 of 3 done')).toBeInTheDocument()
  await user.keyboard('{Escape}')
  expect(await screen.findByRole('button', { name: 'Today, 2 jobs' })).toBeInTheDocument()
})

// jsdom lays nothing out, so the header and the Today panel are given their edges and everything else sits at the
// bottom of the window, covering nothing.
test('the farm is told which part of the view the HUD covers: under the header, and beside the Today panel', async () => {
  laptop(1600)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.tagName === 'HEADER') return new DOMRect(20, 16, 1560, 72)
    if (this.tagName === 'ASIDE') return new DOMRect(20, 104, 368, 500)
    return new DOMRect(0, window.innerHeight, 0, 0)
  })
  const insets = vi.fn()
  const off = bridge.on('set-view-inset', insets)
  renderFarm()

  await screen.findByRole('list', { name: "Today's quests" })
  await waitFor(() => expect(insets).toHaveBeenLastCalledWith({ left: 388, right: 0, top: 88, bottom: 0 }))
  off()
})

test('holding a pot outside arranging switches arranging on and says how to move it', async () => {
  const modes = vi.fn()
  const off = bridge.on('set-edit-mode', modes)
  renderFarm()
  await screen.findByRole('navigation', { name: 'Game' })

  act(() => bridge.emit('pot-long-press', BASIL))

  expect(await screen.findByText('Arranging is on. Drag the pot to a free square.')).toBeInTheDocument()
  expect(modes).toHaveBeenLastCalledWith(true)
  expect(screen.getByText('Arranging the garden')).toBeInTheDocument()
  off()
})

test('a right-click or long press on the farm opens the plant picker there, and says when nothing can grow', async () => {
  const user = renderFarm()
  await screen.findByRole('navigation', { name: 'Game' })

  act(() => bridge.emit('quick-add', { tile: { x: 3, y: 4 }, x: 200, y: 200, fits: false }))
  expect(await screen.findByText('Nothing can grow there. Pick free grass or an empty yard square.')).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Plant here' })).toBeNull()

  act(() => bridge.emit('quick-add', { tile: { x: 12, y: 20 }, x: 200, y: 200, fits: true }))
  const picker = await screen.findByRole('dialog', { name: 'Plant here' })
  await user.click(await within(picker).findByRole('button', { name: 'Basil' }))

  expect(await screen.findByText('Basil planted.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Plant here' })).toBeNull()
})

test('a pot moves to another yard from its sheet', async () => {
  const moved = vi.fn()
  server.use(
    http.post('/api/pots/:id/area', async ({ params, request }) => {
      moved(params.id, await request.json())
      return HttpResponse.json(demoGarden.areas[0].pots[0])
    }),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.selectOptions(sheet.getByRole('combobox', { name: 'Area' }), 'Balcony')

  await waitFor(() => expect(moved).toHaveBeenCalledExactlyOnceWith(String(BASIL), { area_id: 2 }))
})

test('an answered quest tells the farm which pot it was for and what care it got', async () => {
  const answered = vi.fn()
  const off = bridge.on('quest-answered', answered)
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  await waitFor(() => expect(answered).toHaveBeenCalledWith({ potId: BASIL, kind: 'water', care: 'watered' }))
  off()
})

test('the HUD shows the live temperature and condition, and its popover the day ahead', async () => {
  const user = renderFarm()

  expect(await screen.findByText('72°F, partly cloudy')).toBeInTheDocument()
  expect(screen.getByText('Windy today')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Weather details' }))

  const popover = within(await screen.findByRole('dialog', { name: '72°F' }))
  expect(popover.getByText('High 84°F, low tonight 58°F')).toBeInTheDocument()
  expect(popover.getByText('8 mph')).toBeInTheDocument()
  expect(popover.getByText('Season')).toBeInTheDocument()
  expect(popover.getByText(seasonLabel(seasonNow(40, 'America/Chicago')))).toBeInTheDocument()
})

test('?season= previews a season in the weather sheet, at a temperature that fits it', async () => {
  window.history.replaceState(null, '', '/?season=winter')
  const user = renderFarm()
  await user.click(await screen.findByRole('button', { name: 'Weather details' }))

  expect(within(await screen.findByRole('dialog', { name: '30°F' })).getByText('Mid-winter')).toBeInTheDocument()
})

test('with no live weather the HUD shows the forecast', async () => {
  server.use(
    http.get('/api/weather/now', () =>
      HttpResponse.json({ ...demoWeatherNow, condition: 'unknown', temperature_f: null, wind_mph: null, is_day: null }),
    ),
  )
  const { today } = serveToday()
  renderFarm()

  expect(await screen.findByText('High 84°F, low 58°F')).toBeInTheDocument()
  expect(today.weather).not.toBeNull()
})

test('the HUD says Weather unavailable when there is no weather at all', async () => {
  server.use(
    http.get('/api/weather/now', () =>
      HttpResponse.json({ ...demoWeatherNow, condition: 'unknown', temperature_f: null, wind_mph: null, is_day: null }),
    ),
  )
  const { today } = serveToday()
  today.weather = null
  renderFarm()

  expect(await screen.findByText('Weather unavailable')).toBeInTheDocument()
})

test('when today cannot be loaded the farm says so with Try again', async () => {
  server.use(http.get('/api/today', () => HttpResponse.json({ detail: 'The garden is napping.' }, { status: 500 })))
  const user = renderFarm()

  expect(await screen.findByRole('alert')).toHaveTextContent("Today's quests could not load. The garden is napping.")
  server.resetHandlers()
  await user.click(screen.getByRole('button', { name: 'Try again' }))

  await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
})

test('a garden with no areas points to Setup from the farm', async () => {
  server.use(http.get('/api/garden', () => HttpResponse.json({ ...demoGarden, areas: [] })))
  renderFarm()

  expect(await screen.findByText('Your garden has no areas yet')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Go to Setup' })).toHaveAttribute('href', '/setup')
})

test('the weather can be set by hand: it drives the farm, shows a Not live badge and is remembered', async () => {
  const sent = vi.fn()
  const off = bridge.on('set-weather', sent)
  const user = renderFarm()

  await user.click(await screen.findByRole('button', { name: 'Weather details' }))
  const popover = within(await screen.findByRole('dialog', { name: '72°F' }))
  expect(popover.getByRole('button', { name: /^Live weather/ })).toHaveAttribute('aria-pressed', 'true')
  await user.click(popover.getByRole('button', { name: 'Heavy rain' }))

  expect(screen.getByText('Not live')).toBeInTheDocument()
  const chip = screen.getByRole('button', { name: 'Weather details', hidden: true }).parentElement
  expect(chip).toHaveTextContent('Heavy rain')
  expect(chip).not.toHaveTextContent('72°F')
  await waitFor(() => expect(sent).toHaveBeenLastCalledWith(expect.objectContaining({ condition: 'heavy_rain' })))
  expect(window.localStorage.getItem('garden.weather-choice')).toBe('heavy_rain')

  await user.click(popover.getByRole('button', { name: 'Windy' }))
  await waitFor(() =>
    expect(sent).toHaveBeenLastCalledWith(expect.objectContaining({ condition: 'clear', wind_mph: 25 })),
  )
  await user.click(popover.getByRole('button', { name: /^Live weather/ }))
  await waitFor(() => expect(sent).toHaveBeenLastCalledWith(demoWeatherNow))
  expect(screen.queryByText('Not live')).not.toBeInTheDocument()
  off()
})

test("a chosen sky keeps today's real figures on the weather sheet, and the preview's way back brings Live back", async () => {
  const user = renderFarm()

  await user.click(await screen.findByRole('button', { name: 'Weather details' }))
  const popover = within(await screen.findByRole('dialog', { name: '72°F' }))
  await user.click(popover.getByRole('button', { name: 'Heavy rain' }))

  const today = popover.getByRole('region', { name: 'Today' })
  expect(today).toHaveAccessibleDescription('The real weather, not the chosen sky')
  expect(within(today).getByText('Wind now').nextSibling).toHaveTextContent('8 mph')
  expect(within(today).getByText('Forecast gusts')).toBeInTheDocument()
  await user.click(popover.getByRole('button', { name: 'Back to live weather' }))
  const live = popover.getByRole('button', { name: /^Live weather/ })
  expect(live).toHaveAttribute('aria-pressed', 'true')
  expect(live).toHaveFocus()
  expect(popover.queryByRole('button', { name: 'Back to live weather' })).not.toBeInTheDocument()
})

test('the yard switch lists the yards the farm reports, focuses the one chosen and follows the yard in view', async () => {
  const focused = vi.fn()
  const off = bridge.on('focus-yard', focused)
  const user = renderFarm()
  await screen.findByRole('navigation', { name: 'Game' })

  act(() =>
    bridge.emit('yards', [
      { areaId: 1, name: 'Front yard' },
      { areaId: 2, name: 'Balcony' },
    ]),
  )
  const yards = within(screen.getByRole('radiogroup', { name: 'Yards' }))
  expect(yards.getByRole('radio', { name: 'Front yard' })).toBeChecked()
  await user.click(yards.getByRole('radio', { name: 'Balcony' }))

  expect(focused).toHaveBeenCalledWith(2)
  expect(yards.getByRole('radio', { name: 'Balcony' })).toBeChecked()
  act(() => bridge.emit('yard-focused', 1))
  expect(yards.getByRole('radio', { name: 'Front yard' })).toBeChecked()
  off()
})

test('the dock has a Weather button that opens the weather sheet with a tile for every sky', async () => {
  const user = renderFarm()

  await user.click(await screen.findByRole('button', { name: 'Weather' }))

  const sheet = within(await screen.findByRole('dialog', { name: '72°F' }))
  expect(
    ['Clear', 'Cloudy', 'Fog', 'Drizzle', 'Rain', 'Heavy rain', 'Snow', 'Storm', 'Windy'].map((name) =>
      sheet.getByRole('button', { name }).getAttribute('aria-pressed'),
    ),
  ).toEqual(Array(9).fill('false'))
  expect(sheet.getByRole('button', { name: /^Live weather/ })).toHaveAttribute('aria-pressed', 'true')
})

// jsdom lays nothing out, so the sheet is given a height and the dock none: the bottom inset the farm hears is then
// exactly how much of the screen the open pot sheet covers, which shows where it is snapped.
function measureSheets() {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(800)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, window.innerHeight, 0, 0))
  const bottoms: number[] = []
  offs.push(bridge.on('set-view-inset', ({ bottom }) => bottoms.push(bottom)))
  return bottoms
}
const covering = (point: number) => point * window.innerHeight
const offs: (() => void)[] = []
afterEach(() => {
  offs.splice(0).forEach((off) => off())
  vi.restoreAllMocks()
})

test('a paid answer in a pot sheet dips that sheet so the coins can be seen, then the toast says so', async () => {
  const bottoms = measureSheets()
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  await waitFor(() => expect(bottoms.at(-1)).toBeCloseTo(covering(0.62)))

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Nice work. +10 coins.')
  await waitFor(() => expect(bottoms.at(-1)).toBeCloseTo(covering(0.34)))
})

test('on a laptop the farm is told the pot sheet covers the right of the view, and nothing once it closes', async () => {
  laptop(1280)
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(1000)
  const rights: number[] = []
  offs.push(bridge.on('set-view-inset', ({ right }) => rights.push(right)))
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  await waitFor(() => expect(rights.at(-1)).toBe(280))

  await user.click(sheet.getByRole('button', { name: 'Close' }))

  await waitFor(() => expect(rights.at(-1)).toBe(0))
})

test('a reward that lands after Today gave way to a pot sheet still toasts but never dips the pot sheet', async () => {
  const bottoms = measureSheets()
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  server.use(
    http.post('/api/quests/:id/complete', async () => {
      await gate
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(
    within(today.getByRole('group', { name: 'Bring the Rosemary back out' })).getByRole('button', {
      name: 'Brought it out',
    }),
  )
  await user.click(today.getByRole('button', { name: 'Open Rosemary' }))
  await screen.findByRole('dialog', { name: 'Rosemary' })
  await waitFor(() => expect(bottoms.at(-1)).toBeCloseTo(covering(0.62)))
  const since = bottoms.length
  release()

  expect(await screen.findByRole('status')).toHaveTextContent(demoAction.message)
  await new Promise((resolve) => setTimeout(resolve, 100))
  expect(bottoms.slice(since).filter((bottom) => Math.abs(bottom - covering(0.34)) < 1)).toEqual([])
  expect(bottoms.at(-1)).toBeCloseTo(covering(0.62))
})

test('a failed answer in Today keeps the title and shows the whole error without moving the buttons', async () => {
  const message = 'The garden is napping, and this message is long enough that it has to wrap onto a second line.'
  server.use(http.post('/api/quests/:id/complete', () => HttpResponse.json({ detail: message }, { status: 500 })))
  const user = renderFarm()
  const today = await openToday(user)
  const quest = within(today.getByRole('group', { name: 'Bring the Rosemary back out' }))
  const buttons = quest.getAllByRole('button')

  await user.click(quest.getByRole('button', { name: 'Brought it out' }))

  expect(await quest.findByRole('alert')).toHaveTextContent(message)
  expect(quest.getByRole('button', { name: 'Open Rosemary' })).toHaveTextContent('Bring the Rosemary back out')
  expect(quest.getAllByRole('button')).toEqual(buttons)
  expect(quest.getByRole('button', { name: 'Brought it out' })).toBeEnabled()
})

test('the farm hears how much the Today sheet covers through a visit, and again as it rises back after it', async () => {
  const bottoms = measureSheets()
  const user = renderFarm()
  await screen.findByRole('navigation', { name: 'Game' })
  await waitFor(() => expect(bottoms).not.toEqual([]))

  const today = await openToday(user)
  await waitFor(() => expect(bottoms.at(-1)).toBeCloseTo(covering(0.62)))
  act(() => bridge.emit('visits-pending', true))
  await waitFor(() => expect(bottoms.at(-1)).toBeCloseTo(covering(0.34)))
  act(() => bridge.emit('visits-pending', false))
  await waitFor(() => expect(bottoms.at(-1)).toBeCloseTo(covering(0.62)))
  await user.click(today.getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(bottoms.at(-1)).toBe(0))
})

test('an answer that reaches a level shows its toast, lets the visit finish, then celebrates and opens the shop on what is new', async () => {
  const celebrations = vi.fn()
  const offs = [
    bridge.on('celebrate', celebrations),
    bridge.on('quest-answered', () => bridge.emit('visits-pending', true)),
  ]
  server.use(
    http.post('/api/pots/:id/water', () => HttpResponse.json(demoAction), { once: true }),
    http.post('/api/pots/:id/water', () =>
      HttpResponse.json({
        ...demoAction,
        leveled_up: true,
        unlocked: ['lantern', 'bench', 'floor lamp'],
        level: 3,
        level_xp: 4,
        next_level_xp: 150,
      }),
    ),
  )
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')
  const card = () => screen.queryByRole('dialog', { name: 'Level 3' })

  await user.click(sheet.getByRole('button', { name: 'Watered' }))
  await screen.findByText(demoAction.message)
  act(() => bridge.emit('visits-pending', false))
  await user.click(sheet.getByRole('button', { name: 'Watered' }))
  expect(await screen.findByRole('status')).toHaveTextContent(demoAction.message)
  expect(card()).not.toBeInTheDocument()

  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument(), { timeout: 7000 })
  expect(card()).not.toBeInTheDocument()
  expect(celebrations).not.toHaveBeenCalled()

  act(() => bridge.emit('visits-pending', false))
  expect(coins().length).toBeGreaterThan(0)
  expect(card()).not.toBeInTheDocument()
  const shown = within(await screen.findByRole('dialog', { name: 'Level 3' }, { timeout: 3000 }))
  expect(coins()).toHaveLength(0)
  await waitFor(() => expect(celebrations).toHaveBeenCalledOnce())
  expect(shown.getByRole('list')).toHaveTextContent('LanternBenchFloor lamp')
  expect(shown.getByText(/anywhere to close/)).toBeInTheDocument()
  await user.click(shown.getByRole('button', { name: 'See it in the shop' }))

  const shop = await screen.findByRole('dialog', { name: 'Shop' })
  expect(
    [...shop.querySelectorAll<HTMLElement>('[data-focus]')].map((item) => within(item).getByText(/Lantern|Bench/).textContent),
  ).toEqual(['Lantern', 'Bench'])
  await waitFor(() => expect(card()).not.toBeInTheDocument())
  offs.forEach((off) => off())
}, 15_000)

test('the album beside the coins opens on the level', async () => {
  const user = renderFarm()

  await user.click(await screen.findByRole('button', { name: 'Album: level 2, 106 experience to level 3' }))

  const sheet = await screen.findByRole('dialog', { name: 'Album' })
  expect(within(sheet).getByRole('region', { name: 'New in the shop at level 3' })).toHaveTextContent('LanternBench')
})

test('an indoor piece on the level page opens the shop on the cottage', async () => {
  const user = renderFarm()

  await user.click(await screen.findByRole('button', { name: 'Album: level 2, 106 experience to level 3' }))
  await user.click(await screen.findByRole('button', { name: 'See Floor lamp in the shop' }))

  const shop = await screen.findByRole('dialog', { name: 'Shop' })
  expect(within(shop).getByRole('radio', { name: 'Cottage' })).toBeChecked()
})

test('a fruiting plant takes Picked and says how many: it counts the harvest, toasts the tally and pays no coins', async () => {
  const journal = structuredClone(demoJournal)
  const picked = vi.fn()
  server.use(
    http.post('/api/plants/:id/picked', async ({ params, request }) => {
      picked(params.id, await request.json())
      journal.totals = { ...journal.totals, harvests: 4, picked: 7 }
      return HttpResponse.json({ log_id: 31, harvests: 4, picked: 7, milestone: null, message: 'Tomato: 7 picked.' })
    }),
    http.get('/api/plants/:id/journal', () => HttpResponse.json(journal)),
  )
  const offered = vi.fn()
  const off = bridge.on('offer-plant', offered)
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')
  const harvest = within(sheet.getByRole('region', { name: 'Tomato harvest' }))
  expect(sheet.queryByRole('region', { name: 'Marigold harvest' })).not.toBeInTheDocument()
  expect(await harvest.findByText('3 harvests')).toBeInTheDocument()

  await user.click(harvest.getByRole('button', { name: 'Picked' }))
  const count = harvest.getByRole('textbox', { name: 'How many did you pick?' })
  expect(count).toHaveValue('1')
  await user.clear(count)
  await user.type(count, '6')
  await user.click(harvest.getByRole('button', { name: 'One more' }))
  await user.click(harvest.getByRole('button', { name: 'Save' }))

  expect(await harvest.findByText('7 picked, 4 harvests')).toBeInTheDocument()
  expect(picked).toHaveBeenCalledExactlyOnceWith('2', { lot: false, count: 7 })
  expect(harvest.queryByRole('form', { name: 'How many did you pick?' })).not.toBeInTheDocument()
  expect(await screen.findByText('Tomato: 7 picked. Added to the larder.')).toBeInTheDocument()
  expect(coins()).toHaveLength(0)
  expect(offered).not.toHaveBeenCalled()
  off()
})

test('Skip logs a pick without saying how many', async () => {
  const sent = vi.fn()
  server.use(
    http.post('/api/plants/:id/picked', async ({ request }) => {
      sent(await request.json())
      return HttpResponse.json({ log_id: 31, harvests: 4, picked: null, milestone: null, finished: false, message: 'Tomato: 4 picked.' })
    }),
  )
  const user = renderFarm()
  const harvest = within((await openPot(TOMATO, 'Tomato, Marigold')).getByRole('region', { name: 'Tomato harvest' }))

  await user.click(harvest.getByRole('button', { name: 'Picked' }))
  expect(harvest.getByRole('button', { name: 'Picked' })).toHaveAttribute('aria-expanded', 'true')
  await user.click(harvest.getByRole('button', { name: 'Skip' }))

  await waitFor(() => expect(sent).toHaveBeenCalledExactlyOnceWith({ lot: false }))
  expect(await screen.findByText('Tomato: 4 picked. Added to the larder.')).toBeInTheDocument()
})

test('a plant that gives no harvest has no harvest card', async () => {
  renderFarm()
  const sheet = await openPot(ALOE, 'Aloe')
  expect(sheet.queryByRole('region', { name: 'Aloe harvest' })).not.toBeInTheDocument()
})

test('a leaf crop takes Harvested, and its first harvest is celebrated as a first harvest', async () => {
  const cut = structuredClone(demoToday)
  for (const area of cut.areas) for (const pot of area.pots) for (const plant of pot.plants) if (pot.id === BASIL) Object.assign(plant, { harvest: 'cut', harvest_now: 'cut' })
  server.use(
    http.get('/api/today', () => HttpResponse.json(cut)),
    http.post('/api/plants/:id/picked', () =>
      HttpResponse.json({ log_id: 31, harvests: 1, picked: null, milestone: 'first_harvest', finished: false, message: 'Basil: 1 harvest so far.' }),
    ),
  )
  const offered = vi.fn()
  const off = bridge.on('offer-plant', offered)
  const user = renderFarm()
  const sheet = await openPot(BASIL, 'Basil')

  await user.click(within(sheet.getByRole('region', { name: 'Basil harvest' })).getByRole('button', { name: 'Harvested' }))
  expect(sheet.queryByText('How many did you pick?')).not.toBeInTheDocument()
  await waitFor(() => expect(offered).toHaveBeenCalledOnce())
  act(() => bridge.emit('plant-grew', { ...offered.mock.calls[0][0], name: 'Basil', stage: 'growing' }))

  expect(await screen.findByText("Basil's first harvest")).toBeInTheDocument()
  off()
})

test('one plant taken whole has only a confirm, which harvests the lot', async () => {
  const whole = structuredClone(demoToday)
  for (const area of whole.areas)
    for (const pot of area.pots) for (const plant of pot.plants) if (pot.id === BASIL) Object.assign(plant, { harvest: 'whole', harvest_now: 'whole', harvest_ends: true })
  const sent = vi.fn()
  server.use(
    http.get('/api/today', () => HttpResponse.json(whole)),
    http.post('/api/plants/:id/picked', async ({ request }) => {
      sent(await request.json())
      return HttpResponse.json({ log_id: 31, harvests: 4, picked: null, milestone: null, finished: true, message: 'Basil: the whole crop harvested.' })
    }),
  )
  const user = renderFarm()
  const harvest = within((await openPot(BASIL, 'Basil')).getByRole('region', { name: 'Basil harvest' }))

  expect(harvest.getByText('Taken whole, once')).toBeInTheDocument()
  expect(harvest.getAllByRole('button').map((button) => button.textContent)).toEqual(['Harvested'])
  await user.click(harvest.getByRole('button', { name: 'Harvested' }))
  expect(harvest.getByRole('group', { name: 'Harvested' })).toHaveTextContent('Harvested the Basil? That ends the plant.')
  await user.click(within(harvest.getByRole('group', { name: 'Harvested' })).getByRole('button', { name: 'Harvested' }))

  await waitFor(() => expect(sent).toHaveBeenCalledExactlyOnceWith({ lot: true }))
  expect(await screen.findByText('Basil: the whole crop harvested. Added to the larder.')).toBeInTheDocument()
})

test('a first fruit during a season preview plays on the pot but promises no postcard', async () => {
  window.history.replaceState(null, '', '/?season=winter')
  server.use(
    http.post('/api/plants/:id/picked', () =>
      HttpResponse.json({ log_id: 31, harvests: 1, picked: null, milestone: 'first_fruit', message: 'Tomato: 1 picked.' }),
    ),
  )
  const offered = vi.fn()
  const off = bridge.on('offer-plant', offered)
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  await user.click(within(sheet.getByRole('region', { name: 'Tomato harvest' })).getByRole('button', { name: 'Picked' }))
  await user.click(within(sheet.getByRole('region', { name: 'Tomato harvest' })).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(offered).toHaveBeenCalledOnce())
  act(() => bridge.emit('plant-grew', { potId: TOMATO, plantId: 2, name: 'Tomato', stage: 'blooming' }))

  expect(await screen.findByText("Tomato's first fruit")).toBeInTheDocument()
  expect(screen.queryByText(/postcard/i)).not.toBeInTheDocument()
  off()
})

test('a first harvest that ends the plant during a season preview names the milestone but promises no postcard', async () => {
  window.history.replaceState(null, '', '/?season=winter')
  const whole = structuredClone(demoToday)
  for (const area of whole.areas)
    for (const pot of area.pots) for (const plant of pot.plants) if (pot.id === BASIL) Object.assign(plant, { harvest: 'whole', harvest_now: 'whole', harvest_ends: true })
  const posted = vi.fn()
  server.use(
    http.get('/api/today', () => HttpResponse.json(whole)),
    http.get('/api/plants/:id/journal', () => HttpResponse.json({ ...demoJournal, totals: { ...demoJournal.totals, harvests: 0 } })),
    http.post('/api/plants/:id/picked', () =>
      HttpResponse.json({ log_id: 31, harvests: 1, picked: null, milestone: 'first_harvest', finished: true, message: 'Basil: the whole crop harvested.' }),
    ),
    http.post('/api/postcards', () => {
      posted()
      return new HttpResponse(null, { status: 201 })
    }),
  )
  const off = bridge.on('snap-moment', ({ take }) => take(document.createElement('canvas')))
  const user = renderFarm()
  const harvest = within((await openPot(BASIL, 'Basil')).getByRole('region', { name: 'Basil harvest' }))

  await user.click(harvest.getByRole('button', { name: 'Harvested' }))
  await user.click(within(harvest.getByRole('group', { name: 'Harvested' })).getByRole('button', { name: 'Harvested' }))

  expect(await screen.findByText("Basil's first harvest.")).toBeInTheDocument()
  expect(screen.queryByText(/postcard/i)).not.toBeInTheDocument()
  expect(posted).not.toHaveBeenCalled()
  off()
})

test('the first pick asks the farm for the plant, and its first fruit plays on the pot and snaps a postcard', async () => {
  server.use(
    http.post('/api/plants/:id/picked', () =>
      HttpResponse.json({ log_id: 31, harvests: 1, picked: null, milestone: 'first_fruit', message: 'Tomato: 1 picked.' }),
    ),
  )
  const offered = vi.fn()
  const shown = vi.fn()
  const snapped = vi.fn()
  const offs = [bridge.on('offer-plant', offered), bridge.on('show-milestone', shown), bridge.on('snap-moment', snapped)]
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  await user.click(within(sheet.getByRole('region', { name: 'Tomato harvest' })).getByRole('button', { name: 'Picked' }))
  await user.click(within(sheet.getByRole('region', { name: 'Tomato harvest' })).getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(offered).toHaveBeenCalledExactlyOnceWith({ potId: TOMATO, plantId: 2 }))
  act(() => bridge.emit('plant-grew', { potId: TOMATO, plantId: 2, name: 'Tomato', stage: 'blooming' }))

  expect(await screen.findByText("Tomato's first fruit")).toBeInTheDocument()
  expect(screen.getByText('A postcard for your Album')).toBeInTheDocument()
  await waitFor(() => expect(shown).toHaveBeenCalledWith({ potId: TOMATO, plantId: 2, milestone: 'first_fruit' }))
  await waitFor(() => expect(snapped).toHaveBeenCalledWith(expect.objectContaining({ potId: TOMATO })))
  offs.forEach((off) => off())
})

test('a first fruit the farm cannot picture, its context lost, still plays and keeps no postcard', async () => {
  const posted = vi.fn()
  server.use(
    http.post('/api/plants/:id/picked', () =>
      HttpResponse.json({ log_id: 31, harvests: 1, picked: null, milestone: 'first_fruit', message: 'Tomato: 1 picked.' }),
    ),
    http.post('/api/postcards', () => {
      posted()
      return HttpResponse.json(demoPostcards[0], { status: 201 })
    }),
  )
  const snapped = vi.fn()
  const off = bridge.on('snap-moment', ({ take }) => {
    snapped()
    take(null)
  })
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')

  await user.click(within(sheet.getByRole('region', { name: 'Tomato harvest' })).getByRole('button', { name: 'Picked' }))
  await user.click(within(sheet.getByRole('region', { name: 'Tomato harvest' })).getByRole('button', { name: 'Save' }))
  act(() => bridge.emit('plant-grew', { potId: TOMATO, plantId: 2, name: 'Tomato', stage: 'blooming' }))

  expect(await screen.findByText("Tomato's first fruit")).toBeInTheDocument()
  await waitFor(() => expect(snapped).toHaveBeenCalledOnce())
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  expect(posted).not.toHaveBeenCalled()
  off()
})

test('a stage change that brings the first flower plays it in place of the growth line', async () => {
  const { today } = serveToday()
  server.use(
    http.patch('/api/plants/:id', () => {
      today.areas[0].pots[1].plants[1].stage = 'blooming'
      return HttpResponse.json({ ...demoGarden.areas[0].pots[1].plants[1], stage: 'blooming', milestone: 'first_flower' })
    }),
  )
  const offered = vi.fn()
  const off = bridge.on('offer-plant', offered)
  const user = renderFarm()
  const sheet = await openPot(TOMATO, 'Tomato, Marigold')
  const marigold = within(sheet.getByRole('radiogroup', { name: 'Marigold stage' }))

  await user.click(marigold.getByRole('radio', { name: 'Flowering or fruiting' }))
  await waitFor(() => expect(marigold.getByRole('radio', { name: 'Flowering or fruiting' })).toBeChecked())
  act(() => bridge.emit('plant-grew', { potId: TOMATO, plantId: 3, name: 'Marigold', stage: 'blooming' }))

  expect(await screen.findByText("Marigold's first flower")).toBeInTheDocument()
  expect(screen.queryByText(/^Marigold (started|is)/)).not.toBeInTheDocument()
  expect(offered).not.toHaveBeenCalled()
  off()
})

test('a done row names its plant apart from one of the same name and opens the pot that plant is in', async () => {
  const { today: served } = serveToday()
  served.quests = served.quests.map((quest) =>
    quest.id === 5 ? { ...quest, status: 'done', title: 'Look in on the Marigold (Greenhouse)' } : quest,
  )
  const user = renderFarm()
  const today = await openToday(user)

  await user.click(await today.findByRole('button', { name: /^Look in on the Marigold \(Greenhouse\)/ }))

  expect(await screen.findByRole('dialog', { name: 'Tomato, Marigold' })).toBeInTheDocument()
})
