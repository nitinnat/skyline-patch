import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { Area, AreaCreate, Garden, GardenPatch, PlantingItem } from '../api/types'
import App from '../App'
import { demoGarden, demoPlaces, fictionalTown, server } from '../test/handlers'

const world = vi.hoisted(() => ({ heroes: [] as unknown[] }))
const plantThumb = vi.hoisted(() => vi.fn((_plants: { stage: string }[], ..._rest: unknown[]) => null))
vi.mock('../components/plantThumbs', () => ({ plantThumb }))

const drawn = () => screen.getByTestId('preview').querySelector('svg')?.getAttribute('aria-label')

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
      drawn: () => ({ calls: 0, triangles: 0 }),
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
})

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
      const area: Area = { kind: 'balcony', room: null, ...body, id: 5, pots: [] }
      garden?.areas.push(area)
      return HttpResponse.json(area, { status: 201 })
    }),
  )
  const user = renderSetup()

  const steps = await screen.findByRole('list', { name: 'Steps' })
  expect(
    within(steps)
      .getAllByRole('heading')
      .map((heading) => heading.textContent),
  ).toEqual(['1. Where your garden is', '2. Your first area', '3. Its plants'])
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

  expect(await screen.findByText(/^Terrace, 5 by 2 feet, ground bed, faces west/)).toBeInTheDocument()
  expect(screen.getByText(/Tap Arrange, then drag across free squares/)).toBeInTheDocument()
  expect(screen.getByRole('list', { name: 'Steps' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Done, go to the garden' })).toHaveAttribute('href', '/')
  expect(posted).toEqual([
    {
      name: 'Balcony pots',
      latitude: 40,
      longitude: -100,
      timezone: 'America/Chicago',
      place_name: 'Demo Town, Nebraska',
    },
    { name: 'Terrace', width_ft: 5, depth_ft: 2, sun: 'W', rain_reaches: false, kind: 'bed', room: null },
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
        place_name: 'Demo Springs',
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

  await user.click(await screen.findByRole('button', { name: 'Edit Front yard' }))
  const form = within(screen.getByRole('form', { name: 'Front yard' }))
  expect(form.getByRole('button', { name: 'South' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(form.getByRole('button', { name: 'Wider' }))
  await user.click(form.getByRole('button', { name: 'Deeper' }))
  expect(drawn()).toBe('Balcony, 7 by 5 feet, facing S')
  await user.clear(form.getByLabelText('Name'))
  await user.type(form.getByLabelText('Name'), 'Porch')
  await user.click(form.getByRole('button', { name: 'North-east' }))
  await user.click(form.getByLabelText('Rain reaches it'))
  await user.click(form.getByRole('button', { name: 'Ground bed' }))
  expect(drawn()).toBe('Ground bed, 7 by 5 feet, facing NE')
  await user.click(form.getByRole('button', { name: 'Save' }))

  expect(await screen.findByRole('button', { name: 'Edit Porch' })).toBeInTheDocument()
  expect(patched).toHaveBeenCalledWith('1', {
    name: 'Porch',
    width_ft: 7,
    depth_ft: 5,
    sun: 'NE',
    rain_reaches: false,
    kind: 'bed',
    room: null,
  })
})

test('cancelling the area editor puts the drawing back', async () => {
  serveGarden()
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit Front yard' }))
  await user.click(screen.getByRole('button', { name: 'Narrower' }))
  expect(drawn()).toBe('Balcony, 5 by 4 feet, facing S')
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(screen.queryByTestId('preview')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Edit Front yard' })).toHaveTextContent('6 by 4 feet')
})

test('a new area is drawn while it is filled in and added with its kind', async () => {
  const garden = serveGarden()
  const posted = vi.fn()
  server.use(
    http.post<never, AreaCreate>('/api/areas', async ({ request }) => {
      const body = await request.json()
      posted(body)
      const area: Area = { kind: 'balcony', room: null, ...body, id: 3, pots: [] }
      garden.areas.push(area)
      return HttpResponse.json(area, { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Add area' }))
  const form = within(screen.getByRole('form', { name: 'New area' }))
  expect(drawn()).toBe('Balcony, 4 by 3 feet, facing S')
  await user.type(form.getByLabelText('Name'), 'Window box')
  await user.click(form.getByRole('button', { name: 'Shallower' }))
  expect(drawn()).toBe('Balcony, 4 by 2 feet, facing S')
  await user.click(form.getByRole('button', { name: 'Add area' }))

  expect(await screen.findByRole('button', { name: 'Edit Window box' })).toBeInTheDocument()
  expect(posted).toHaveBeenCalledWith({
    name: 'Window box',
    width_ft: 4,
    depth_ft: 2,
    sun: 'S',
    rain_reaches: false,
    kind: 'balcony',
    room: null,
  })
  expect(screen.queryByRole('form', { name: 'New area' })).not.toBeInTheDocument()
})

test('an indoor area is a cottage room: its size is the room, its window sets the light, and rain never reaches it', async () => {
  const garden = serveGarden()
  const posted = vi.fn()
  server.use(
    http.post<never, AreaCreate>('/api/areas', async ({ request }) => {
      const body = await request.json()
      posted(body)
      const area: Area = { kind: 'balcony', room: null, ...body, id: 3, pots: [] }
      garden.areas.push(area)
      return HttpResponse.json(area, { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Add area' }))
  const form = within(screen.getByRole('form', { name: 'New area' }))
  await user.type(form.getByLabelText('Name'), 'Kitchen plants')
  await user.click(form.getByLabelText('Rain reaches it'))
  await user.click(form.getByRole('button', { name: 'Indoors' }))
  expect(form.getByRole('button', { name: 'Living room' })).toHaveAttribute('aria-pressed', 'true')
  expect(drawn()).toBe('Indoors, 8 by 6 feet, facing S')
  expect(form.queryByRole('button', { name: 'Wider' })).not.toBeInTheDocument()
  expect(form.queryByLabelText('Rain reaches it')).not.toBeInTheDocument()
  expect(form.getByRole('group', { name: 'Window faces' })).toBeInTheDocument()
  await user.click(form.getByRole('button', { name: 'Kitchen' }))
  await user.click(form.getByRole('button', { name: 'East' }))
  expect(drawn()).toBe('Indoors, 6 by 6 feet, facing E')
  await user.click(form.getByRole('button', { name: 'Add area' }))

  expect(await screen.findByText('Kitchen in the cottage, its window faces east')).toBeInTheDocument()
  expect(posted).toHaveBeenCalledWith({
    name: 'Kitchen plants',
    width_ft: 6,
    depth_ft: 6,
    sun: 'E',
    rain_reaches: false,
    kind: 'indoor',
    room: 'kitchen',
  })
})

test('a room takes its plants from the catalogue in Setup, since it is not a yard on the farm', async () => {
  const garden = serveGarden()
  garden.areas.push({ id: 3, name: 'Living room', width_ft: 8, depth_ft: 6, sun: 'W', rain_reaches: false, kind: 'indoor', room: 'living', pots: [] })
  const planted = vi.fn()
  server.use(
    http.post<{ id: string }, { items: PlantingItem[] }>('/api/areas/:id/plantings', async ({ params, request }) => {
      planted(params.id, await request.json())
      return HttpResponse.json([], { status: 201 })
    }),
  )
  const user = renderSetup()

  expect(screen.queryByRole('button', { name: 'Add plants to Front yard' })).not.toBeInTheDocument()
  await user.click(await screen.findByRole('button', { name: 'Add plants to Living room' }))
  await user.type(screen.getByRole('searchbox', { name: 'Search plants' }), 'tulsi')
  const tulsi = await screen.findByRole('button', { name: /Tulsi/ })
  await waitFor(() => expect(plantThumb).toHaveBeenCalledWith([expect.objectContaining({ catalogue_key: 'tulsi' })], null, undefined, { season: undefined, snug: true }))
  expect(plantThumb.mock.calls.every(([[plant]]) => plant.stage === 'blooming')).toBe(true)
  await user.click(tulsi)
  await user.click(screen.getByRole('button', { name: 'Place 1 plant' }))

  expect(await screen.findByText('Plants added to Living room.')).toBeInTheDocument()
  expect(planted).toHaveBeenCalledWith('3', { items: [{ catalogue_key: 'tulsi', stage: 'growing', size: 'M', count: 1 }] })
})

test('a long pasted place or plant search stops at 100 characters', async () => {
  serveGarden().areas.push({ id: 3, name: 'Living room', width_ft: 8, depth_ft: 6, sun: 'W', rain_reaches: false, kind: 'indoor', room: 'living', pots: [] })
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit garden' }))
  await user.click(screen.getByLabelText('Nearest town or city'))
  await user.paste('x'.repeat(150))
  expect(screen.getByLabelText('Nearest town or city')).toHaveValue('x'.repeat(100))

  await user.click(await screen.findByRole('button', { name: 'Add plants to Living room' }))
  await user.click(screen.getByRole('searchbox', { name: 'Search plants' }))
  await user.paste('x'.repeat(150))
  expect(screen.getByRole('searchbox', { name: 'Search plants' })).toHaveValue('x'.repeat(100))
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

  await user.click(await screen.findByRole('button', { name: 'Edit Front yard' }))
  await user.click(screen.getByRole('button', { name: 'Remove area' }))
  expect(screen.getByText("Remove Front yard? Its pots' care history stays.")).toBeInTheDocument()
  expect(deleted).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Remove' }))

  await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit Front yard' })).not.toBeInTheDocument())
  expect(screen.getByRole('button', { name: 'Edit Balcony' })).toBeInTheDocument()
  expect(deleted).toHaveBeenCalledWith('1')
})

test('Setup says that plants are arranged on the farm, and links back to it', async () => {
  serveGarden()
  renderSetup()

  expect(await screen.findByRole('link', { name: 'Arrange plants on the farm' })).toHaveAttribute('href', '/')
  expect(screen.getByRole('link', { name: 'Garden' })).toHaveAttribute('href', '/')
})

test('the areas banner shows the moon at night where the garden is', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-21T06:00:00Z'))
  serveGarden()
  renderSetup()

  const areas = await screen.findByRole('region', { name: 'Areas' })
  expect(areas.querySelector('circle[fill="#f3eee0"]')).toBeInTheDocument()
  vi.useRealTimers()
})

test('the areas banner shows the sun by day', async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-06-21T18:00:00Z'))
  serveGarden()
  renderSetup()

  const areas = await screen.findByRole('region', { name: 'Areas' })
  expect(areas.querySelector('circle[fill="#f7c84a"]')).toBeInTheDocument()
  vi.useRealTimers()
})

test('the character keeps its own stage in view while the look is changed, with the menu beside it', async () => {
  serveGarden()
  const user = renderSetup()

  const stage = await screen.findByRole('region', { name: 'Your garden' })
  const character = within(stage).getByRole('img', { name: 'Your character' })
  expect(character.parentElement).not.toContainElement(within(stage).getByRole('heading', { name: demoGarden.name }))
  expect(stage).toHaveClass('lg:sticky')
  expect(stage).not.toHaveClass('sticky')

  await user.click(within(stage).getByRole('button', { name: 'Edit garden' }))
  const form = screen.getByRole('form', { name: 'Garden details' })
  expect(stage).not.toContainElement(form)
  expect(stage).toHaveClass('sticky')
  expect(form.compareDocumentPosition(screen.getByRole('region', { name: 'Areas' }))).toBe(
    Node.DOCUMENT_POSITION_FOLLOWING,
  )

  await user.click(within(form).getByRole('button', { name: 'Cancel' }))
  expect(stage).not.toHaveClass('sticky')
})

function stubLocation(answer: (ok: PositionCallback, fail: PositionErrorCallback) => void) {
  const getCurrentPosition = vi.fn(answer)
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  return getCurrentPosition
}

test('Use my location asks only when tapped, finds the town and time zone and saves them with the garden', async () => {
  serveGarden()
  const patched = vi.fn()
  const asked = vi.fn()
  server.use(
    http.patch('/api/garden', async ({ request }) => {
      patched(await request.json())
      return HttpResponse.json(demoGarden)
    }),
    http.get('/api/timezone', ({ request }) => {
      asked(new URL(request.url).search)
      return HttpResponse.json({ timezone: 'America/Denver' })
    }),
    http.get('/api/town', ({ request }) => {
      asked(new URL(request.url).search)
      return HttpResponse.json(fictionalTown)
    }),
  )
  const locate = stubLocation((ok) =>
    ok({ coords: { latitude: 40.0123, longitude: -100.0456 } } as GeolocationPosition),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit garden' }))
  expect(locate).not.toHaveBeenCalled()
  expect(
    screen.getByText('Used only to read the weather for your garden. Your browser will ask first.'),
  ).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Use my location' }))
  expect(await screen.findByText('Fernhollow')).toBeInTheDocument()
  expect(screen.getByText('Lowmarsh, Fictionland')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() =>
    expect(patched).toHaveBeenCalledWith({
      name: 'Demo garden',
      outfit: 'everyday',
      beard: true,
      latitude: 40.01,
      longitude: -100.05,
      timezone: 'America/Denver',
      place_name: 'Fernhollow, Lowmarsh',
    }),
  )
  expect(asked.mock.calls).toEqual([['?lat=40.01&lon=-100.05'], ['?lat=40.01&lon=-100.05']])
})

test('a refused location says so plainly and leaves the search to use', async () => {
  serveGarden()
  stubLocation((_, fail) => fail({ code: 1 } as GeolocationPositionError))
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit garden' }))
  await user.click(screen.getByRole('button', { name: 'Use my location' }))

  expect(await screen.findByRole('alert')).toHaveTextContent(
    "Location is blocked for this siteAllow it in your browser's site settings, or search for your town below.",
  )
  expect(screen.getByLabelText('Nearest town or city')).toBeInTheDocument()
})

test('a saved garden says so in place and with a toast, and shows the place name that was picked', async () => {
  const garden = serveGarden()
  server.use(
    http.patch<never, GardenPatch>('/api/garden', async ({ request }) => {
      Object.assign(garden, await request.json())
      return HttpResponse.json(garden)
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit garden' }))
  await user.type(screen.getByLabelText('Nearest town or city'), 'Demo')
  await user.click(await screen.findByRole('button', { name: 'Demo Springs' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))

  expect(await screen.findByText('Saved')).toBeInTheDocument()
  expect(screen.getByText('Garden saved.')).toBeInTheDocument()
  expect(screen.getByText('Demo Springs')).toBeInTheDocument()
})

test('making an area smaller than its pots warns before saving', async () => {
  serveGarden()
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit Front yard' }))
  for (let k = 0; k < 4; k++) await user.click(screen.getByRole('button', { name: 'Narrower' }))

  expect(screen.getByRole('alert')).toHaveTextContent(/pots? would sit outside this size/)
})

test('a garden with no place name shows Your location with the coordinates', async () => {
  const garden = serveGarden()
  garden.place_name = null
  renderSetup()

  expect(await screen.findByText('Your location')).toBeInTheDocument()
  expect(screen.getByText('40.00° N, 100.00° W')).toBeInTheDocument()
})

test('arriving from the farm prompt opens the location editor with Use my location ready', async () => {
  serveGarden()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[{ pathname: '/setup', state: { locate: true } }]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )

  expect(await screen.findByRole('form', { name: 'Garden details' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeInTheDocument()
})
