import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type {
  Area,
  AreaCreate,
  Garden,
  GardenPatch,
  PlantCreate,
  PlantingItem,
  Plant,
  Pot,
  PotCreate,
  PotPatch,
  ProfileSummary,
} from '../api/types'
import App from '../App'
import { demoCatalogue, demoGarden, demoOnline, demoPlaces, server } from '../test/handlers'

const world = vi.hoisted(() => ({ heroes: [] as unknown[] }))

interface Rect {
  x: number
  y: number
  w: number
  h: number
}

interface SceneProps {
  area: { kind: string; width_ft: number; depth_ft: number; sun: string }
  pots: { id: number; x: number; y: number; w?: number; h?: number; plants: { name: string }[] }[]
  editing?: boolean
  highlightCells?: { x: number; y: number }[]
  covered?: boolean
  onPotTap: (potId: number) => void
  onSelectCells?: (rect: Rect) => void
  onPotMove?: (potId: number, cell: { x: number; y: number }) => void
}

const scene = vi.hoisted(() => ({ props: undefined as SceneProps | undefined }))

vi.mock('../garden/AreaScene', async () => {
  const { potLabel } = await import('../garden/sceneModel')
  return {
    AreaScene: (props: SceneProps) => {
      scene.props = props
      const { kind, width_ft, depth_ft, sun } = props.area
      return (
        <div data-testid="scene" data-editing={String(Boolean(props.editing))}>
          <p>{`${kind} ${width_ft} by ${depth_ft} facing ${sun}`}</p>
          {props.pots.map((pot) => (
            <button key={pot.id} type="button" onClick={() => props.onPotTap(pot.id)}>
              {`${potLabel(pot)}${pot.w && pot.w > 1 ? `, ${pot.w} by ${pot.h}` : ''}`}
            </button>
          ))}
          <p data-testid="highlight">{(props.highlightCells ?? []).map(({ x, y }) => `${x},${y}`).join(' ')}</p>
        </div>
      )
    },
  }
})

const select = (rect: Rect) => act(() => scene.props?.onSelectCells?.(rect))
const drop = (potId: number, cell: { x: number; y: number }) => act(() => scene.props?.onPotMove?.(potId, cell))
const drawn = () => screen.getByTestId('scene').querySelector('p')?.textContent

vi.mock('../world', async (importOriginal) => {
  const THREE = await import('three')
  const actual = await importOriginal<typeof import('../world')>()
  return {
    ...actual,
    createStage: () => ({
      scene: new THREE.Scene(),
      camera: new THREE.PerspectiveCamera(35, 1, 0.05, 400),
      frame() {},
      pick: () => null,
      onTick: () => () => {},
      invalidate() {},
      pause() {},
      dispose() {},
    }),
    buildHero: (options: unknown) => {
      world.heroes.push(options)
      return Promise.resolve({ object: new THREE.Group(), play() {}, update() {} })
    },
  }
})

afterEach(() => {
  world.heroes.length = 0
  scene.props = undefined
})

const estimated: ProfileSummary = {
  ...demoGarden.areas[0].pots[0].plants[0].profile,
  id: 9,
  display_name: 'Curry leaf',
  category: 'shrub',
  catalogue_key: null,
  model: null,
  form: 'upright_shrub',
  needs_review: true,
  estimated: true,
  light: 'part_sun',
  notes: 'A small tropical tree whose leaves are used in cooking.',
}

function serveGarden() {
  const garden = structuredClone(demoGarden)
  server.use(http.get('/api/garden', () => HttpResponse.json(garden)))
  return garden
}

function renderSetup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/setup']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

type User = ReturnType<typeof userEvent.setup>

const settle = () => new Promise((resolve) => setTimeout(resolve, 400))

function servePlanting(garden: Garden, areaIndex = 0) {
  const calls: unknown[][] = []
  let nextPot = 20
  let nextPlant = 40
  server.use(
    http.post<{ id: string }, PotCreate>('/api/areas/:id/pots', async ({ request, params }) => {
      const body = await request.json()
      calls.push(['pot', params.id, body])
      const pot: Pot = { w: 1, h: 1, ...body, id: nextPot++, area_id: Number(params.id), sheltered: false, plants: [] }
      garden.areas[areaIndex].pots.push(pot)
      return HttpResponse.json(pot, { status: 201 })
    }),
    http.post<{ id: string }, PlantCreate>('/api/pots/:id/plants', async ({ request, params }) => {
      const body = await request.json()
      calls.push(['plant', params.id, body])
      const pot = garden.areas.flatMap(({ pots }) => pots).find(({ id }) => id === Number(params.id))
      const entry = 'catalogue_key' in body && demoCatalogue.find(({ key }) => key === body.catalogue_key)
      const profile: ProfileSummary = entry
        ? { ...estimated, display_name: entry.name, catalogue_key: entry.key, needs_review: false, estimated: false }
        : estimated
      const plant: Plant = { id: nextPlant++, pot_id: Number(params.id), name: profile.display_name, variety: null, stage: body.stage, profile }
      pot?.plants.push(plant)
      return HttpResponse.json(plant, { status: 201 })
    }),
  )
  return calls
}

async function openPicker(user: User, rect: Rect = { x: 1, y: 0, w: 1, h: 1 }) {
  await screen.findByTestId('scene')
  await select(rect)
  await user.click(screen.getByRole('button', { name: 'Add plant here' }))
  return within(screen.getByRole('dialog', { name: /^Plant at / }))
}

test('the setup route edits the layout on the 3D area, not on the flat grid', async () => {
  serveGarden()
  renderSetup()

  expect(await screen.findByTestId('scene')).toHaveAttribute('data-editing', 'true')
  expect(drawn()).toBe('balcony 6 by 4 facing S')
  expect(screen.getByRole('button', { name: 'Basil, column 1, row 1' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /^Empty spot/ })).not.toBeInTheDocument()
})

test('a selection shows on the floor until it is cleared', async () => {
  serveGarden()
  const user = renderSetup()

  await screen.findByTestId('scene')
  await select({ x: 1, y: 0, w: 2, h: 2 })
  expect(screen.getByTestId('highlight')).toHaveTextContent('1,0 2,0 1,1 2,1')
  expect(screen.getByText('2 by 2 feet from column 2, row 1')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Clear' }))

  expect(screen.getByTestId('highlight')).toHaveTextContent('')
  expect(screen.queryByRole('button', { name: 'Add plant here' })).not.toBeInTheDocument()
})

test('first run is three steps on one page: the place, the first area, its plants', async () => {
  let garden: Garden | undefined
  const posted: unknown[] = []
  server.use(
    http.get('/api/garden', () => (garden ? HttpResponse.json(garden) : HttpResponse.json({}, { status: 404 }))),
    http.post('/api/garden', async ({ request }) => {
      posted.push(await request.json())
      garden = { ...structuredClone(demoGarden), name: 'Balcony pots', areas: [] }
      return HttpResponse.json(garden, { status: 201 })
    }),
    http.post<never, AreaCreate>('/api/areas', async ({ request }) => {
      const body = await request.json()
      posted.push(body)
      const area: Area = { kind: 'balcony', ...body, id: 5, pots: [] }
      garden?.areas.push(area)
      return HttpResponse.json(area, { status: 201 })
    }),
  )
  const user = renderSetup()

  const steps = await screen.findByRole('list', { name: 'Steps' })
  expect(within(steps).getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
    '1. Where your garden is',
    '2. Your first area',
    '3. Its plants',
  ])
  await user.type(screen.getByLabelText('Garden name'), 'Balcony pots')
  await user.type(screen.getByLabelText('Nearest town or city'), 'Demo')
  await user.click(await screen.findByRole('button', { name: 'Demo Town, Nebraska, United States' }))
  await user.click(screen.getByRole('button', { name: 'Create garden' }))

  const area = within(await screen.findByRole('form', { name: 'New area' }))
  await user.type(area.getByLabelText('Name'), 'Terrace')
  await user.click(area.getByRole('button', { name: 'Wider' }))
  await user.click(area.getByRole('button', { name: 'Shallower' }))
  await user.click(area.getByRole('button', { name: 'West' }))
  await user.click(area.getByRole('button', { name: 'Ground bed' }))
  await user.click(area.getByRole('button', { name: 'Add area' }))

  await waitFor(() => expect(screen.getByTestId('scene')).toHaveAttribute('data-editing', 'true'))
  expect(drawn()).toBe('bed 5 by 2 facing W')
  expect(screen.getByRole('list', { name: 'Steps' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Done, go to the garden' })).toHaveAttribute('href', '/')
  expect(posted).toEqual([
    { name: 'Balcony pots', latitude: 40, longitude: -100, timezone: 'America/Chicago' },
    { name: 'Terrace', width_ft: 5, depth_ft: 2, sun: 'W', rain_reaches: false, kind: 'bed' },
  ])
})

test('garden details save the name, a new place and the character, with a live preview', async () => {
  const garden = serveGarden()
  const patched = vi.fn()
  server.use(
    http.patch<never, GardenPatch>('/api/garden', async ({ request }) => {
      const body = await request.json()
      patched(body)
      Object.assign(garden, body)
      return HttpResponse.json(garden)
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit garden' }))
  const form = within(screen.getByRole('form', { name: 'Garden details' }))
  await waitFor(() => expect(world.heroes).toContainEqual({ outfit: 'everyday', beard: true }))
  expect(form.getByRole('button', { name: 'Everyday' })).toHaveAttribute('aria-pressed', 'true')
  await user.clear(form.getByLabelText('Garden name'))
  await user.type(form.getByLabelText('Garden name'), 'Rooftop')
  await user.type(form.getByLabelText('Nearest town or city'), 'Demo')
  await user.click(await form.findByRole('button', { name: 'Demo Springs' }))
  await user.click(form.getByRole('button', { name: 'Gardening' }))
  await user.click(form.getByLabelText('Beard'))
  await waitFor(() => expect(world.heroes.at(-1)).toEqual({ outfit: 'gardening', beard: false }))
  await user.click(form.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(screen.queryByRole('form', { name: 'Garden details' })).not.toBeInTheDocument())
  expect(patched.mock.calls).toEqual([
    [
      {
        name: 'Rooftop',
        outfit: 'gardening',
        beard: false,
        latitude: demoPlaces[1].latitude,
        longitude: demoPlaces[1].longitude,
        timezone: demoPlaces[1].timezone,
      },
    ],
  ])
})

test('garden details without a new place leave the place alone', async () => {
  serveGarden()
  const patched = vi.fn()
  server.use(
    http.patch('/api/garden', async ({ request }) => {
      patched(await request.json())
      return HttpResponse.json(demoGarden)
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit garden' }))
  await user.click(screen.getByRole('button', { name: 'Weekend' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(patched).toHaveBeenCalledWith({ name: 'Demo garden', outfit: 'weekend', beard: true }))
})

test('the area editor redraws the area as the numbers change and saves every field', async () => {
  const garden = serveGarden()
  const patched = vi.fn()
  server.use(
    http.patch<{ id: string }, Partial<Area>>('/api/areas/:id', async ({ request, params }) => {
      const body = await request.json()
      patched(params.id, body)
      Object.assign(garden.areas[0], body)
      return HttpResponse.json(garden.areas[0])
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit area' }))
  const form = within(screen.getByRole('form', { name: 'Front yard' }))
  expect(form.getByRole('button', { name: 'South' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(form.getByRole('button', { name: 'Wider' }))
  await user.click(form.getByRole('button', { name: 'Deeper' }))
  expect(drawn()).toBe('balcony 7 by 5 facing S')
  await user.clear(form.getByLabelText('Name'))
  await user.type(form.getByLabelText('Name'), 'Porch')
  await user.click(form.getByRole('button', { name: 'North-east' }))
  await user.click(form.getByLabelText('Rain reaches it'))
  await user.click(form.getByRole('button', { name: 'Ground bed' }))
  expect(drawn()).toBe('bed 7 by 5 facing NE')
  await user.click(form.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('tab', { name: 'Porch' })).toBeInTheDocument()
  expect(patched).toHaveBeenCalledWith('1', {
    name: 'Porch',
    width_ft: 7,
    depth_ft: 5,
    sun: 'NE',
    rain_reaches: false,
    kind: 'bed',
  })
})

test('cancelling the area editor puts the drawing back', async () => {
  serveGarden()
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit area' }))
  await user.click(screen.getByRole('button', { name: 'Narrower' }))
  expect(drawn()).toBe('balcony 5 by 4 facing S')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(drawn()).toBe('balcony 6 by 4 facing S')
})

test('a new area is drawn while it is filled in and added with its kind', async () => {
  const garden = serveGarden()
  const posted = vi.fn()
  server.use(
    http.post<never, AreaCreate>('/api/areas', async ({ request }) => {
      const body = await request.json()
      posted(body)
      const area: Area = { kind: 'balcony', ...body, id: 3, pots: [] }
      garden.areas.push(area)
      return HttpResponse.json(area, { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Add area' }))
  const form = within(screen.getByRole('form', { name: 'New area' }))
  expect(drawn()).toBe('balcony 4 by 3 facing S')
  expect(screen.getByTestId('scene')).toHaveAttribute('data-editing', 'false')
  await user.type(form.getByLabelText('Name'), 'Window box')
  await user.click(form.getByRole('button', { name: 'Shallower' }))
  expect(drawn()).toBe('balcony 4 by 2 facing S')
  await user.click(form.getByRole('button', { name: 'Add area' }))

  expect(await screen.findByRole('tab', { name: 'Window box', selected: true })).toBeInTheDocument()
  expect(posted).toHaveBeenCalledWith({
    name: 'Window box',
    width_ft: 4,
    depth_ft: 2,
    sun: 'S',
    rain_reaches: false,
    kind: 'balcony',
  })
  await waitFor(() => expect(screen.getByTestId('scene')).toHaveAttribute('data-editing', 'true'))
})

test('removing an area says its history stays', async () => {
  const garden = serveGarden()
  const deleted = vi.fn()
  server.use(
    http.delete('/api/areas/:id', ({ params }) => {
      deleted(params.id)
      garden.areas.shift()
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit area' }))
  await user.click(screen.getByRole('button', { name: 'Remove area' }))
  expect(screen.getByText("Remove Front yard? Its pots' care history stays.")).toBeInTheDocument()
  expect(deleted).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Remove' }))

  expect(await screen.findByRole('tab', { name: 'Balcony', selected: true })).toBeInTheDocument()
  expect(deleted).toHaveBeenCalledWith('1')
})

test('tapping a free spot and then a plant puts a pot there with that plant', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const searches: (string | null)[] = []
  server.use(
    http.get('/api/catalogue', ({ request }) => {
      searches.push(new URL(request.url).searchParams.get('q'))
      return HttpResponse.json(demoCatalogue)
    }),
  )
  const user = renderSetup()

  const picker = await openPicker(user)
  expect(screen.getByRole('dialog', { name: 'Plant at column 2, row 1' })).toBeInTheDocument()
  expect(picker.getByRole('button', { name: 'Growing' })).toHaveAttribute('aria-pressed', 'true')
  expect(picker.getByRole('button', { name: 'Medium' })).toHaveAttribute('aria-pressed', 'true')
  await user.type(picker.getByLabelText('Search plants'), 'tul')
  const tulsi = await picker.findByRole('button', { name: /^Tulsi/ })
  expect(searches).toEqual(['tul'])
  expect(within(tulsi).getByText('Ocimum tenuiflorum')).toBeInTheDocument()
  expect(within(tulsi).getByText('Full sun')).toBeInTheDocument()
  expect(within(picker.getByRole('button', { name: /^Mint/ })).getByText('Part sun')).toBeInTheDocument()
  await user.click(picker.getByRole('button', { name: 'Seedling' }))
  await user.click(picker.getByRole('button', { name: 'Large' }))
  await user.click(tulsi)

  expect(await screen.findByRole('button', { name: 'Tulsi, column 2, row 1' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(calls).toEqual([
    ['pot', '1', { x: 1, y: 0, w: 1, h: 1, size: 'L' }],
    ['plant', '20', { catalogue_key: 'tulsi', stage: 'seedling' }],
  ])
})

test('with an empty search box the plants added most recently come first', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const user = renderSetup()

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

  await waitFor(() => expect(calls).toContainEqual(['plant', '20', { catalogue_key: 'rosemary', stage: 'growing' }]))
})

test('a plant found online is added by its scientific name and shows as estimated', async () => {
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
  const user = renderSetup()

  const picker = await openPicker(user)
  await user.type(picker.getByLabelText('Search plants'), 'curry leaf')
  await settle()
  expect(searched).not.toHaveBeenCalled()
  await user.click(await picker.findByRole('button', { name: 'Not here? Search online for "curry leaf"' }))
  const online = within(await picker.findByRole('list', { name: 'Found online' }))
  expect(online.getAllByRole('button')).toHaveLength(2)
  expect(online.getByRole('button', { name: /^Clausena excavata/ })).toBeInTheDocument()
  await user.click(online.getByRole('button', { name: /^Curry Leaf/ }))

  const sheet = within(await screen.findByRole('dialog', { name: 'Pot at column 2, row 1' }))
  const row = within(sheet.getByRole('listitem', { name: 'Curry leaf' }))
  expect(row.getByText('Estimated')).toBeInTheDocument()
  expect(row.getByRole('button', { name: 'Check these numbers' })).toBeInTheDocument()
  expect(row.getByText('Part sun. A small tropical tree whose leaves are used in cooking.')).toBeInTheDocument()
  expect(searched.mock.calls).toEqual([['curry leaf']])
  expect(calls).toEqual([
    ['pot', '1', { x: 1, y: 0, w: 1, h: 1, size: 'M' }],
    [
      'plant',
      '20',
      { scientific_name: 'Bergera koenigii', common_name: 'Curry Leaf', inat_id: 1579705, stage: 'growing' },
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
  const user = renderSetup()

  const picker = await openPicker(user)
  await user.type(picker.getByLabelText('Search plants'), 'Night jasmine')
  await user.click(await picker.findByRole('button', { name: 'Not here? Search online for "Night jasmine"' }))
  expect(await picker.findByText("The online search can't be reached right now.")).toBeInTheDocument()
  await user.click(picker.getByRole('button', { name: 'Add "Night jasmine" with standard numbers' }))

  await waitFor(() => expect(calls).toContainEqual(['plant', '20', { name: 'Night jasmine', stage: 'growing' }]))
})

test('the pot sheet lists the plants with their stage, resizes and removes the pot keeping its history', async () => {
  const garden = serveGarden()
  const pot = garden.areas[0].pots[1]
  const requests: unknown[] = []
  server.use(
    http.patch<{ id: string }, PotPatch>('/api/pots/:id', async ({ request, params }) => {
      const body = await request.json()
      requests.push(['patch', params.id, body])
      Object.assign(pot, body)
      return HttpResponse.json(pot)
    }),
    http.delete('/api/pots/:id', ({ params }) => {
      requests.push(['delete', params.id])
      garden.areas[0].pots.splice(1, 1)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Tomato, Marigold, column 3, row 2' }))
  const sheet = within(screen.getByRole('dialog', { name: 'Pot at column 3, row 2' }))
  expect(within(sheet.getByRole('listitem', { name: 'Tomato' })).getByLabelText('Stage')).toHaveValue('blooming')
  expect(within(sheet.getByRole('listitem', { name: 'Marigold' })).getByLabelText('Stage')).toHaveValue('seedling')
  expect(sheet.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(sheet.getByRole('button', { name: 'Small' }))
  await waitFor(() => expect(sheet.getByRole('button', { name: 'Small' })).toHaveAttribute('aria-pressed', 'true'))
  await user.click(sheet.getByRole('button', { name: 'Remove pot' }))
  const question = within(sheet.getByRole('group', { name: 'Remove pot' }))
  expect(question.getByText("Remove this pot? Its plants' care history stays.")).toBeInTheDocument()
  await user.click(question.getByRole('button', { name: 'Remove' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.queryByRole('button', { name: /^Tomato/ })).not.toBeInTheDocument()
  expect(requests).toEqual([
    ['patch', '2', { size: 'S' }],
    ['delete', '2'],
  ])
})

test('an empty pot is removed without a word about plants', async () => {
  serveGarden()
  const user = renderSetup()

  await user.click(await screen.findByRole('tab', { name: 'Balcony' }))
  await user.click(await screen.findByRole('button', { name: 'Empty pot, column 1, row 3' }))
  await user.click(screen.getByRole('button', { name: 'Remove pot' }))

  expect(within(screen.getByRole('group', { name: 'Remove pot' })).getByText('Remove this pot?')).toBeInTheDocument()
})

test('Move, then a free spot, moves the pot there', async () => {
  const garden = serveGarden()
  const [pot] = garden.areas[0].pots
  const patched = vi.fn()
  server.use(
    http.patch<{ id: string }, PotPatch>('/api/pots/:id', async ({ request, params }) => {
      const body = await request.json()
      patched(params.id, body)
      Object.assign(pot, body)
      return HttpResponse.json(pot)
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Basil, column 1, row 1' }))
  await user.click(screen.getByRole('button', { name: 'Move' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByText('Tap a free spot for this pot.')).toBeInTheDocument()
  await select({ x: 5, y: 3, w: 1, h: 1 })

  expect(await screen.findByRole('button', { name: 'Basil, column 6, row 4' })).toBeInTheDocument()
  expect(patched.mock.calls).toEqual([['1', { x: 5, y: 3 }]])
  expect(screen.queryByText('Tap a free spot for this pot.')).not.toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

test('cancelling a move leaves the pot where it is', async () => {
  serveGarden()
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Basil, column 1, row 1' }))
  await user.click(screen.getByRole('button', { name: 'Move' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByText('Tap a free spot for this pot.')).not.toBeInTheDocument()

  await openPicker(user, { x: 5, y: 3, w: 1, h: 1 })
  expect(screen.getByRole('dialog', { name: 'Plant at column 6, row 4' })).toBeInTheDocument()
})

test('Add another plant puts the chosen plant into the same pot', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Basil, column 1, row 1' }))
  await user.click(screen.getByRole('button', { name: 'Add another plant' }))
  const picker = within(screen.getByRole('dialog', { name: 'Add a plant to this pot' }))
  expect(picker.queryByRole('group', { name: 'Pot size' })).not.toBeInTheDocument()
  await user.type(picker.getByLabelText('Search plants'), 'mi')
  await user.click(await picker.findByRole('button', { name: /^Mint/ }))

  const sheet = within(await screen.findByRole('dialog', { name: 'Pot at column 1, row 1' }))
  expect(await sheet.findByRole('listitem', { name: 'Mint' })).toBeInTheDocument()
  expect(calls).toEqual([['plant', '1', { catalogue_key: 'mint', stage: 'growing' }]])
})

test('Add several places every chosen plant with its count in one request', async () => {
  serveGarden()
  const posted = vi.fn()
  server.use(
    http.post<{ id: string }, { items: PlantingItem[] }>('/api/areas/:id/plantings', async ({ request, params }) => {
      posted(params.id, await request.json())
      return HttpResponse.json([], { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Add several' }))
  const picker = within(screen.getByRole('dialog', { name: 'Add several' }))
  await user.type(picker.getByLabelText('Search plants'), 'herb')
  await user.click(await picker.findByRole('button', { name: /^Tulsi/ }))
  await user.click(picker.getByRole('button', { name: /^Mint/ }))
  await user.click(picker.getByRole('button', { name: 'One more Tulsi' }))
  await user.click(picker.getByRole('button', { name: 'One more Tulsi' }))
  await user.click(picker.getByRole('button', { name: 'One less Mint' }))
  await user.click(picker.getByRole('button', { name: /^Mint/ }))
  expect(picker.queryByRole('button', { name: /Search online/ })).not.toBeInTheDocument()
  await user.click(picker.getByRole('button', { name: 'Small' }))
  await user.click(picker.getByRole('button', { name: 'Place 4 plants' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(posted.mock.calls).toEqual([
    [
      '1',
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
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Add several' }))
  const picker = within(screen.getByRole('dialog', { name: 'Add several' }))
  await user.type(picker.getByLabelText('Search plants'), 'tul')
  await user.click(await picker.findByRole('button', { name: /^Tulsi/ }))
  await user.click(picker.getByRole('button', { name: 'Place 1 plant' }))

  expect(await picker.findByText("There isn't room for all of these here. Choose fewer, or make the area bigger.")).toBeInTheDocument()
})

test('a selection of several squares makes one pot with that footprint', async () => {
  const garden = serveGarden()
  const calls = servePlanting(garden)
  const user = renderSetup()

  const picker = await openPicker(user, { x: 3, y: 0, w: 2, h: 2 })
  expect(screen.getByRole('dialog', { name: 'Plant at column 4, row 1, 2 by 2 feet' })).toBeInTheDocument()
  await user.type(picker.getByLabelText('Search plants'), 'tul')
  await user.click(await picker.findByRole('button', { name: /^Tulsi/ }))

  expect(await screen.findByRole('button', { name: 'Tulsi, column 4, row 1, 2 by 2' })).toBeInTheDocument()
  expect(calls[0]).toEqual(['pot', '1', { x: 3, y: 0, w: 2, h: 2, size: 'M' }])
  expect(screen.getByTestId('highlight')).toHaveTextContent('')
})

test('dragging a pot to a new square saves it there', async () => {
  const garden = serveGarden()
  const [pot] = garden.areas[0].pots
  const patched = vi.fn()
  server.use(
    http.patch<{ id: string }, PotPatch>('/api/pots/:id', async ({ request, params }) => {
      const body = await request.json()
      patched(params.id, body)
      Object.assign(pot, body)
      return HttpResponse.json(pot)
    }),
  )
  renderSetup()

  await screen.findByTestId('scene')
  await drop(1, { x: 5, y: 3 })

  expect(await screen.findByRole('button', { name: 'Basil, column 6, row 4' })).toBeInTheDocument()
  expect(patched.mock.calls).toEqual([['1', { x: 5, y: 3 }]])
})

test('a pot dropped where it cannot go says so and stays put', async () => {
  serveGarden()
  server.use(
    http.patch('/api/pots/:id', () => HttpResponse.json({ detail: 'That overlaps another pot.' }, { status: 409 })),
  )
  renderSetup()

  await screen.findByTestId('scene')
  await drop(1, { x: 2, y: 1 })

  expect(await screen.findByText("The pot can't go there: that space is taken or off the edge.")).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Basil, column 1, row 1' })).toBeInTheDocument()
})

test('the pot sheet changes the footprint, and says when it does not fit', async () => {
  const garden = serveGarden()
  const [pot] = garden.areas[0].pots
  const patched = vi.fn()
  let full = false
  server.use(
    http.patch<{ id: string }, PotPatch>('/api/pots/:id', async ({ request, params }) => {
      const body = await request.json()
      patched(params.id, body)
      if (full) return HttpResponse.json({ detail: 'That overlaps another pot.' }, { status: 409 })
      Object.assign(pot, body)
      return HttpResponse.json(pot)
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Basil, column 1, row 1' }))
  const sheet = within(screen.getByRole('dialog', { name: 'Pot at column 1, row 1' }))
  expect(sheet.getByRole('button', { name: 'Cover less width' })).toBeDisabled()
  await user.click(sheet.getByRole('button', { name: 'Cover more width' }))
  await waitFor(() => expect(within(sheet.getByRole('group', { name: 'Width it covers' })).getByText('2 ft')).toBeInTheDocument())
  full = true
  await user.click(sheet.getByRole('button', { name: 'Cover more depth' }))

  expect(await sheet.findByText("It doesn't fit: that space is taken or off the edge.")).toBeInTheDocument()
  expect(patched.mock.calls).toEqual([
    ['1', { w: 2, h: 1 }],
    ['1', { w: 2, h: 2 }],
  ])
})
