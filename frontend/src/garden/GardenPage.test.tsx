import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { ActionOut, HistoryEntry, QuestKind } from '../api/types'
import App from '../App'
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
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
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

  expect(await screen.findByRole('button', { name: BASIL })).toHaveAccessibleDescription('Water quest')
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

  expect(await screen.findByText('This device cannot show the 3D view. The list below still works.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: BASIL })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /^Water the Basil/ }))
  await user.click(within(screen.getByRole('dialog', { name: 'Basil' })).getByRole('button', { name: 'Watered' }))

  expect(posted).toHaveBeenCalledExactlyOnceWith('1', { answer: 'watered', note: null })
})

test('the view has zoom and reset buttons, and they leave the pots tappable', async () => {
  const user = renderGarden()

  await user.click(await screen.findByRole('button', { name: 'Zoom in' }))
  await user.click(screen.getByRole('button', { name: 'Zoom out' }))
  await user.click(screen.getByRole('button', { name: 'Reset view' }))
  await user.click(screen.getByRole('button', { name: BASIL }))

  expect(screen.getByRole('dialog', { name: 'Basil' })).toBeInTheDocument()
})

test('a paid answer sends coins from the pot to the counter, an unpaid one does not', async () => {
  server.use(http.post('/api/pots/:id/water', () => HttpResponse.json({ ...demoAction, coins_earned: 0 })))
  const user = renderGarden()
  const coins = () => document.querySelectorAll('.fixed.z-30 > span')

  let sheet = await openPot(user, BASIL, 'Basil')
  await user.click(sheet.getByRole('button', { name: 'Soil still wet' }))
  await screen.findByRole('status')
  expect(coins()).toHaveLength(0)

  server.use(http.post('/api/quests/:id/complete', () => HttpResponse.json(demoAction)))
  await user.click(sheet.getByRole('button', { name: 'Close' }))
  sheet = await openPot(user, TOMATO, 'Tomato, Marigold')
  await user.click(within(sheet.getByRole('group', { name: 'Shelter the Tomato' })).getByRole('button', { name: 'Sheltered it' }))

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
  expect(screen.getByRole('tab', { name: 'Balcony' })).toHaveAttribute('aria-selected', 'true')

  await user.click(sheet.getByRole('button', { name: 'Close' }))

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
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

test('Watered posts the answer and toasts the server message', async () => {
  const { today } = serveToday()
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/water', async ({ params, request }) => {
      posted(params.id, await request.json())
      today.garden.coins = demoAction.coins
      today.quests[0].status = 'done'
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  expect(await screen.findByRole('status')).toHaveTextContent('Nice work. +10 coins.')
  expect(posted).toHaveBeenCalledExactlyOnceWith('1', { answer: 'watered', note: null })
  expect(await screen.findByText('130')).toBeInTheDocument()
  expect(markers(screen.getByRole('button', { name: BASIL }))).toEqual([])
})

test('the toast sits below the header and above the open sheet', async () => {
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  expect(await screen.findByRole('status')).toHaveClass('top-header', 'z-20')
  expect(screen.getByRole('heading', { level: 1 }).parentElement).toHaveClass('h-header')
  expect(screen.getByRole('dialog').parentElement).toHaveClass('z-10')
})

test('a pot watered today says so just above the water buttons, which stay enabled', async () => {
  const sheet = await openPot(renderGarden(), BASIL, 'Basil')

  const cue = await sheet.findByText('Watered today.')

  expect(cue.nextElementSibling).toContainElement(sheet.getByRole('button', { name: 'Watered' }))
  expect(sheet.getByRole('button', { name: 'Watered' })).toBeEnabled()
  expect(sheet.getByRole('button', { name: 'Soil still wet' })).toBeEnabled()
})

test.each<[string, HistoryEntry[]]>([
  ['watered yesterday', [{ ...demoHistory[0], created_at: '2026-06-15T03:30:00Z' }]],
  ['only checked today', [{ ...demoHistory[0], action: 'soil_wet' }]],
  ['with no history', []],
])('a pot %s has no Watered today. line', async (_, entries) => {
  server.use(http.get('/api/pots/:id/history', () => HttpResponse.json(entries)))
  const sheet = await openPot(renderGarden(), BASIL, 'Basil')

  await (entries.length ? sheet.findByRole('listitem') : sheet.findByText('Nothing logged for this pot yet.'))

  expect(sheet.queryByText('Watered today.')).not.toBeInTheDocument()
})

test('the title and Close of a sheet stay outside the part that scrolls', async () => {
  const sheet = await openPot(renderGarden(), BASIL, 'Basil')
  const scrolls = (element: HTMLElement) => element.closest<HTMLElement>('.overflow-y-auto')

  expect(scrolls(sheet.getByRole('heading', { name: 'Basil' }))).toBeNull()
  expect(scrolls(sheet.getByRole('button', { name: 'Close' }))).toBeNull()
  expect(screen.getByRole('dialog')).toContainElement(scrolls(sheet.getByRole('heading', { name: 'History' })))
  expect(scrolls(sheet.getByRole('button', { name: 'Watered' }))).not.toBeNull()
})

test('Soil still wet posts the answer and toasts the server message', async () => {
  const posted = vi.fn()
  const answer: ActionOut = { ...demoAction, message: "Good check. +10 coins. I'll wait longer next time." }
  server.use(
    http.post('/api/pots/:id/water', async ({ params, request }) => {
      posted(params.id, await request.json())
      return HttpResponse.json(answer)
    }),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Soil still wet' }))

  expect(await screen.findByRole('status')).toHaveTextContent(answer.message)
  expect(posted).toHaveBeenCalledExactlyOnceWith('1', { answer: 'soil_wet', note: null })
})

test('the button is disabled while the request is pending', async () => {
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
  const user = renderGarden()
  const sheet = await openPot(user, TOMATO, 'Tomato, Marigold')
  const buttons = ['Watered', 'Soil still wet', 'Sheltered it', 'Looks good', "Something's off"].map((name) =>
    sheet.getByRole('button', { name }),
  )

  await user.click(buttons[0])

  await waitFor(() => expect(buttons[0]).toBeDisabled())
  for (const button of buttons) expect(button).toBeDisabled()
  await user.click(buttons[0])
  await user.click(buttons[1])
  expect(sheet.getByRole('button', { name: 'Close' })).toBeEnabled()

  release()

  await waitFor(() => expect(buttons[0]).toBeEnabled())
  for (const button of buttons) expect(button).toBeEnabled()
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
  const user = renderGarden()
  const sheet = await openPot(user, TOMATO, 'Tomato, Marigold')

  await user.click(within(sheet.getByRole('group', { name: title })).getByRole('button', { name: button }))

  expect(await screen.findByRole('status')).toHaveTextContent(demoAction.message)
  expect(posted).toHaveBeenCalledExactlyOnceWith(questId, { answer, note: null })
})

test('a quest that is done or a water quest gets no buttons of its own', async () => {
  const sheet = await openPot(renderGarden(), TOMATO, 'Tomato, Marigold')

  expect(sheet.getAllByRole('group').map((group) => group.getAttribute('aria-label'))).toEqual([
    'Shelter the Tomato',
    'Look in on the Marigold',
  ])
})

test("Something's off sends the typed note", async () => {
  const posted = vi.fn()
  const answer: ActionOut = {
    ...demoAction,
    message: 'Thanks for looking. +5 coins. Your note is saved.',
  }
  server.use(
    http.post('/api/quests/:id/complete', async ({ params, request }) => {
      posted(params.id, await request.json())
      return HttpResponse.json(answer)
    }),
  )
  const user = renderGarden()
  const sheet = await openPot(user, TOMATO, 'Tomato, Marigold')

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

test('a 409 from completing a quest shows its message and refreshes today', async () => {
  const { today, reads } = serveToday()
  server.use(
    http.post('/api/quests/:id/complete', () => {
      today.quests[1].status = 'done'
      return HttpResponse.json({ detail: 'This quest is already closed.' }, { status: 409 })
    }),
  )
  const user = renderGarden()
  const sheet = await openPot(user, TOMATO, 'Tomato, Marigold')
  await user.type(sheet.getByLabelText('Note (optional)'), 'Windy')
  reads.mockClear()

  await user.click(sheet.getByRole('button', { name: 'Sheltered it' }))

  expect(await sheet.findByRole('alert')).toHaveTextContent('This quest is already closed.')
  await waitFor(() => expect(sheet.queryByRole('button', { name: 'Sheltered it' })).not.toBeInTheDocument())
  expect(reads).toHaveBeenCalledOnce()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(sheet.getByLabelText('Note (optional)')).toHaveValue('Windy')
  expect(sheet.getByRole('button', { name: 'Looks good' })).toBeEnabled()
})

test('a care action that fails is sent once and shows the server message', async () => {
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/water', () => {
      posted()
      return HttpResponse.json({ detail: 'The garden is napping.' }, { status: 500 })
    }),
    http.get('/api/pots/:id/history', () => HttpResponse.json([])),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  expect(await sheet.findByRole('alert')).toHaveTextContent('The garden is napping.')
  expect(posted).toHaveBeenCalledOnce()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(sheet.getByRole('button', { name: 'Watered' })).toBeEnabled()
  expect(sheet.getByLabelText('Add photo')).toBeDisabled()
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
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Soil still wet' }))
  await user.click(sheet.getByRole('button', { name: 'Close' }))
  release()

  expect(await screen.findByRole('status')).toHaveTextContent(demoAction.message)
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('with nothing logged yet the photo input is disabled, and after an action it uploads to the returned log id', async () => {
  const uploaded = vi.fn()
  server.use(
    http.post('/api/care-log/:id/photo', async ({ params, request }) => {
      uploaded(params.id, (await request.formData()).get('file'))
      return HttpResponse.json(demoPhoto)
    }),
    http.get('/api/pots/:id/history', () => HttpResponse.json([])),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  expect(sheet.getByLabelText('Add photo')).toBeDisabled()
  expect(sheet.getByLabelText('Add photo')).toHaveAttribute('type', 'file')
  expect(sheet.getByLabelText('Add photo')).toHaveAttribute('accept', 'image/*')
  expect(sheet.getByLabelText('Add photo')).toHaveAttribute('capture', 'environment')
  expect(sheet.getByText('Log something first, then add a photo of it.')).toBeInTheDocument()

  await user.click(sheet.getByRole('button', { name: 'Watered' }))
  await waitFor(() => expect(sheet.getByLabelText('Add photo')).toBeEnabled())
  expect(sheet.queryByText('Log something first, then add a photo of it.')).not.toBeInTheDocument()
  await user.upload(sheet.getByLabelText('Add photo'), new File(['leaf'], 'leaf.jpg', { type: 'image/jpeg' }))

  expect(await sheet.findByText('Photo saved.')).toBeInTheDocument()
  expect(uploaded).toHaveBeenCalledExactlyOnceWith(
    String(demoAction.log_id),
    expect.objectContaining({ type: 'image/jpeg', size: 4 }),
  )
})

test('a photo can go with the latest history entry without logging anything new', async () => {
  const uploaded = vi.fn()
  const watered = vi.fn()
  server.use(
    http.post('/api/care-log/:id/photo', ({ params }) => {
      uploaded(params.id)
      return HttpResponse.json(demoPhoto)
    }),
    http.post('/api/pots/:id/water', () => {
      watered()
      return HttpResponse.json(demoAction)
    }),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  await waitFor(() => expect(sheet.getByLabelText('Add photo')).toBeEnabled())
  expect(sheet.getByText('Goes with the latest entry in the history below.')).toBeInTheDocument()
  await user.upload(sheet.getByLabelText('Add photo'), new File(['leaf'], 'leaf.jpg', { type: 'image/jpeg' }))

  expect(await sheet.findByText('Photo saved.')).toBeInTheDocument()
  expect(uploaded).toHaveBeenCalledExactlyOnceWith(String(demoHistory[0].id))
  expect(watered).not.toHaveBeenCalled()
})

test('an entry that already has a photo takes no second one', async () => {
  const uploaded = vi.fn()
  server.use(
    http.post('/api/care-log/:id/photo', () => {
      uploaded()
      return HttpResponse.json(demoPhoto)
    }),
    http.get('/api/pots/:id/history', () => HttpResponse.json(demoHistory.slice(1))),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  expect(
    await sheet.findByText('This entry already has a photo. Log something new to add another.'),
  ).toBeInTheDocument()
  expect(sheet.getByLabelText('Add photo')).toBeDisabled()
  expect(sheet.queryByText('Goes with the latest entry in the history below.')).not.toBeInTheDocument()

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  await waitFor(() => expect(sheet.getByLabelText('Add photo')).toBeEnabled())
  expect(sheet.getByText('Goes with the latest entry in the history below.')).toBeInTheDocument()
  expect(uploaded).not.toHaveBeenCalled()
})

test('after a photo is saved the same entry takes no second one', async () => {
  const uploaded = vi.fn()
  server.use(
    http.post('/api/care-log/:id/photo', () => {
      uploaded()
      return HttpResponse.json(demoPhoto)
    }),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')
  await waitFor(() => expect(sheet.getByLabelText('Add photo')).toBeEnabled())

  await user.upload(sheet.getByLabelText('Add photo'), new File(['leaf'], 'leaf.jpg', { type: 'image/jpeg' }))

  expect(await sheet.findByText('Photo saved.')).toBeInTheDocument()
  expect(sheet.getByLabelText('Add photo')).toBeDisabled()
  expect(sheet.getByText('This entry already has a photo. Log something new to add another.')).toBeInTheDocument()
  expect(sheet.queryByText('Goes with the latest entry in the history below.')).not.toBeInTheDocument()
  expect(uploaded).toHaveBeenCalledOnce()
})

test('the sheet says why each quest is there and where a note goes', async () => {
  const user = renderGarden()
  const basil = await openPot(user, BASIL, 'Basil')
  const water = demoToday.quests.find((quest) => quest.kind === 'water' && quest.status === 'open')

  expect(basil.getByText(water!.reason)).toBeInTheDocument()
  expect(basil.getByText('Goes with the next thing you log.')).toBeInTheDocument()
})

test('a photo the server refuses shows its message', async () => {
  server.use(
    http.post('/api/care-log/:id/photo', () =>
      HttpResponse.json({ detail: 'Photos can be at most 10 MB.' }, { status: 413 }),
    ),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')
  await user.click(sheet.getByRole('button', { name: 'Soil still wet' }))
  await waitFor(() => expect(sheet.getByLabelText('Add photo')).toBeEnabled())

  await user.upload(sheet.getByLabelText('Add photo'), new File(['leaf'], 'leaf.jpg', { type: 'image/jpeg' }))

  expect(await sheet.findByRole('alert')).toHaveTextContent('Photos can be at most 10 MB.')
  expect(sheet.queryByText('Photo saved.')).not.toBeInTheDocument()
})

test('changing a stage sends the patch', async () => {
  const { today } = serveToday()
  const patched = vi.fn()
  const [plant] = demoGarden.areas[0].pots[1].plants
  server.use(
    http.patch('/api/plants/:id', async ({ params, request }) => {
      patched(params.id, await request.json())
      today.areas[0].pots[1].plants[1].stage = 'growing'
      return HttpResponse.json(plant)
    }),
  )
  const user = renderGarden()
  const sheet = await openPot(user, TOMATO, 'Tomato, Marigold')

  expect(sheet.getByLabelText('Tomato stage')).toHaveDisplayValue('Flowering or fruiting')
  expect(sheet.getByLabelText('Marigold stage')).toHaveDisplayValue('Seedling')
  await user.selectOptions(sheet.getByLabelText('Marigold stage'), 'Growing')

  await waitFor(() => expect(patched).toHaveBeenCalledExactlyOnceWith('3', { stage: 'growing' }))
  await waitFor(() => expect(sheet.getByLabelText('Marigold stage')).toBeEnabled())
  expect(sheet.getByLabelText('Marigold stage')).toHaveDisplayValue('Growing')
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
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
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')
  const toggle = sheet.getByRole('switch', { name: 'Sheltered' })

  expect(toggle).not.toBeChecked()
  expect(toggle).toHaveAccessibleDescription('Moved indoors or under cover.')
  await user.click(toggle)

  await waitFor(() => expect(patched).toHaveBeenCalledExactlyOnceWith('1', { sheltered: true }))
  await waitFor(() => expect(toggle).toBeEnabled())
  expect(toggle).toBeChecked()
  expect(markers(screen.getByRole('button', { name: BASIL }))).toEqual(['Sheltered', 'Water quest'])
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test.each([
  ['Protect', 'Front yard', TOMATO, 'Tomato, Marigold'],
  ['Bring back out', 'Balcony', ROSEMARY, 'Rosemary'],
])('the Sheltered switch gives way to an open %s quest', async (_, area, pot, title) => {
  const patched = vi.fn()
  server.use(
    http.patch('/api/pots/:id', () => {
      patched()
      return HttpResponse.json(demoGarden.areas[0].pots[0])
    }),
  )
  const user = renderGarden()
  await user.click(await screen.findByRole('tab', { name: area }))
  const sheet = await openPot(user, pot, title)
  const toggle = sheet.getByRole('switch', { name: 'Sheltered' })

  expect(toggle).toBeDisabled()
  expect(toggle).toHaveAccessibleDescription('Answer the quest above instead.')
  await user.click(toggle)

  expect(patched).not.toHaveBeenCalled()
})

test('the Sheltered switch works again once the quest is answered', async () => {
  const { today } = serveToday()
  today.quests = today.quests.map((quest) => ({ ...quest, status: 'done' }))
  const sheet = await openPot(renderGarden(), TOMATO, 'Tomato, Marigold')
  const toggle = sheet.getByRole('switch', { name: 'Sheltered' })

  expect(toggle).toBeEnabled()
  expect(toggle).toHaveAccessibleDescription('Moved indoors or under cover.')
})

test('an empty pot shows no care buttons', async () => {
  const user = renderGarden()
  await user.click(await screen.findByRole('tab', { name: 'Balcony' }))

  const sheet = await openPot(user, EMPTY, 'Empty pot')

  expect(sheet.getByText('This pot is empty. Add a plant in Setup.')).toBeInTheDocument()
  expect(sheet.getAllByRole('button').map((button) => button.textContent)).toEqual(['Close'])
  expect(sheet.queryByLabelText('Note (optional)')).not.toBeInTheDocument()
  expect(sheet.queryByLabelText('Add photo')).not.toBeInTheDocument()
  expect(sheet.getByRole('switch', { name: 'Sheltered' })).toBeInTheDocument()
})

test('history entries render with their words and day', async () => {
  const asked = vi.fn()
  const entries: HistoryEntry[] = [
    { id: 9, action: 'soil_wet', note: null, photo_url: null, plant_name: null, created_at: '2026-06-15T13:05:00Z' },
    {
      id: 8,
      action: 'unsheltered',
      note: null,
      photo_url: null,
      plant_name: null,
      created_at: '2026-06-15T03:30:00Z',
    },
    ...demoHistory.slice(1),
  ]
  server.use(
    http.get('/api/pots/:id/history', ({ params, request }) => {
      asked(params.id, new URL(request.url).search)
      return HttpResponse.json(entries)
    }),
  )
  const sheet = await openPot(renderGarden(), TOMATO, 'Tomato, Marigold')

  const items = within(await sheet.findByRole('list', { name: 'History' })).getAllByRole('listitem')

  const shown = [
    ['Soil was still wet', 'Today'],
    ['Brought back out', 'Yesterday'],
    ['Something was off', 'Tomato', 'Yellow lower leaves.', '3 days ago'],
    ['Stage changed to Flowering or fruiting', 'Tomato', '5 days ago'],
  ]
  expect(items).toHaveLength(shown.length)
  shown.forEach((texts, index) => {
    for (const text of texts) expect(within(items[index]).getByText(text)).toBeInTheDocument()
  })
  expect(items[0]).not.toHaveTextContent('Tomato')
  expect(items[3]).not.toHaveTextContent('blooming')
  expect(within(items[2]).getByRole('link', { name: 'Photo' })).toHaveAttribute('href', demoPhoto.photo_url)
  expect(within(items[0]).queryByRole('link')).not.toBeInTheDocument()
  expect(asked).toHaveBeenCalledExactlyOnceWith('2', '?limit=10')
})

test('a pot with no history says so', async () => {
  server.use(http.get('/api/pots/:id/history', () => HttpResponse.json([])))
  const sheet = await openPot(renderGarden(), BASIL, 'Basil')

  expect(await sheet.findByText('Nothing logged for this pot yet.')).toBeInTheDocument()
})

test('a care action refreshes the history of its pot', async () => {
  const asked = vi.fn()
  server.use(
    http.get('/api/pots/:id/history', ({ params }) => {
      asked(params.id)
      return HttpResponse.json(demoHistory)
    }),
  )
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')
  await sheet.findByRole('list', { name: 'History' })

  await user.click(sheet.getByRole('button', { name: 'Watered' }))

  await waitFor(() => expect(asked.mock.calls).toEqual([['1'], ['1']]))
})

test('a new toast replaces the one showing', async () => {
  server.use(
    http.post('/api/quests/:id/complete', ({ params }) =>
      HttpResponse.json({ ...demoAction, message: `Quest ${String(params.id)} paid.` }),
    ),
  )
  const user = renderGarden()
  const sheet = await openPot(user, TOMATO, 'Tomato, Marigold')

  await user.click(sheet.getByRole('button', { name: 'Sheltered it' }))
  expect(await screen.findByText('Quest 3 paid.')).toBeInTheDocument()
  await waitFor(() => expect(sheet.getByRole('button', { name: 'Looks good' })).toBeEnabled())
  await user.click(sheet.getByRole('button', { name: 'Looks good' }))

  expect(await screen.findByText('Quest 5 paid.')).toBeInTheDocument()
  expect(screen.getAllByRole('status')).toHaveLength(1)
})

test('the toast goes away after 4 seconds', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  const user = renderGarden()
  const sheet = await openPot(user, BASIL, 'Basil')

  await user.click(sheet.getByRole('button', { name: 'Watered' }))
  expect(await screen.findByRole('status')).toHaveTextContent(demoAction.message)

  act(() => {
    vi.advanceTimersByTime(3000)
  })
  expect(screen.getByRole('status')).toBeInTheDocument()

  act(() => {
    vi.advanceTimersByTime(1000)
  })
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test('shows the error with Try again when today cannot be loaded', async () => {
  server.use(http.get('/api/today', () => HttpResponse.json({ detail: 'The garden is napping.' }, { status: 500 })))
  const user = renderGarden()

  expect(await screen.findByText('The garden is napping.')).toBeInTheDocument()

  server.resetHandlers()
  await user.click(screen.getByRole('button', { name: 'Try again' }))

  expect(await screen.findByRole('button', { name: BASIL })).toBeInTheDocument()
})
