import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type {
  Garden,
  Plant,
  PlantCreate,
  PlantingItem,
  Pot,
  PotCreate,
  PotPatch,
  ProfileSummary,
  PropagationLog,
} from '../api/types'
import App from '../App'
import { demoCatalogue, demoGarden, demoOnline, server } from '../test/handlers'
import { bridge, type CellRect } from './bridge'

vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => () => {}) }))
vi.mock('../world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))
vi.mock('../components/plantThumbs', () => ({ plantThumb: () => null, modelThumb: () => null }))

const offs: (() => void)[] = []

afterEach(() => {
  offs.splice(0).forEach((off) => off())
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const estimated: ProfileSummary = {
  ...demoGarden.areas[0].pots[0].plants[0].profile,
  id: 9,
  display_name: 'Curry leaf',
  category: 'shrub',
  catalogue_key: null,
  model: null,
  form: 'upright_shrub',
  estimated: true,
  light: 'part_sun',
  notes: 'A small tropical tree whose leaves are used in cooking.',
}

function serveGarden() {
  const garden = structuredClone(demoGarden)
  server.use(http.get('/api/garden', () => HttpResponse.json(garden)))
  return garden
}

function servePlanting(garden: Garden) {
  const calls: unknown[][] = []
  let nextPot = 20
  let nextPlant = 40
  const planted = (potId: number, body: PlantCreate): Plant => {
    const entry = 'catalogue_key' in body && demoCatalogue.find(({ key }) => key === body.catalogue_key)
    const profile: ProfileSummary = entry
      ? { ...estimated, display_name: entry.name, catalogue_key: entry.key, estimated: false }
      : estimated
    return { id: nextPlant++, pot_id: potId, name: profile.display_name, variety: null, stage: body.stage, profile }
  }
  server.use(
    http.post<{ id: string }, PotCreate>('/api/areas/:id/pots', async ({ request, params }) => {
      const { plant, ...body } = await request.json()
      calls.push(['pot', params.id, { ...body, plant }])
      const id = nextPot++
      const pot: Pot = {
        w: 1,
        h: 1,
        ...body,
        id,
        area_id: Number(params.id),
        sheltered: false,
        plants: plant ? [planted(id, plant)] : [],
      }
      garden.areas.find(({ id }) => id === Number(params.id))?.pots.push(pot)
      return HttpResponse.json(pot, { status: 201 })
    }),
    http.post<{ id: string }, PlantCreate>('/api/pots/:id/plants', async ({ request, params }) => {
      const body = await request.json()
      calls.push(['plant', params.id, body])
      const plant = planted(Number(params.id), body)
      garden.areas.flatMap(({ pots }) => pots).find(({ id }) => id === Number(params.id))?.plants.push(plant)
      return HttpResponse.json(plant, { status: 201 })
    }),
  )
  return calls
}

function servePatch(garden: Garden, fail = () => false) {
  const patched = vi.fn()
  server.use(
    http.patch<{ id: string }, PotPatch>('/api/pots/:id', async ({ request, params }) => {
      const body = await request.json()
      patched(params.id, body)
      if (fail()) return HttpResponse.json({ detail: 'That overlaps another pot.' }, { status: 409 })
      const pot = garden.areas.flatMap(({ pots }) => pots).find(({ id }) => id === Number(params.id))
      Object.assign(pot!, body)
      return HttpResponse.json(pot)
    }),
  )
  return patched
}

async function editFarm() {
  const modes = vi.fn()
  offs.push(bridge.on('set-edit-mode', modes))
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const user = userEvent.setup({ pointerEventsCheck: 0 })
  await user.click(await screen.findByRole('button', { name: 'Arrange' }))
  await screen.findByText('Arranging the garden')
  return { user, modes }
}

type User = ReturnType<typeof userEvent.setup>

const select = (rect: CellRect, areaId = 1) => act(() => bridge.emit('select-cells', { areaId, ...rect }))
const openPot = (potId: number) => act(() => bridge.emit('open-pot', potId))
const settle = () => new Promise((resolve) => setTimeout(resolve, 400))

function held() {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  return { gate, release }
}

async function openPicker(user: User, rect: CellRect = { x: 1, y: 0, w: 1, h: 1 }) {
  await select(rect)
  await user.click(screen.getByRole('button', { name: 'Plant here' }))
  return within(await screen.findByRole('dialog', { name: /^Plant in / }))
}

test('Arrange puts the farm into edit mode, hides the dock, and Done brings it back', async () => {
  const { user, modes } = await editFarm()

  expect(modes).toHaveBeenLastCalledWith(true)
  expect(screen.queryByRole('navigation', { name: 'Game' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Done' }))

  expect(modes).toHaveBeenLastCalledWith(false)
  expect(screen.getByRole('navigation', { name: 'Game' })).toBeInTheDocument()
})

test('a selection says what fits there and in which yard, never grid squares, until it is cleared', async () => {
  serveGarden()
  const { user } = await editFarm()

  const cleared = vi.fn()
  offs.push(bridge.on('clear-selection', cleared))
  await select({ x: 1, y: 0, w: 2, h: 2 })
  expect(screen.getByText('Room for a big tub')).toBeInTheDocument()
  expect(screen.getByText('In Front yard')).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent(/column|row \d|feet/)
  await user.click(screen.getByRole('button', { name: 'Clear' }))
  expect(cleared).toHaveBeenCalledOnce()

  expect(screen.queryByRole('button', { name: 'Plant here' })).not.toBeInTheDocument()
})

test('a long strip and a wide patch are named as a planter and a raised bed', async () => {
  serveGarden()
  await editFarm()

  await select({ x: 0, y: 1, w: 3, h: 1 })
  expect(screen.getByText('Room for a long planter')).toBeInTheDocument()
  await select({ x: 0, y: 1, w: 3, h: 2 })
  expect(screen.getByText('Room for a raised bed')).toBeInTheDocument()
})

test('a free spot and then a plant makes a pot there with that plant', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const searches: (string | null)[] = []
  server.use(
    http.get('/api/catalogue', ({ request }) => {
      searches.push(new URL(request.url).searchParams.get('q'))
      return HttpResponse.json(demoCatalogue)
    }),
  )
  const { user } = await editFarm()

  const picker = await openPicker(user)
  expect(screen.getByRole('dialog', { name: 'Plant in Front yard' })).toBeInTheDocument()
  expect(picker.getByText('Room for a small pot')).toBeInTheDocument()
  await user.type(picker.getByLabelText('Search plants'), 'tul')
  const tulsi = await picker.findByRole('button', { name: /^Tulsi/ })
  expect(searches).toEqual(['tul'])
  expect(within(tulsi).getByText('Ocimum tenuiflorum')).toBeInTheDocument()
  expect(within(tulsi).getByText('Full sun')).toBeInTheDocument()
  await user.click(tulsi)
  expect(calls).toEqual([])
  expect(picker.getByText('Tulsi')).toBeInTheDocument()
  expect(picker.getByRole('button', { name: 'Growing' })).toHaveAttribute('aria-pressed', 'true')
  expect(picker.getByRole('button', { name: 'Medium' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(picker.getByRole('button', { name: 'Seedling' }))
  await user.click(picker.getByRole('button', { name: 'Large' }))
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.queryByRole('button', { name: 'Plant here' })).not.toBeInTheDocument()
  expect(calls).toEqual([
    ['pot', '1', { x: 1, y: 0, w: 1, h: 1, size: 'L', plant: { catalogue_key: 'tulsi', stage: 'seedling' } }],
  ])
})

test('a selection of several squares makes one pot with that footprint, in the yard it was made in', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const { user } = await editFarm()

  await select({ x: 0, y: 0, w: 2, h: 2 }, 2)
  await user.click(screen.getByRole('button', { name: 'Plant here' }))
  const picker = within(await screen.findByRole('dialog', { name: 'Plant in Balcony' }))
  expect(picker.getByText('Room for a big tub')).toBeInTheDocument()
  await user.type(picker.getByLabelText('Search plants'), 'tul')
  await user.click(await picker.findByRole('button', { name: /^Tulsi/ }))
  expect(picker.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  await waitFor(() =>
    expect(calls).toEqual([
      ['pot', '2', { x: 0, y: 0, w: 2, h: 2, size: 'L', plant: { catalogue_key: 'tulsi', stage: 'growing' } }],
    ]),
  )
})

test('with an empty search box the plants added most recently come first', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const { user } = await editFarm()

  const picker = await openPicker(user)
  const recent = within(picker.getByRole('list', { name: 'Recently added' }))
  expect(recent.getAllByRole('button').map((row) => within(row).getAllByText(/./)[0].textContent)).toEqual([
    'Rosemary',
    'Aloe',
    'Marigold',
    'Tomato',
    'Basil',
  ])
  await user.click(recent.getByRole('button', { name: /^Rosemary/ }))
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  await waitFor(() =>
    expect(calls).toEqual([
      ['pot', '1', { x: 1, y: 0, w: 1, h: 1, size: 'M', plant: { catalogue_key: 'rosemary', stage: 'growing' } }],
    ]),
  )
})

test('a new pot can grow from a logged cutting, which names its parent', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const basil = demoGarden.areas[0].pots[0].plants[0]
  const cutting: PropagationLog = {
    log_id: 7,
    method: 'cutting',
    on: '2026-05-04',
    plant: { ...basil.profile, id: basil.id, name: 'Basil', variety: 'Genovese', growing: true },
  }
  server.use(http.get('/api/propagations', () => HttpResponse.json([cutting])))
  const { user } = await editFarm()

  const picker = await openPicker(user)
  const grown = within(await picker.findByRole('list', { name: 'Grown from your plants' }))
  const row = grown.getByRole('button', { name: /^A cutting of Basil/ })
  expect(within(row).getByText('Genovese · May 4, 2026')).toBeInTheDocument()
  await user.click(row)
  expect(picker.getByText('Grown from: A cutting of Basil, May 4, 2026. Its journal will name its parent.')).toBeInTheDocument()
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  await waitFor(() =>
    expect(calls).toEqual([['pot', '1', { x: 1, y: 0, w: 1, h: 1, size: 'M', plant: { from_log: 7, stage: 'growing' } }]]),
  )
})

test('a plant found online is added by its scientific name and its pot opens showing Estimated', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const searched = vi.fn()
  server.use(
    http.get('/api/catalogue', () => HttpResponse.json([])),
    http.get('/api/plant-search', ({ request }) => {
      searched(new URL(request.url).searchParams.get('q'))
      return HttpResponse.json(demoOnline)
    }),
  )
  const { user } = await editFarm()

  const picker = await openPicker(user)
  await user.type(picker.getByLabelText('Search plants'), 'curry leaf')
  await settle()
  expect(searched).not.toHaveBeenCalled()
  await user.click(await picker.findByRole('button', { name: 'Not here? Search online for "curry leaf"' }))
  const online = within(await picker.findByRole('list', { name: 'Found online' }))
  expect(online.getAllByRole('button')).toHaveLength(2)
  await user.click(online.getByRole('button', { name: /^Curry Leaf/ }))
  expect(picker.getByText('Found online: its care numbers will be estimates you can check.')).toBeInTheDocument()
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  const sheet = within(await screen.findByRole('dialog', { name: 'Curry leaf' }))
  const row = within(await sheet.findByRole('listitem', { name: 'Curry leaf' }))
  expect(row.getByText('Estimated')).toBeInTheDocument()
  expect(row.getByRole('button', { name: 'Check these numbers' })).toBeInTheDocument()
  expect(row.getByText('Part sun. A small tropical tree whose leaves are used in cooking.')).toBeInTheDocument()
  expect(calls).toEqual([
    [
      'pot',
      '1',
      {
        x: 1,
        y: 0,
        w: 1,
        h: 1,
        size: 'M',
        plant: { scientific_name: 'Bergera koenigii', common_name: 'Curry Leaf', inat_id: 1579705, stage: 'growing' },
      },
    ],
  ])
})

test('when the online search cannot be reached the plant can go in with standard numbers', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  server.use(
    http.get('/api/catalogue', () => HttpResponse.json([])),
    http.get('/api/plant-search', () =>
      HttpResponse.json({ detail: 'The online plant search cannot be reached right now.' }, { status: 503 }),
    ),
  )
  const { user } = await editFarm()

  const picker = await openPicker(user)
  await user.type(picker.getByLabelText('Search plants'), 'Night jasmine')
  await user.click(await picker.findByRole('button', { name: 'Not here? Search online for "Night jasmine"' }))
  expect(await picker.findByText("The online search can't be reached right now.")).toBeInTheDocument()
  await user.click(picker.getByRole('button', { name: 'Add "Night jasmine" with standard numbers' }))
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  await waitFor(() =>
    expect(calls).toEqual([
      ['pot', '1', { x: 1, y: 0, w: 1, h: 1, size: 'M', plant: { name: 'Night jasmine', stage: 'growing' } }],
    ]),
  )
})

test('a pot tapped in edit mode opens its pot panel: stages, size and removal that keeps history', async () => {
  const garden = serveGarden()
  const requests: unknown[] = []
  server.use(
    http.patch<{ id: string }, PotPatch>('/api/pots/:id', async ({ request, params }) => {
      const body = await request.json()
      requests.push(['patch', params.id, body])
      Object.assign(garden.areas[0].pots[1], body)
      return HttpResponse.json(garden.areas[0].pots[1])
    }),
    http.delete('/api/pots/:id', ({ params }) => {
      requests.push(['delete', params.id])
      garden.areas[0].pots.splice(1, 1)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user } = await editFarm()

  await openPot(2)
  const sheet = within(await screen.findByRole('dialog', { name: 'Tomato, Marigold' }))
  const stage = (name: string) =>
    within(sheet.getByRole('listitem', { name })).getByRole('radiogroup', { name: 'Stage' })
  expect(within(stage('Tomato')).getByRole('radio', { name: 'Flowering or fruiting' })).toBeChecked()
  expect(within(stage('Marigold')).getByRole('radio', { name: 'Seedling' })).toBeChecked()
  expect(sheet.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(sheet.getByRole('button', { name: 'Small' }))
  await waitFor(() => expect(sheet.getByRole('button', { name: 'Small' })).toHaveAttribute('aria-pressed', 'true'))
  await user.click(sheet.getByRole('button', { name: 'Remove pot' }))
  const question = within(sheet.getByRole('group', { name: 'Remove pot' }))
  expect(
    question.getByText('Remove the pot with the Tomato and Marigold? Their care history stays.'),
  ).toBeInTheDocument()
  await user.click(question.getByRole('button', { name: 'Remove' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(requests).toEqual([
    ['patch', '2', { size: 'S' }],
    ['delete', '2'],
  ])
})

test('a pot sheet in Arrange tells the farm its pot and the part of the view it covers', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'),
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal('innerWidth', 1280)
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockReturnValue(1000)
  const pots: (number | null)[] = []
  const rights: number[] = []
  offs.push(bridge.on('sheet-pot', (potId) => pots.push(potId)))
  offs.push(bridge.on('set-view-inset', ({ right }) => rights.push(right)))
  serveGarden()
  const { user } = await editFarm()

  await openPot(6)
  const sheet = within(await screen.findByRole('dialog', { name: 'Empty pot' }))
  await waitFor(() => expect(rights.at(-1)).toBe(280))
  expect(pots.at(-1)).toBe(6)

  await user.click(sheet.getByRole('button', { name: 'Close' }))

  await waitFor(() => expect(rights.at(-1)).toBe(0))
  expect(pots.at(-1)).toBeNull()
})

test('an empty pot is removed without a word about plants', async () => {
  serveGarden()
  const { user } = await editFarm()

  await openPot(6)
  const sheet = within(await screen.findByRole('dialog', { name: 'Empty pot' }))
  await user.click(sheet.getByRole('button', { name: 'Remove pot' }))

  expect(
    within(sheet.getByRole('group', { name: 'Remove pot' })).getByText('Remove this empty pot?'),
  ).toBeInTheDocument()
})

test('Move, then a free spot in the same yard, moves the pot there', async () => {
  const garden = serveGarden()
  const patched = servePatch(garden)
  const { user } = await editFarm()

  await openPot(1)
  await user.click(await screen.findByRole('button', { name: 'Move' }))
  expect(await screen.findByText('Tap a free spot in the same yard.')).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  await select({ x: 0, y: 0, w: 1, h: 1 }, 2)
  expect(patched).not.toHaveBeenCalled()
  await select({ x: 5, y: 3, w: 1, h: 1 })

  await waitFor(() => expect(patched.mock.calls).toEqual([['1', { x: 5, y: 3 }]]))
  await waitFor(() => expect(screen.queryByText('Tap a free spot in the same yard.')).not.toBeInTheDocument())
})

test('cancelling a move leaves the pot where it is, and the next selection is a selection', async () => {
  serveGarden()
  const { user } = await editFarm()

  await openPot(1)
  await user.click(await screen.findByRole('button', { name: 'Move' }))
  await user.click(await screen.findByRole('button', { name: 'Cancel' }))
  expect(screen.queryByText('Tap a free spot in the same yard.')).not.toBeInTheDocument()

  await openPicker(user, { x: 5, y: 3, w: 1, h: 1 })
  expect(screen.getByRole('dialog', { name: 'Plant in Front yard' })).toBeInTheDocument()
})

test('Add another plant puts the chosen plant into the same pot', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const { user } = await editFarm()

  await openPot(1)
  await user.click(await screen.findByRole('button', { name: 'Add another plant' }))
  const picker = within(await screen.findByRole('dialog', { name: 'Add a plant to this pot' }))
  expect(picker.queryByRole('group', { name: 'Pot size' })).not.toBeInTheDocument()
  await user.type(picker.getByLabelText('Search plants'), 'mi')
  await user.click(await picker.findByRole('button', { name: /^Mint/ }))
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  const sheet = within(await screen.findByRole('dialog', { name: /^Basil/ }))
  expect(await sheet.findByRole('listitem', { name: 'Mint' })).toBeInTheDocument()
  expect(calls).toEqual([['plant', '1', { catalogue_key: 'mint', stage: 'growing' }]])
})

test('Add several asks which yard, then places every chosen plant with its count in one request', async () => {
  serveGarden()
  const posted = vi.fn()
  server.use(
    http.post<{ id: string }, { items: PlantingItem[] }>('/api/areas/:id/plantings', async ({ request, params }) => {
      posted(params.id, await request.json())
      return HttpResponse.json([], { status: 201 })
    }),
  )
  const { user } = await editFarm()

  await user.click(screen.getByRole('button', { name: 'Add several' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Balcony' }))
  const picker = within(await screen.findByRole('dialog', { name: 'Add several' }))
  await user.type(picker.getByLabelText('Search plants'), 'herb')
  await user.click(await picker.findByRole('button', { name: /^Tulsi/ }))
  await user.click(picker.getByRole('button', { name: /^Mint/ }))
  await user.click(picker.getByRole('button', { name: 'One more Tulsi' }))
  await user.click(picker.getByRole('button', { name: 'One more Tulsi' }))
  expect(picker.queryByRole('button', { name: /Search online/ })).not.toBeInTheDocument()
  await user.click(picker.getByRole('button', { name: 'Small' }))
  await user.click(picker.getByRole('button', { name: 'Place 4 plants' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(posted.mock.calls).toEqual([
    [
      '2',
      {
        items: [
          { catalogue_key: 'tulsi', stage: 'growing', size: 'S', count: 3 },
          { catalogue_key: 'mint', stage: 'growing', size: 'S', count: 1 },
        ],
      },
    ],
  ])
})

test('Add several says when there is not room', async () => {
  serveGarden()
  server.use(
    http.post('/api/areas/:id/plantings', () =>
      HttpResponse.json({ detail: 'There is not room for all of these.' }, { status: 409 }),
    ),
  )
  const { user } = await editFarm()

  await user.click(screen.getByRole('button', { name: 'Add several' }))
  await user.click(await screen.findByRole('menuitem', { name: 'Front yard' }))
  const picker = within(await screen.findByRole('dialog', { name: 'Add several' }))
  await user.type(picker.getByLabelText('Search plants'), 'tul')
  await user.click(await picker.findByRole('button', { name: /^Tulsi/ }))
  await user.click(picker.getByRole('button', { name: 'Place 1 plant' }))

  expect(
    await picker.findByText("There isn't room for all of these here. Choose fewer, or make the area bigger."),
  ).toBeInTheDocument()
})

test('a pot dragged on the farm is saved where it was dropped', async () => {
  const garden = serveGarden()
  const patched = servePatch(garden)
  await editFarm()

  const results = vi.fn()
  const off = bridge.on('move-pot-result', results)
  act(() => bridge.emit('move-pot', { potId: 1, x: 5, y: 3 }))

  await waitFor(() => expect(patched.mock.calls).toEqual([['1', { x: 5, y: 3 }]]))
  await waitFor(() => expect(results).toHaveBeenCalledExactlyOnceWith({ potId: 1, ok: true }))
  off()
})

test('a pot dropped where it cannot go says so', async () => {
  const garden = serveGarden()
  servePatch(garden, () => true)
  await editFarm()

  const results = vi.fn()
  const off = bridge.on('move-pot-result', results)
  act(() => bridge.emit('move-pot', { potId: 1, x: 2, y: 1 }))

  expect(await screen.findByText('That overlaps another pot.')).toBeInTheDocument()
  expect(results).toHaveBeenCalledExactlyOnceWith({ potId: 1, ok: false })
  off()
})

test('the pot panel changes the footprint, and says when it does not fit', async () => {
  const garden = serveGarden()
  let full = false
  const patched = servePatch(garden, () => full)
  const { user } = await editFarm()

  await openPot(1)
  const sheet = within(await screen.findByRole('dialog', { name: 'Basil' }))
  expect(sheet.getByText('Medium pot in Front yard')).toBeInTheDocument()
  expect(sheet.getByRole('button', { name: 'Cover less width' })).toBeDisabled()
  await user.click(sheet.getByRole('button', { name: 'Cover more width' }))
  await waitFor(() =>
    expect(within(sheet.getByRole('group', { name: 'Width it covers' })).getByText('2 ft')).toBeInTheDocument(),
  )
  full = true
  await user.click(sheet.getByRole('button', { name: 'Cover more depth' }))

  expect(await sheet.findByText("It doesn't fit: that space is taken or off the edge.")).toBeInTheDocument()
  expect(patched.mock.calls).toEqual([
    ['1', { w: 2, h: 1 }],
    ['1', { w: 2, h: 2 }],
  ])
})

function serveDecorations(fail = () => false) {
  const placed = vi.fn()
  const stored = vi.fn()
  server.use(
    http.post<{ id: string }, { x: number; y: number; turns: number }>(
      '/api/farm/decorations/:id/place',
      async ({ request, params }) => {
        const body = await request.json()
        placed(params.id, body)
        if (fail()) return HttpResponse.json({ detail: 'That spot is taken.' }, { status: 409 })
        return HttpResponse.json({ id: Number(params.id), item_key: 'bench', ...body })
      },
    ),
    http.post<{ id: string }>('/api/farm/decorations/:id/store', ({ params }) => {
      stored(params.id)
      return HttpResponse.json({ id: Number(params.id), item_key: 'bench', x: null, y: null, turns: 0, lit: true })
    }),
  )
  return { placed, stored }
}

const openDecoration = (id: number) => act(() => bridge.emit('open-decoration', id))

test('a decoration tapped in Arrange gets the one action bar: Move, Turn, Put away and Done on one row', async () => {
  const { placed, stored } = serveDecorations()
  const { user } = await editFarm()

  await openDecoration(1)
  const bar = within(await screen.findByRole('region', { name: 'Bench' }))
  expect(bar.getAllByRole('button').map((button) => button.textContent)).toEqual(['Move', 'Turn', 'Put away', 'Done'])
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  await user.click(bar.getByRole('button', { name: 'Turn the Bench' }))
  await waitFor(() => expect(placed.mock.calls).toEqual([['1', { x: 8, y: 16, turns: 1 }]]))
  await user.click(bar.getByRole('button', { name: 'Put away the Bench' }))

  await waitFor(() => expect(stored).toHaveBeenCalledExactlyOnceWith('1'))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Bench' })).not.toBeInTheDocument())
  expect(screen.getByText('Arranging the garden')).toBeInTheDocument()
})

test('the picked decoration is told to the farm, which rings it, until a tap elsewhere picks nothing', async () => {
  const shown: (number | null)[] = []
  offs.push(bridge.on('sheet-decoration', (id) => shown.push(id)))
  await editFarm()

  await openDecoration(1)
  await screen.findByRole('region', { name: 'Bench' })
  expect(shown.at(-1)).toBe(1)
  await select({ x: 5, y: 3, w: 1, h: 1 })

  await waitFor(() => expect(shown.at(-1)).toBeNull())
  expect(screen.queryByRole('region', { name: 'Bench' })).not.toBeInTheDocument()
})

test('a turn with no room for it says so on the bar', async () => {
  serveDecorations(() => true)
  const { user } = await editFarm()

  await openDecoration(1)
  const bar = within(await screen.findByRole('region', { name: 'Bench' }))
  await user.click(bar.getByRole('button', { name: 'Turn the Bench' }))

  expect(await bar.findByText("There isn't room to turn it here. Move it somewhere roomier first.")).toBeInTheDocument()
})

test('Move on the bar lifts the decoration to follow the finger, and Place brings Arrange back with it still picked', async () => {
  const { placed } = serveDecorations()
  const mode = vi.fn()
  offs.push(bridge.on('set-place-mode', mode))
  const { user } = await editFarm()

  await openDecoration(1)
  await user.click(within(await screen.findByRole('region', { name: 'Bench' })).getByRole('button', { name: 'Move the Bench' }))
  expect(await screen.findByRole('region', { name: 'Move a decoration' })).toBeInTheDocument()
  expect(mode).toHaveBeenLastCalledWith({ id: 1, at: null, turns: 0 })
  act(() => bridge.emit('place-aim', { at: { x: 10, y: 17 }, fits: true }))
  await user.click(screen.getByRole('button', { name: 'Place' }))

  await waitFor(() => expect(placed.mock.calls).toEqual([['1', { x: 10, y: 17, turns: 0 }]]))
  expect(await screen.findByRole('region', { name: 'Bench' })).toBeInTheDocument()
})

test('stored decorations are a tap away inside Arrange, and one brought out comes back to Arrange if cancelled', async () => {
  const mode = vi.fn()
  offs.push(bridge.on('set-place-mode', mode))
  const { user } = await editFarm()

  await user.click(screen.getByRole('button', { name: 'Stored · 1' }))
  await user.click(within(screen.getByRole('list', { name: 'Stored pieces' })).getByRole('button', { name: 'Bring out the Lantern' }))

  expect(await screen.findByRole('region', { name: 'Place a decoration' })).toHaveTextContent('Place the Lantern')
  expect(mode).toHaveBeenLastCalledWith({ id: 2, at: null, turns: 0 })
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(await screen.findByText('Arranging the garden')).toBeInTheDocument()
})

test('a decoration dragged on the farm is saved where it was dropped, keeping its turn', async () => {
  const { placed } = serveDecorations()
  await editFarm()

  const results = vi.fn()
  offs.push(bridge.on('move-decoration-result', results))
  act(() => bridge.emit('move-decoration', { id: 1, x: 9, y: 17 }))

  await waitFor(() => expect(placed.mock.calls).toEqual([['1', { x: 9, y: 17, turns: 0 }]]))
  await waitFor(() => expect(results).toHaveBeenCalledExactlyOnceWith({ id: 1, ok: true }))
})

test('a decoration dropped where it cannot go says so, and the farm hears it failed', async () => {
  serveDecorations(() => true)
  await editFarm()

  const results = vi.fn()
  offs.push(bridge.on('move-decoration-result', results))
  act(() => bridge.emit('move-decoration-refused', 1))
  expect(screen.getByText('That spot is taken.')).toBeInTheDocument()
  act(() => bridge.emit('move-decoration', { id: 1, x: 9, y: 17 }))

  await waitFor(() => expect(results).toHaveBeenCalledExactlyOnceWith({ id: 1, ok: false }))
})

test('a move the farm refuses says why in the fixed slot, and the next action clears it', async () => {
  serveGarden()
  await editFarm()

  act(() => bridge.emit('move-pot-refused', { potId: 1, reason: 'occupied' }))
  expect(screen.getByText('That spot is taken.')).toBeInTheDocument()
  act(() => bridge.emit('move-pot-refused', { potId: 1, reason: 'outside' }))
  expect(screen.getByText("Keep it inside the yard's squares.")).toBeInTheDocument()
  await select({ x: 5, y: 3, w: 1, h: 1 })

  expect(screen.queryByText("Keep it inside the yard's squares.")).not.toBeInTheDocument()
})

test('a pot tapped while squares are selected drops the selection, so Plant here cannot act on it later', async () => {
  serveGarden()
  await editFarm()
  const cleared = vi.fn()
  offs.push(bridge.on('clear-selection', cleared))

  await select({ x: 1, y: 0, w: 2, h: 1 })
  await openPot(1)

  expect(await screen.findByRole('button', { name: 'Move' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Plant here' })).not.toBeInTheDocument()
  expect(cleared).toHaveBeenCalledOnce()
})

test('Cancel while a plant is saving never removes its pot, and the plant is kept', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const { gate, release } = held()
  const removed = vi.fn()
  server.use(
    http.post('/api/areas/:id/pots', async () => {
      await gate
    }),
    http.delete('/api/pots/:id', ({ params }) => {
      removed(params.id)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user } = await editFarm()

  const picker = await openPicker(user)
  await user.type(picker.getByLabelText('Search plants'), 'tul')
  await user.click(await picker.findByRole('button', { name: /^Tulsi/ }))
  await user.click(picker.getByRole('button', { name: 'Plant it' }))
  await user.click(picker.getByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  release()

  await waitFor(() => expect(calls).toHaveLength(1))
  await settle()
  expect(removed).not.toHaveBeenCalled()
  expect(garden.areas[0].pots.find(({ id }) => id === 20)?.plants.map(({ name }) => name)).toEqual(['Tulsi'])
})

test('Landscape puts a swatch in hand, buys each stroke as it is let go and hands the swatch back on Done', async () => {
  const { user } = await editFarm()
  const tools = vi.fn()
  offs.push(bridge.on('set-landscape-tool', tools))
  const bought: unknown[] = []
  server.use(
    http.post('/api/farm/landscape', async ({ request }) => {
      bought.push(await request.json())
      return HttpResponse.json({ coins: 80, spent: 8 })
    }),
  )

  await user.click(screen.getByRole('button', { name: 'Landscape' }))
  expect(tools).toHaveBeenLastCalledWith({ kind: 'gravel', group: 'ground' })
  await user.click(screen.getByRole('tab', { name: 'Edges' }))
  expect(tools).toHaveBeenLastCalledWith({ kind: 'edging', group: 'edge' })
  await user.click(screen.getByRole('button', { name: /Hedge/ }))
  expect(tools).toHaveBeenLastCalledWith({ kind: 'hedge', group: 'edge' })

  await act(() => bridge.emit('stroke-preview', { count: 3, cost: 24 }))
  expect(screen.getByRole('status')).toHaveTextContent('3 spots · 24 coins')
  const spots = [{ x: 10, y: 20, layer: 'edge_n' as const }]
  await act(() => bridge.emit('landscape-stroke', { kind: 'hedge', spots }))
  await waitFor(() => expect(bought).toEqual([{ kind: 'hedge', spots }]))

  await user.click(screen.getByRole('button', { name: 'Done' }))
  expect(tools).toHaveBeenLastCalledWith(null)
  expect(screen.getByText('Arranging the garden')).toBeInTheDocument()
})

test('a swatch name too long for one line wraps to a second, never cut short', async () => {
  const { user } = await editFarm()

  await user.click(screen.getByRole('button', { name: 'Landscape' }))

  const label = screen.getByText('Flower border')
  expect(label).not.toHaveClass('line-clamp-1')
  expect(label).toHaveClass('line-clamp-2')
})

test('the swatches wrap within the tray rather than scroll past its edge, so none is cut off on a phone', async () => {
  const { user } = await editFarm()

  await user.click(screen.getByRole('button', { name: 'Landscape' }))

  const row = screen.getByRole('button', { name: /Flower border/ }).parentElement
  expect(row).not.toHaveClass('overflow-x-auto')
  expect(row?.className).toMatch(/grid-cols-\[repeat\(auto-fill/)
})

test('the ground hint does not name the surface, since the brush can be over grass or a deck', async () => {
  const { user } = await editFarm()

  await user.click(screen.getByRole('button', { name: 'Landscape' }))

  expect(screen.getByRole('status')).toHaveTextContent('Tap or drag to paint.')
  expect(screen.getByRole('status')).not.toHaveTextContent(/grass/i)
})

test('a stroke the farm refuses is wiped from the ground and the tray says why', async () => {
  const { user } = await editFarm()
  const wiped = vi.fn()
  offs.push(bridge.on('clear-stroke', wiped))
  server.use(http.post('/api/farm/landscape', () => HttpResponse.json({ detail: 'Not enough coins.' }, { status: 409 })))
  await user.click(screen.getByRole('button', { name: 'Landscape' }))

  await act(() => bridge.emit('landscape-stroke', { kind: 'gravel', spots: [{ x: 10, y: 20, layer: 'ground' }] }))

  expect(await screen.findByText('Not enough coins.')).toBeInTheDocument()
  expect(wiped).toHaveBeenCalledOnce()
})

test('the landscape tabs follow the arrow keys, keep one Tab stop and name the samples they show', async () => {
  const { user } = await editFarm()
  await user.click(screen.getByRole('button', { name: 'Landscape' }))
  const tab = (name: string) => screen.getByRole('tab', { name })
  expect(screen.getByRole('tabpanel', { name: 'Ground' })).toBeInTheDocument()

  tab('Ground').focus()
  await user.keyboard('{ArrowRight}')

  expect(tab('Paths')).toHaveFocus()
  expect(tab('Paths')).toHaveAttribute('aria-selected', 'true')
  expect(screen.getByRole('tabpanel', { name: 'Paths' })).toBeInTheDocument()
  expect(screen.getAllByRole('tab').filter(({ tabIndex }) => tabIndex === 0)).toEqual([tab('Paths')])
  await user.keyboard('{ArrowLeft}{ArrowLeft}')
  expect(tab('Plants')).toHaveAttribute('aria-selected', 'true')
  await user.keyboard('{Home}')
  expect(tab('Ground')).toHaveFocus()
})
