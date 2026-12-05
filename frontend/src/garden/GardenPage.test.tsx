import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { ActionOut, HistoryEntry, QuestKind } from '../api/types'
import { GardenPage } from './GardenPage'
import { demoAction, demoGarden, demoHistory, demoPhoto, demoToday, server } from '../test/handlers'

const BASIL = 'Basil, column 1, row 1'
const TOMATO = 'Tomato, Marigold, column 3, row 2'
const ALOE = 'Aloe, column 5, row 3'
const ROSEMARY = 'Rosemary, column 2, row 1'
const EMPTY = 'Empty pot, column 1, row 3'

const device = vi.hoisted(() => ({ webgl: true }))

vi.mock('../world', async (importOriginal) => {
  const THREE = await import('three')
  const world = await importOriginal<typeof import('../world')>()
  return {
    ...world,
    createStage: () => {
      if (!device.webgl) throw new world.NoWebGL()
      return {
        scene: new THREE.Scene(),
        camera: new THREE.PerspectiveCamera(35, 1, 0.05, 400),
        frame() {},
        pick: () => null,
        onTick: () => () => {},
        invalidate() {},
        pause() {},
        dispose() {},
      }
    },
  }
})

afterEach(() => {
  vi.useRealTimers()
  device.webgl = true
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

function renderGarden() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <p data-coins />
        <GardenPage timezone={demoGarden.timezone} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup({ pointerEventsCheck: 0 })
}

async function openPot(user: ReturnType<typeof userEvent.setup>, pot: string, title: string) {
  await user.click(await screen.findByRole('button', { name: pot }))
  return within(screen.getByRole('dialog', { name: title }))
}

const markers = (pot: HTMLElement) => {
  const described = pot.getAttribute('aria-describedby')
  return described ? (document.getElementById(described)?.textContent?.split(', ') ?? []) : []
}

test('shows a water marker on a pot with an open water quest', async () => {
  renderGarden()

  expect(await screen.findByRole('button', { name: BASIL }, { timeout: 5000 })).toHaveAccessibleDescription(
    'Water quest',
  )
  expect(screen.getByRole('tab', { name: 'Front yard' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tab', { name: 'Balcony' })).toHaveAttribute('aria-selected', 'false')
})

test('shows the rest marker and reason', async () => {
  renderGarden()

  expect(markers(await screen.findByRole('button', { name: ALOE }))).toEqual(['Resting'])
  expect(screen.getByText('You found the soil still wet.')).toBeInTheDocument()
})

test.each<[QuestKind[], string]>([
  [['water', 'protect'], 'Protect quest'],
  [['look_in', 'bring_out', 'water'], 'Water quest'],
  [['look_in', 'bring_out'], 'Bring out quest'],
  [['look_in'], 'Look in quest'],
])('a resting pot with open %s quests shows only the %s marker', async (kinds, marker) => {
  const { today } = serveToday()
  today.areas[0].pots[0].rest_reason = 'Rain reached this pot yesterday.'
  today.quests = kinds.map((kind, index) => ({ ...demoToday.quests[0], id: index + 1, kind }))
  renderGarden()

  expect(markers(await screen.findByRole('button', { name: BASIL }))).toEqual([marker])
})

test('a pot whose quests are all done shows no marker', async () => {
  const { today } = serveToday()
  today.quests = today.quests.map((quest) => ({ ...quest, status: 'done' }))
  renderGarden()

  expect(markers(await screen.findByRole('button', { name: TOMATO }))).toEqual([])
})

test('the cover shows on a sheltered pot', async () => {
  const user = renderGarden()

  await user.click(await screen.findByRole('tab', { name: 'Balcony' }))

  expect(markers(screen.getByRole('button', { name: ROSEMARY }))).toEqual(['Sheltered', 'Bring out quest'])
  expect(markers(screen.getByRole('button', { name: EMPTY }))).toEqual([])
  expect(screen.queryByRole('button', { name: BASIL })).not.toBeInTheDocument()
})

test('only pots are buttons on the map', async () => {
  renderGarden()

  await screen.findByRole('button', { name: BASIL })

  expect(screen.getAllByRole('button', { name: /, column \d+, row \d+$/ })).toHaveLength(3)
})

test('without WebGL the scene is a plain message and the list still answers', async () => {
  device.webgl = false
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/water', async ({ params, request }) => {
      posted(params.id, await request.json())
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderGarden()

  expect(
    await screen.findByText('This device cannot show the 3D view. The list below still works.'),
  ).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: BASIL })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^Water the Basil/ }))
  await user.click(within(screen.getByRole('dialog', { name: 'Basil' })).getByRole('button', { name: 'Watered' }))

  expect(posted).toHaveBeenCalledExactlyOnceWith('1', { answer: 'watered', note: null })
})

test('a paid answer sends coins from the pot to the counter, an unpaid one does not', async () => {
  server.use(http.post('/api/pots/:id/water', () => HttpResponse.json({ ...demoAction, coins_earned: 0 })))
  const user = renderGarden()
  const coins = () => document.querySelectorAll('[data-flight] > span')

  let sheet = await openPot(user, BASIL, 'Basil')
  await user.click(sheet.getByRole('button', { name: 'Soil still wet' }))
  await screen.findByRole('status')
  expect(coins()).toHaveLength(0)

  server.use(http.post('/api/quests/:id/complete', () => HttpResponse.json(demoAction)))
  await user.click(sheet.getByRole('button', { name: 'Close' }))
  sheet = await openPot(user, TOMATO, 'Tomato, Marigold')
  await user.click(
    within(sheet.getByRole('group', { name: 'Shelter the Tomato' })).getByRole('button', { name: 'Sheltered it' }),
  )

  await waitFor(() => expect(coins()).toHaveLength(5))
})

test('shows the high, the low and the headline', async () => {
  renderGarden()

  expect(await screen.findByText('High 84°F, low 58°F')).toBeInTheDocument()
  expect(screen.getByText('Windy today')).toBeInTheDocument()
})

test('shows Weather unavailable when weather is null', async () => {
  const { today } = serveToday()
  today.weather = null
  today.headline = null
  renderGarden()

  expect(await screen.findByText('Weather unavailable')).toBeInTheDocument()
  expect(screen.queryByText(/High/)).not.toBeInTheDocument()
})

test('a garden with no areas points to Setup', async () => {
  const { today } = serveToday()
  today.areas = []
  today.quests = []
  renderGarden()

  expect(await screen.findByText('Your garden has no areas yet.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Go to Setup' })).toHaveAttribute('href', '/setup')
  expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
})

test('an area with no pots points to Setup', async () => {
  const { today } = serveToday()
  today.areas[1].pots = []
  const user = renderGarden()

  await user.click(await screen.findByRole('tab', { name: 'Balcony' }))

  expect(screen.getByText('No pots here yet.')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Go to Setup' })).toHaveAttribute('href', '/setup')
})

test('lists open quests with their rewards, then resting pots, then done quests', async () => {
  renderGarden()

  const rows = within(await screen.findByRole('list', { name: 'Today' })).getAllByRole('button')

  expect(rows.map((row) => row.textContent)).toEqual([
    'Water the Basil+10',
    'Shelter the Tomato+15',
    'Bring the Rosemary back out+10',
    'Look in on the Marigold+5',
    'Let the Aloe restYou found the soil still wet.',
    'Water the TomatoDone',
  ])
  expect(screen.getByRole('heading', { level: 2, name: 'Today' })).toBeInTheDocument()
})

test('says so kindly when today asks for nothing', async () => {
  const { today } = serveToday()
  today.quests = []
  today.areas[0].pots[2].rest_reason = null
  renderGarden()

  expect(await screen.findByText('Nothing needs doing today. Enjoy the garden.')).toBeInTheDocument()
})

test('tapping a quest opens its pot sheet', async () => {
  const user = renderGarden()

  await user.click(await screen.findByRole('button', { name: /^Bring the Rosemary back out/ }))

  const sheet = within(screen.getByRole('dialog', { name: 'Rosemary' }))
  expect(sheet.getByRole('button', { name: 'Brought it out' })).toBeInTheDocument()

  await user.click(sheet.getByRole('button', { name: 'Close' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByRole('tab', { name: 'Balcony' })).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('button', { name: ROSEMARY })).toBeInTheDocument()
})

test('a resting pot is listed and opens its sheet', async () => {
  const user = renderGarden()

  await user.click(await screen.findByRole('button', { name: /^Let the Aloe rest/ }))

  const sheet = within(screen.getByRole('dialog', { name: 'Aloe' }))
  expect(sheet.getByText('You found the soil still wet.')).toBeInTheDocument()
  expect(sheet.getByText('No need to water today.')).toBeInTheDocument()
  expect(sheet.getByRole('button', { name: 'Watered' })).toBeEnabled()
  expect(sheet.getByRole('button', { name: 'Soil still wet' })).toBeEnabled()
})

test('a pot that is not resting has no hint about watering', async () => {
  const sheet = await openPot(renderGarden(), BASIL, 'Basil')

  expect(sheet.getByRole('button', { name: 'Watered' })).toBeInTheDocument()
  expect(sheet.queryByText('No need to water today.')).not.toBeInTheDocument()
})

test('shows the error with Try again when today cannot be loaded', async () => {
  server.use(http.get('/api/today', () => HttpResponse.json({ detail: 'The garden is napping.' }, { status: 500 })))
  const user = renderGarden()

  expect(await screen.findByText('The garden is napping.')).toBeInTheDocument()

  server.resetHandlers()
  await user.click(screen.getByRole('button', { name: 'Try again' }))

  expect(await screen.findByRole('button', { name: BASIL })).toBeInTheDocument()
})
