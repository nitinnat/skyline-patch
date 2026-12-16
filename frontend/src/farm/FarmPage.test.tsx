import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { type ReactNode, StrictMode } from 'react'
import { MemoryRouter, useLocation } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { FarmOut, Sighting } from '../api/types'
import App from '../App'
import { demoBuy, demoFarm, demoGarden, demoProjects, demoToday, server, unseen } from '../test/handlers'
import { modelFiles } from '../world/modelFiles'
import { type Season, SEASONS, seasonNow } from '../world/season'
import { bridge } from './bridge'
import { startFarm } from './FarmScene3D'
import { CONFIRM_MS } from './ShopPanel'
import type { Interaction } from './grid'

const { stop, theatre } = vi.hoisted(() => ({ stop: vi.fn(), theatre: { dispose() {} } }))
vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => stop) }))
vi.mock('../world/stage', () => ({ createTheatre: () => theatre }))
vi.mock('../world/portraits', () => ({ portraits: () => new Map() }))

const PLACE = { latitude: demoGarden.latitude, longitude: demoGarden.longitude, timezone: demoGarden.timezone }
const SEASON = seasonNow(demoGarden.latitude, demoGarden.timezone)
const PLAYING = { editing: false, placing: null, season: SEASON, view: { current: undefined } }
const SHOP: Interaction = { kind: 'shop' }
const SHED: Interaction = { kind: 'shed' }
const MEADOW: Interaction = { kind: 'land', key: 'east_meadow' }
const SPOT = { x: 12, y: 15 }
const BANNER = 'Place the Lantern'
const [bench, lantern] = demoFarm.decorations

const cleanups: (() => void)[] = []

afterEach(() => {
  window.sessionStorage.clear()
  window.localStorage.clear()
  cleanups.splice(0).forEach((off) => off())
  vi.clearAllMocks()
})

function previewing(season: Season) {
  window.history.replaceState(null, '', `/?season=${season}`)
  cleanups.push(() => window.history.replaceState(null, '', '/'))
}

function heard(
  event:
    | 'set-farm'
    | 'set-place-mode'
    | 'sheet-pot'
    | 'retry-hero'
    | 'zoom-by'
    | 'find-hero'
    | 'overview'
    | 'show-visitor'
    | 'set-sightings'
    | 'hold-home'
    | 'show-upgrade'
    | 'clear-land',
) {
  const listener = vi.fn()
  cleanups.push(bridge.on(event, listener))
  return listener
}

// The game module loads lazily; these tests stand in for it, and the real one (over the mocked farm scene) comes back.
function loadGame(factory: () => { startFarm: unknown } | Promise<{ startFarm: unknown }>) {
  vi.doMock('./world', async () => ({ startWorld: (await factory()).startFarm }))
  cleanups.push(() => vi.doUnmock('./world'))
}

function serveFarm(change: (farm: FarmOut) => void = () => {}) {
  const farm = structuredClone(demoFarm)
  change(farm)
  const reads = vi.fn()
  server.use(
    http.get('/api/farm', () => {
      reads()
      return HttpResponse.json(farm)
    }),
  )
  return { farm, reads }
}

function servePlace(respond = () => HttpResponse.json({ ...lantern, ...SPOT })) {
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/decorations/:id/place', async ({ params, request }) => {
      posted(params.id, await request.json())
      return respond()
    }),
  )
  return posted
}

const conflict = (detail: string) => () => HttpResponse.json({ detail }, { status: 409 })

function held() {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  return { gate, release }
}

function Remembered() {
  return <span data-testid="remembered">{JSON.stringify(useLocation().state)}</span>
}

const app = (entry: string | { pathname: string; state: unknown } = '/') => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={[entry]}>
      <App />
      <Remembered />
    </MemoryRouter>
  </QueryClientProvider>
)

async function renderFarm(wrap = (page: ReactNode) => page) {
  const view = render(wrap(app()))
  await waitFor(() => expect(startFarm).toHaveBeenCalled(), { timeout: 5000 })
  await screen.findByRole('navigation', { name: 'Game' }, { timeout: 5000 })
  return { ...view, user: userEvent.setup() }
}

const stand = (interaction: Interaction | null) => act(() => bridge.emit('interact', interaction))
const aimAt = (tile: { x: number; y: number } | null = SPOT, fits = true) =>
  act(() => bridge.emit('place-aim', tile && { at: tile, fits }))
const placeAt = async (tile = SPOT) => {
  await aimAt(tile)
  await userEvent.click(screen.getByRole('button', { name: 'Place' }))
}
const aiming = (id: number, turns = 0) => [{ id, at: null, turns }]
const holding = (id: number, at = SPOT, turns = 0) => [{ id, at, turns }]
const panel = (name: string) => within(screen.getByRole('dialog', { name }))
const rows = (name: string) =>
  panel(name)
    .getAllByRole('listitem')
    .map((row) => row.textContent)

test('starts one game in the theatre with the farm and stops it on unmount', async () => {
  const { unmount } = await renderFarm()

  expect(startFarm).toHaveBeenCalledExactlyOnceWith(theatre, demoFarm, PLACE, PLAYING)
  expect(stop).not.toHaveBeenCalled()
  expect(screen.queryByRole('region')).not.toBeInTheDocument()

  unmount()

  expect(stop).toHaveBeenCalledOnce()
})

test('a strict-mode double mount leaves exactly one game running', async () => {
  const { unmount } = await renderFarm((page) => <StrictMode>{page}</StrictMode>)

  expect(vi.mocked(startFarm).mock.calls.length - stop.mock.calls.length).toBe(1)

  unmount()

  expect(stop.mock.calls.length).toBe(vi.mocked(startFarm).mock.calls.length)
})

test('says Loading the farm... until the game has loaded', async () => {
  const { gate, release } = held()
  loadGame(async () => {
    await gate
    return { startFarm }
  })
  render(app())

  expect(await screen.findByText('Loading the farm...')).toBeInTheDocument()
  expect(startFarm).not.toHaveBeenCalled()

  release()

  await waitFor(() => expect(startFarm).toHaveBeenCalledOnce())
  expect(screen.queryByText('Loading the farm...')).not.toBeInTheDocument()
})

test('the game does not start until the shed, the shop and the cottage have answered for their models', async () => {
  const { gate, release } = held()
  vi.mocked(modelFiles.fetch).mockImplementation(async (path) => {
    if (path.startsWith('models/buildings/')) await gate
    return new Response(null, { status: 404 })
  })
  render(app())

  await waitFor(() =>
    expect(vi.mocked(modelFiles.fetch).mock.calls.map(([path]) => path)).toEqual(
      expect.arrayContaining(['models/buildings/shed.glb', 'models/buildings/shop.glb', 'models/buildings/cottage.glb']),
    ),
  )
  expect(screen.getByText('Loading the farm...')).toBeInTheDocument()
  expect(startFarm).not.toHaveBeenCalled()

  release()

  await waitFor(() => expect(startFarm).toHaveBeenCalledOnce())
})

test("the game does not start until the Shop's authored pieces have answered for their models", async () => {
  const { gate, release } = held()
  vi.mocked(modelFiles.fetch).mockImplementation(async (path) => {
    if (path.startsWith('models/decor/')) await gate
    return new Response(null, { status: 404 })
  })
  render(app())

  await waitFor(() => expect(vi.mocked(modelFiles.fetch).mock.calls.map(([path]) => path)).toContain('models/decor/fence.glb'))
  expect(screen.getByText('Loading the farm...')).toBeInTheDocument()
  expect(startFarm).not.toHaveBeenCalled()

  release()

  await waitFor(() => expect(startFarm).toHaveBeenCalledOnce())
})

test("the game does not start until the cottage's authored furniture has answered for its models", async () => {
  const { gate, release } = held()
  vi.mocked(modelFiles.fetch).mockImplementation(async (path) => {
    if (path.startsWith('models/furniture/')) await gate
    return new Response(null, { status: 404 })
  })
  render(app())

  await waitFor(() => expect(vi.mocked(modelFiles.fetch).mock.calls.map(([path]) => path)).toContain('models/furniture/armchair.glb'))
  expect(screen.getByText('Loading the farm...')).toBeInTheDocument()
  expect(startFarm).not.toHaveBeenCalled()

  release()

  await waitFor(() => expect(startFarm).toHaveBeenCalledOnce())
})

test('the game does not start until the balcony kit has answered for its model', async () => {
  const { gate, release } = held()
  vi.mocked(modelFiles.fetch).mockImplementation(async (path) => {
    if (path.startsWith('models/yards/')) await gate
    return new Response(null, { status: 404 })
  })
  render(app())

  await waitFor(() => expect(vi.mocked(modelFiles.fetch).mock.calls.map(([path]) => path)).toContain('models/yards/balcony.glb'))
  expect(screen.getByText('Loading the farm...')).toBeInTheDocument()
  expect(startFarm).not.toHaveBeenCalled()

  release()

  await waitFor(() => expect(startFarm).toHaveBeenCalledOnce())
})

test('the game does not start until the pots have answered for their model', async () => {
  const { gate, release } = held()
  vi.mocked(modelFiles.fetch).mockImplementation(async (path) => {
    if (path.startsWith('models/pots/')) await gate
    return new Response(null, { status: 404 })
  })
  render(app())

  await waitFor(() => expect(vi.mocked(modelFiles.fetch).mock.calls.map(([path]) => path)).toContain('models/pots/pots.glb'))
  expect(screen.getByText('Loading the farm...')).toBeInTheDocument()
  expect(startFarm).not.toHaveBeenCalled()

  release()

  await waitFor(() => expect(startFarm).toHaveBeenCalledOnce())
})

test('a game that fails to load says so, and Try again loads it', async () => {
  loadGame(() => {
    throw new Error('offline')
  })
  render(app())

  expect(await screen.findByRole('alert')).toHaveTextContent('The farm could not load.')
  expect(screen.queryByText('Loading the farm...')).not.toBeInTheDocument()
  expect(startFarm).not.toHaveBeenCalled()

  vi.doUnmock('./world')
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  await waitFor(() => expect(startFarm).toHaveBeenCalledExactlyOnceWith(theatre, demoFarm, PLACE, PLAYING))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
})

test('a scene whose WebGL context is lost waits quietly for it, then shows the farm again when it comes back', async () => {
  await renderFarm()

  act(() => bridge.emit('scene-context', 'lost'))
  expect(screen.getByRole('status')).toHaveTextContent('One moment...')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()

  act(() => bridge.emit('scene-context', 'back'))

  expect(screen.queryByText('One moment...')).not.toBeInTheDocument()
  expect(startFarm).toHaveBeenCalledOnce()
})

test('a context that does not come back says the farm could not load, and Try again starts a new scene', async () => {
  await renderFarm()

  act(() => bridge.emit('scene-context', 'lost'))
  act(() => bridge.emit('scene-context', 'gone'))
  expect(await screen.findByRole('alert')).toHaveTextContent('The farm could not load.')
  expect(screen.queryByText('One moment...')).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  await waitFor(() => expect(startFarm).toHaveBeenCalledTimes(2))
  expect(stop).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('a lost context that comes back late clears the message by itself', async () => {
  await renderFarm()
  act(() => bridge.emit('scene-context', 'gone'))
  await screen.findByRole('alert')

  act(() => bridge.emit('scene-context', 'back'))

  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(startFarm).toHaveBeenCalledOnce()
})

test('a device without WebGL gets a plain message and no Try again', async () => {
  loadGame(() => ({
    startFarm: () => {
      throw Object.assign(new Error('This device cannot show the 3D view.'), { name: 'NoWebGL' })
    },
  }))
  render(app())

  expect(await screen.findByRole('alert')).toHaveTextContent('This device cannot show the 3D farm.')
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
})

test('shows the error with Try again when the farm does not load', async () => {
  server.use(http.get('/api/farm', () => HttpResponse.json({ detail: 'The farm is asleep.' }, { status: 500 })))
  render(app())

  expect(await screen.findByRole('alert')).toHaveTextContent('The farm is asleep.')
  expect(startFarm).not.toHaveBeenCalled()

  server.resetHandlers()
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  await waitFor(() => expect(startFarm).toHaveBeenCalledOnce())
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('a shop interaction opens the shop', async () => {
  await renderFarm()

  await stand(SHOP)

  expect(screen.getByRole('heading', { name: 'Shop' })).toBeInTheDocument()
  expect(rows('Shop')).toEqual([
    'Frosted evergreen320Need 200 more',
    'Brazier420Need 300 more',
    'Woodpile260Need 140 more',
    'Fence30Buy',
    'Stepping stone30Buy',
    'Flower bed40Buy',
    'Signpost40Buy',
    'Barrel50Buy',
    'Mailbox140Need 20 more',
    'Garden chair160Need 40 more',
    '1 ownedLantern60Unlocks at Level 3',
    '1 ownedBench80Unlocks at Level 3',
    'Garden table220Unlocks at Level 3',
    'Picnic blanket180Unlocks at Level 3',
    'Log pile120Unlocks at Level 3',
    'Well120Unlocks at Level 4',
    'Raised bed260Unlocks at Level 4',
    'Watering-can stand200Unlocks at Level 4',
    'Nest box160Unlocks at Level 4',
    'Adirondack chair320Unlocks at Level 5',
    'Bee hotel180Unlocks at Level 5',
    'Wind chime300Unlocks at Level 6',
    'Large planter240Unlocks at Level 6',
    'Winter feeder220Unlocks at Level 6',
    'Bird feeder210Unlocks at Level 7',
    'Garden wheelbarrow300Unlocks at Level 8',
    'Bird bath450Unlocks at Level 9',
    'Bistro set420Unlocks at Level 9',
    'Trough planter340Unlocks at Level 11',
    'Trellis arch400Unlocks at Level 12',
    'Lantern trio360Unlocks at Level 13',
    'Parasol380Unlocks at Level 14',
    'Sundial600Unlocks at Level 16',
    'Fire pit600Unlocks at Level 17',
    'Potting bench520Unlocks at Level 19',
    'Lamp post500Unlocks at Level 20',
    'Bird table380Unlocks at Level 21',
    'String-light poles600Unlocks at Level 23',
    'Pond700Unlocks at Level 24',
    'Sundial planter520Unlocks at Level 26',
    'Porch swing850Unlocks at Level 29',
    'Heron statue650Unlocks at Level 32',
    'Hammock stand900Unlocks at Level 35',
    'Armillary sphere900Unlocks at Level 38',
    'Pergola1200Unlocks at Level 40',
    'Fountain1400Unlocks at Level 45',
    'Gazebo1900Unlocks at Level 50',
  ])
  expect(panel('Shop').queryByRole('button', { name: 'Buy Lantern' })).not.toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Shed' })).not.toBeInTheDocument()
})

test.each(SEASONS)("in %s the shop's shelf carries that season's three pieces and no others", async (season) => {
  previewing(season)
  await renderFarm()

  await stand(SHOP)

  const shelf = within(panel('Shop').getByRole('region', { name: 'This season' }))
  const names = (items: FarmOut['catalogue']) => items.map(({ name }) => name)
  const theirs = demoFarm.catalogue.filter((item) => item.season === season)
  expect(shelf.getAllByRole('listitem').map((row) => row.textContent)).toEqual(
    names(theirs).map((name) => expect.stringContaining(name)),
  )
  expect(shelf.getByText(`They come back to the shelf every ${season}.`, { exact: false })).toBeInTheDocument()
  expect(panel('Shop').getByRole('region', { name: 'This season' }).textContent).not.toMatch(
    /left|hurry|last chance|only|ends|gone|miss|limited|soon/i,
  )
  for (const name of names(demoFarm.catalogue.filter((item) => item.season && item.season !== season)))
    expect(panel('Shop').queryByText(name)).not.toBeInTheDocument()
  expect(within(panel('Shop').getByRole('region', { name: 'All year' })).getAllByRole('listitem')).toHaveLength(44)
})

test('the shed has a Collection view of the seasonal pieces', async () => {
  serveFarm((farm) => {
    farm.decorations.push({ id: 7, item_key: 'pumpkin_stack', x: null, y: null, turns: 0, lit: true })
  })
  const { user } = await renderFarm()
  await stand(SHED)

  await user.click(panel('Shed').getByRole('radio', { name: 'Collection' }))

  expect(panel('Shed').getByRole('listitem', { name: 'Autumn, 1 of 3' })).toHaveTextContent('Pumpkin stack')
  expect(panel('Shed').getByRole('listitem', { name: 'Spring, 0 of 3' })).toBeInTheDocument()
})

test('stepping off a door closes the panel', async () => {
  await renderFarm()

  await stand(SHOP)
  await stand(null)

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  await stand(SHED)

  expect(screen.getByRole('dialog', { name: 'Shed' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Shop' })).not.toBeInTheDocument()
})

test('Close hides a panel until the hero leaves and comes back', async () => {
  const { user } = await renderFarm()
  await stand(SHOP)

  await user.click(panel('Shop').getByRole('button', { name: 'Close' }))

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

  await stand(null)
  await stand(SHOP)

  expect(screen.getByRole('dialog', { name: 'Shop' })).toBeInTheDocument()
})

test('Buy is disabled when coins are short', async () => {
  serveFarm((farm) => {
    farm.coins = 50
    farm.level = 4
  })
  await renderFarm()

  await stand(SHOP)

  await waitFor(() => expect(panel('Shop').getByRole('button', { name: 'Buy Lantern' })).toBeDisabled())
  expect(
    panel('Shop')
      .getAllByRole('button', { name: /^Buy / })
      .map((button) => [button.getAttribute('aria-label'), button.hasAttribute('disabled')]),
  ).toEqual([
    ['Buy Frosted evergreen', true],
    ['Buy Brazier', true],
    ['Buy Woodpile', true],
    ['Buy Fence', false],
    ['Buy Stepping stone', false],
    ['Buy Flower bed', false],
    ['Buy Signpost', false],
    ['Buy Barrel', false],
    ['Buy Lantern', true],
    ['Buy Bench', true],
    ['Buy Well', true],
    ['Buy Mailbox', true],
    ['Buy Garden chair', true],
    ['Buy Garden table', true],
    ['Buy Picnic blanket', true],
    ['Buy Raised bed', true],
    ['Buy Watering-can stand', true],
    ['Buy Log pile', true],
    ['Buy Nest box', true],
  ])
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByText(/not enough|more coins|afford/i)).not.toBeInTheDocument()
})

test('locked items do not ask for quests when everything unlocked is affordable', async () => {
  serveFarm((farm) => {
    farm.coins = 500
  })
  await renderFarm()

  await stand(SHOP)

  expect(await panel('Shop').findAllByText('Unlocks at')).toHaveLength(37)
  expect(panel('Shop').queryByText("Coins come from today's quests.")).not.toBeInTheDocument()
})

test('buying posts the item, reads the farm again and hands the item to the farm to place', async () => {
  const { farm, reads } = serveFarm((farm) => {
    farm.level = 4
  })
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/buy', async ({ request }) => {
      posted(await request.json())
      farm.coins = demoBuy.coins
      farm.decorations.push(demoBuy.decoration)
      return HttpResponse.json(demoBuy)
    }),
  )
  const { user } = await renderFarm()
  const sent = heard('set-farm')
  await stand(SHOP)

  await user.click(panel('Shop').getByRole('button', { name: 'Buy Fence' }))
  expect(posted).not.toHaveBeenCalled()
  await user.click(panel('Shop').getByRole('button', { name: 'Confirm buying Fence' }))

  expect(await screen.findByRole('region', { name: 'Place a decoration' })).toHaveTextContent('Place the Fence')
  expect(posted).toHaveBeenCalledExactlyOnceWith({ item_key: 'fence', request_id: expect.any(String) })
  expect(reads).toHaveBeenCalledTimes(2)
  expect(sent).toHaveBeenLastCalledWith(farm)
  expect(screen.queryByRole('dialog', { name: 'Shop' })).not.toBeInTheDocument()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  expect(startFarm).toHaveBeenCalledOnce()
})

test('standing at a stake opens its land, which reads its level while it is locked', async () => {
  await renderFarm()

  await stand(MEADOW)

  expect(panel('East Meadow').getByText('Open grass past the trees, east of the shop.')).toBeInTheDocument()
  expect(panel('East Meadow').getByText('800')).toBeInTheDocument()
  expect(panel('East Meadow').getByRole('button', { name: 'Unlocks at level 5' })).toHaveTextContent('Level 5')
  expect(panel('East Meadow').getByRole('button', { name: 'Unlocks at level 5' })).toBeDisabled()
  expect(screen.queryByText(/limited|left|hurry|only/i)).not.toBeInTheDocument()

  await stand(null)

  expect(screen.queryByRole('dialog', { name: 'East Meadow' })).not.toBeInTheDocument()
})

test('each plot for sale carries a tag, with no price while it is above his level', async () => {
  await renderFarm()

  expect(screen.getByText('East Meadow · Level 5')).toBeInTheDocument()
  expect(screen.getByText('South Orchard Corner · Level 10')).toBeInTheDocument()
  expect(screen.queryByText('800')).not.toBeInTheDocument()
  expect(screen.queryByText('2000')).not.toBeInTheDocument()
})

test('land he cannot afford yet says how many more coins it needs', async () => {
  serveFarm((farm) => {
    farm.level = 5
    farm.coins = 100
  })
  await renderFarm()

  await stand(MEADOW)

  expect(await panel('East Meadow').findByRole('button', { name: 'Need 700 more' })).toBeDisabled()
  expect(panel('East Meadow').getByRole('button', { name: 'See Today' })).toBeEnabled()
})

test('buying land asks twice, clears it in the world, reads the farm and then shows the new land card', async () => {
  const { reads } = serveFarm((farm) => {
    farm.level = 16
    farm.coins = 5000
  })
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/land/:key', ({ params }) => {
      posted(params.key)
      return HttpResponse.json({ coins: 4100, key: params.key })
    }),
  )
  const { user } = await renderFarm()
  const cleared = heard('clear-land')
  await stand(MEADOW)

  await user.click(await panel('East Meadow').findByRole('button', { name: 'Buy East Meadow' }))
  expect(posted).not.toHaveBeenCalled()
  await user.click(panel('East Meadow').getByRole('button', { name: 'Confirm buying East Meadow' }))

  await waitFor(() => expect(reads).toHaveBeenCalledTimes(2))
  expect(posted).toHaveBeenCalledExactlyOnceWith('east_meadow')
  expect(cleared).toHaveBeenCalledExactlyOnceWith('east_meadow')
  expect(screen.queryByRole('dialog', { name: 'East Meadow' })).not.toBeInTheDocument()

  await act(() => bridge.emit('land-cleared', 'east_meadow'))

  expect(panel('East Meadow').getByText('New land')).toBeInTheDocument()
})

test('a refused purchase of land shows the reason', async () => {
  serveFarm((farm) => {
    farm.level = 16
    farm.coins = 5000
  })
  server.use(http.post('/api/farm/land/:key', () => HttpResponse.json({ detail: 'Not enough coins.' }, { status: 402 })))
  const { user } = await renderFarm()
  await stand(MEADOW)

  await user.click(await panel('East Meadow').findByRole('button', { name: 'Buy East Meadow' }))
  await user.click(panel('East Meadow').getByRole('button', { name: 'Confirm buying East Meadow' }))

  expect(await panel('East Meadow').findByRole('alert')).toHaveTextContent('Not enough coins.')
})

test('the shop shows how many of each item you own', async () => {
  serveFarm((farm) => {
    farm.level = 4
    farm.decorations.push({ ...bench, id: 99 })
  })
  await renderFarm()

  await stand(SHOP)

  await waitFor(() => expect(rows('Shop')).toContain('2 ownedBench80Buy'))
  expect(rows('Shop')).toContain('1 ownedLantern60Buy')
  expect(rows('Shop')).toContain('Fence30Buy')
})

test('a first tap on Buy only asks for a second, which lapses after a moment or moves to another item', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/buy', () => {
      posted()
      return HttpResponse.json(demoBuy)
    }),
  )
  const { user } = await renderFarm()
  await stand(SHOP)

  await user.pointer({ keys: '[TouchA]', target: panel('Shop').getByRole('button', { name: 'Buy Fence' }) })
  expect(panel('Shop').getByRole('button', { name: 'Confirm buying Fence' })).toHaveTextContent('Tap again to buy')
  await user.click(panel('Shop').getByRole('button', { name: 'Buy Barrel' }))
  expect(panel('Shop').getByRole('button', { name: 'Buy Fence' })).toHaveTextContent('Buy')
  act(() => vi.advanceTimersByTime(CONFIRM_MS))

  expect(panel('Shop').getByRole('button', { name: 'Buy Barrel' })).toHaveTextContent('Buy')
  expect(posted).not.toHaveBeenCalled()
  vi.useRealTimers()
})

test('a refused purchase shows the reason next to that item', async () => {
  server.use(http.post('/api/farm/buy', conflict('Not enough coins.')))
  const { user } = await renderFarm()
  await stand(SHOP)

  await user.click(panel('Shop').getByRole('button', { name: 'Buy Barrel' }))
  await user.click(panel('Shop').getByRole('button', { name: 'Confirm buying Barrel' }))

  expect(await panel('Shop').findByRole('alert')).toHaveTextContent('Not enough coins.')
  expect(rows('Shop').filter((row) => row?.includes('Not enough coins.'))).toEqual(['Not enough coins.Barrel50Buy'])
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
})

test('a device that hovers asks for a click to confirm a buy', async () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => Object.assign(original(query), { matches: query === '(hover: hover)' })
  cleanups.push(() => (window.matchMedia = original))
  const { user } = await renderFarm()
  await stand(SHOP)

  await user.click(panel('Shop').getByRole('button', { name: 'Buy Fence' }))

  expect(panel('Shop').getByRole('button', { name: 'Confirm buying Fence' })).toHaveTextContent('Click again to buy')
})

test('every Buy button is disabled while a purchase is pending', async () => {
  const { gate, release } = held()
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/buy', async () => {
      posted()
      await gate
      return HttpResponse.json(demoBuy)
    }),
  )
  const { user } = await renderFarm()
  await stand(SHOP)
  const buttons = panel('Shop').getAllByRole('button', { name: /^Buy / })
  const [fence, stone] = ['Buy Fence', 'Buy Stepping stone'].map((name) => panel('Shop').getByRole('button', { name }))

  await user.click(fence)
  await user.click(fence)

  await waitFor(() => expect(fence).toBeDisabled())
  for (const button of buttons) expect(button).toBeDisabled()
  await user.click(stone)
  expect(panel('Shop').getByRole('button', { name: 'Close' })).toBeEnabled()

  release()

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Shop' })).not.toBeInTheDocument())
  expect(posted).toHaveBeenCalledOnce()
})

test('the shed lists what is owned, with Place for stored and Move and Put away for placed', async () => {
  await renderFarm()

  await stand(SHED)

  expect(screen.getByRole('heading', { name: 'Shed' })).toBeInTheDocument()
  expect(rows('Shed')).toEqual([
    'LanternIn the shedPlace',
    'SofaIn the shed, for the cottagePlace',
    expect.stringMatching(/^BenchBy the .+MovePut away$/),
  ])
})

test('an empty shed points to the shop', async () => {
  serveFarm((farm) => {
    farm.decorations = []
    farm.furniture = farm.furniture.filter(({ interior }) => interior !== null)
  })
  await renderFarm()

  await stand(SHED)

  expect(await screen.findByText('Your shed is empty. The shop sells decorations.')).toBeInTheDocument()
  expect(panel('Shed').queryByRole('listitem')).not.toBeInTheDocument()
})

test('the preview follows taps and drags, and only Place saves where it stands', async () => {
  const { reads } = serveFarm()
  const posted = servePlace()
  const { user } = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHED)

  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  expect(screen.getByText(BANNER)).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Shed' })).not.toBeInTheDocument()
  expect(mode.mock.calls).toEqual([aiming(lantern.id)])
  expect(posted).not.toHaveBeenCalled()

  await aimAt({ x: 3, y: 3 })
  await aimAt()
  expect(posted).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Place' }))

  await waitFor(() => expect(screen.queryByText(BANNER)).not.toBeInTheDocument())
  expect(posted).toHaveBeenCalledExactlyOnceWith(String(lantern.id), { ...SPOT, turns: 0 })
  await waitFor(() => expect(mode.mock.calls).toEqual([aiming(lantern.id), holding(lantern.id), [null]]))
  expect(reads).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('dialog', { name: 'Shed' })).toBeInTheDocument()
})

test('a rejected placement shows That spot is taken.', async () => {
  const posted = servePlace(conflict('That spot is taken.'))
  const { user } = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHED)
  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  await placeAt()

  expect(await screen.findByRole('alert')).toHaveTextContent('That spot is taken.')
  expect(screen.getByText(BANNER)).toBeInTheDocument()
  expect(mode.mock.calls).toEqual([aiming(lantern.id), holding(lantern.id), aiming(lantern.id)])

  await placeAt({ x: 13, y: 15 })

  await waitFor(() => expect(posted).toHaveBeenCalledTimes(2))
  expect(posted).toHaveBeenLastCalledWith(String(lantern.id), { x: 13, y: 15, turns: 0 })
  expect(screen.getByText(BANNER)).toBeInTheDocument()
})

test('the preview cannot move or save again while a placement is pending, and Keep in shed waits', async () => {
  const { gate, release } = held()
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/decorations/:id/place', async () => {
      posted()
      await gate
      return HttpResponse.json({ ...lantern, ...SPOT })
    }),
  )
  const { user } = await renderFarm()
  await stand(SHED)
  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  await placeAt()

  await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled())
  await aimAt({ x: 13, y: 15 })
  expect(screen.getByRole('button', { name: 'Place' })).toBeDisabled()

  release()

  await waitFor(() => expect(screen.queryByText(BANNER)).not.toBeInTheDocument())
  expect(posted).toHaveBeenCalledOnce()
})

test('Move places a decoration that is already out, and tells the farm which one is moving', async () => {
  const posted = servePlace()
  const { user } = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHED)

  await user.click(panel('Shed').getByRole('button', { name: 'Move Bench' }))

  expect(screen.getByText('Move the Bench')).toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Move a decoration' })).toHaveTextContent('Cancel')
  expect(mode.mock.calls).toEqual([aiming(bench.id)])

  await placeAt()

  await waitFor(() => expect(posted).toHaveBeenCalledExactlyOnceWith(String(bench.id), { ...SPOT, turns: 0 }))
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'Shed' })).toBeInTheDocument())
})

test('a placement turns a quarter at a time from Turn or the R key, and saves the turn with the spot', async () => {
  const posted = servePlace()
  const { user } = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHED)
  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  await user.click(screen.getByRole('button', { name: 'Turn' }))
  await user.keyboard('r')

  expect(mode.mock.calls).toEqual([aiming(lantern.id), aiming(lantern.id, 1), aiming(lantern.id, 2)])
  await placeAt()

  await waitFor(() => expect(posted).toHaveBeenCalledExactlyOnceWith(String(lantern.id), { ...SPOT, turns: 2 }))
})

test('Cancel on a piece from the shed sends nothing and brings the shed back', async () => {
  const posted = servePlace()
  const { reads } = serveFarm()
  const { user } = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHED)
  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(screen.queryByText(BANNER)).not.toBeInTheDocument()
  expect(mode.mock.calls).toEqual([aiming(lantern.id), [null]])
  expect(screen.getByRole('dialog', { name: 'Shed' })).toBeInTheDocument()
  expect(screen.queryByRole('status')).not.toBeInTheDocument()

  await aimAt()

  expect(posted).not.toHaveBeenCalled()
  expect(reads).toHaveBeenCalledOnce()
})

test('an aim outside place mode sends nothing', async () => {
  const posted = servePlace()
  await renderFarm()
  await stand(SHED)

  await aimAt()

  expect(posted).not.toHaveBeenCalled()
})

test('Put away stores the decoration and reads the farm again', async () => {
  const { farm, reads } = serveFarm()
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/decorations/:id/store', ({ params }) => {
      posted(params.id)
      farm.decorations[0] = { ...bench, x: null, y: null }
      return HttpResponse.json(farm.decorations[0])
    }),
  )
  const { user } = await renderFarm()
  await stand(SHED)

  await user.click(panel('Shed').getByRole('button', { name: 'Put away Bench' }))

  await waitFor(() => expect(rows('Shed')).toEqual(['BenchIn the shedPlace', 'LanternIn the shedPlace', 'SofaIn the shed, for the cottagePlace']))
  expect(posted).toHaveBeenCalledExactlyOnceWith(String(bench.id))
  expect(reads).toHaveBeenCalledTimes(2)
})

test('a failed Put away shows the reason', async () => {
  server.use(http.post('/api/farm/decorations/:id/store', conflict('Decoration not found.')))
  const { user } = await renderFarm()
  await stand(SHED)

  await user.click(panel('Shed').getByRole('button', { name: 'Put away Bench' }))

  expect(await panel('Shed').findByRole('alert')).toHaveTextContent('Decoration not found.')
})

test('a plant interaction or a pot tap opens the pot sheet', async () => {
  await renderFarm()

  await stand({ kind: 'plant', potId: 4 })

  expect(await screen.findByRole('dialog', { name: 'Rosemary' })).toBeInTheDocument()
})

test('the Shop button in the dock opens the shop sheet without walking there', async () => {
  const { user } = await renderFarm()

  await user.click(screen.getByRole('button', { name: 'Shop' }))

  expect(screen.getByRole('dialog', { name: 'Shop' })).toBeInTheDocument()
  await user.click(panel('Shop').getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Shop' })).not.toBeInTheDocument())
})

const LOCATION_PROMPT = "Set your garden's location so the weather and seasons match your balconies"

function serveGarden() {
  const garden = structuredClone(demoGarden)
  server.use(
    http.get('/api/garden', () => HttpResponse.json(garden)),
    http.patch('/api/garden', async ({ request }) => {
      Object.assign(garden, await request.json())
      return HttpResponse.json(garden)
    }),
    http.get('/api/geocode', () =>
      HttpResponse.json([
        { name: 'Test Town', region: null, country: null, latitude: 12.5, longitude: 45.5, timezone: 'America/Chicago' },
      ]),
    ),
  )
  return garden
}

test('the location card hides under an open sheet and comes back when it closes', async () => {
  const { user } = await renderFarm()
  expect(screen.getByText(LOCATION_PROMPT)).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Shop' }))
  expect(screen.queryByText(LOCATION_PROMPT)).not.toBeInTheDocument()

  await user.click(panel('Shop').getByRole('button', { name: 'Close' }))
  expect(await screen.findByText(LOCATION_PROMPT)).toBeInTheDocument()
})

test('Set location opens a sheet with only the location controls, and saving it closes the sheet and the card', async () => {
  const garden = serveGarden()
  const { user } = await renderFarm()

  await user.click(screen.getByRole('button', { name: 'Set location' }))

  const sheet = within(screen.getByRole('dialog', { name: 'Set your location' }))
  expect(sheet.getByRole('button', { name: 'Use my location' })).toBeInTheDocument()
  expect(sheet.queryByLabelText('Garden name')).not.toBeInTheDocument()
  expect(screen.queryByText(LOCATION_PROMPT)).not.toBeInTheDocument()

  await user.type(sheet.getByLabelText('Nearest town or city'), 'Test')
  await user.click(await sheet.findByRole('button', { name: 'Test Town' }))
  await user.click(sheet.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Set your location' })).not.toBeInTheDocument())
  expect(garden).toMatchObject({ latitude: 12.5, longitude: 45.5, place_name: 'Test Town' })
  expect(screen.queryByText(LOCATION_PROMPT)).not.toBeInTheDocument()
})

test('saving a new location starts the scene again from the view the player left, not the home view', async () => {
  serveGarden()
  const left = { focus: { x: 9, z: 12 }, distance: 14, inset: { left: 0, right: 0, top: 160, bottom: 120 } }
  vi.mocked(startFarm).mockImplementationOnce((_parent, _farm, _where, { view }) => () => {
    if (view) view.current = left
  })
  const { user } = await renderFarm()

  await user.click(screen.getByRole('button', { name: 'Set location' }))
  const sheet = within(screen.getByRole('dialog', { name: 'Set your location' }))
  await user.type(sheet.getByLabelText('Nearest town or city'), 'Test')
  await user.click(await sheet.findByRole('button', { name: 'Test Town' }))
  await user.click(sheet.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(startFarm).toHaveBeenCalledTimes(2))
  expect(vi.mocked(startFarm).mock.calls[1][3].view?.current).toEqual(left)
})

test('the location card stops asking once dismissed; after that the weather sheet holds the location', async () => {
  serveGarden()
  const first = await renderFarm()
  await first.user.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByText(LOCATION_PROMPT)).not.toBeInTheDocument()
  first.unmount()

  const { user } = await renderFarm()
  expect(screen.queryByText(LOCATION_PROMPT)).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Weather details' }))
  await user.click(screen.getByRole('button', { name: /Set location/ }))

  expect(await screen.findByRole('dialog', { name: 'Set your location' })).toBeInTheDocument()
})

test('the weather chip and sheet say which town the weather is read for', async () => {
  const garden = serveGarden()
  Object.assign(garden, { latitude: 12.5, longitude: 45.5, place_name: 'Fernhollow, Lowmarsh' })
  const { user } = await renderFarm()

  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Weather details' }).parentElement).toHaveTextContent(
      '72°F, partly cloudy · Fernhollow',
    ),
  )
  await user.click(screen.getByRole('button', { name: 'Weather details' }))

  expect(
    panel('72°F').getByText((_, node) => node?.tagName === 'SPAN' && node.textContent === 'Weather for Fernhollow, Lowmarsh'),
  ).toBeInTheDocument()
})

test('a placement hides the location card and the dock, so the place banner stands alone until it ends', async () => {
  serveFarm()
  const { user } = await renderFarm()
  expect(screen.getByText(LOCATION_PROMPT)).toBeInTheDocument()

  await stand(SHED)
  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  expect(await screen.findByText(BANNER)).toBeInTheDocument()
  expect(screen.queryByText(LOCATION_PROMPT)).not.toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Game' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(await screen.findByRole('navigation', { name: 'Game', hidden: true })).toBeInTheDocument()
})

test('the album holds the level, field guide, postcards and collection behind one button', async () => {
  const { user } = await renderFarm()

  await user.click(screen.getByRole('button', { name: 'Album: level 2, 106 experience to level 3' }))

  const album = panel('Album')
  expect(album.getByRole('tab', { name: 'Level' })).toHaveAttribute('aria-selected', 'true')
  expect(album.getByRole('region', { name: 'New in the shop at level 3' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Field guide' })).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Overview' })).not.toBeInTheDocument()
})

test('a project ready to claim marks the album button, which then opens on Projects', async () => {
  server.use(http.get('/api/projects', () => HttpResponse.json(demoProjects)))
  const { user } = await renderFarm()

  await user.click(await screen.findByRole('button', { name: /^Album: .*, a project is ready to claim$/ }))

  expect(panel('Album').getByRole('tab', { name: 'Projects' })).toHaveAttribute('aria-selected', 'true')
  expect(await panel('Album').findByRole('button', { name: 'Claim 200 coins' })).toBeInTheDocument()
})

test('a Buy the coins do not cover says how many more are needed, points to Today, and Escape closes the shop', async () => {
  serveFarm((farm) => {
    farm.coins = 50
    farm.level = 3
  })
  const { user } = await renderFarm()
  await stand(SHOP)

  await waitFor(() =>
    expect(panel('Shop').getByRole('button', { name: 'Buy Lantern' })).toHaveTextContent('Need 10 more'),
  )
  expect(panel('Shop').getByText("Coins come from today's quests.")).toBeInTheDocument()
  await user.keyboard('{Escape}')

  expect(screen.queryByRole('dialog', { name: 'Shop' })).not.toBeInTheDocument()
})

test('a press on a dock button takes no focus, so the focus ring only shows for keyboard focus', async () => {
  const { user } = await renderFarm()
  const arrange = screen.getByRole('button', { name: 'Arrange' })

  await user.click(arrange)
  expect(arrange).not.toHaveFocus()
})

test('the Arrange link from Setup starts the scene in Arrange and is forgotten, so a reload plays', async () => {
  render(app({ pathname: '/', state: { arrange: true } }))

  await waitFor(() => expect(startFarm).toHaveBeenCalledOnce())
  expect(vi.mocked(startFarm).mock.calls[0][3]).toEqual({ ...PLAYING, editing: true })
  expect(await screen.findByText('Arranging the garden')).toBeInTheDocument()
  await waitFor(() => expect(screen.getByTestId('remembered')).toHaveTextContent('null'))
})

test('a scene started again by Try again picks up the placement in progress', async () => {
  loadGame(() => {
    throw new Error('offline')
  })
  render(app())
  expect(await screen.findByRole('alert')).toHaveTextContent('The farm could not load.')
  await stand(SHED)
  await userEvent.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  vi.doUnmock('./world')
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  await waitFor(() =>
    expect(startFarm).toHaveBeenCalledExactlyOnceWith(theatre, demoFarm, PLACE, {
      ...PLAYING,
      placing: { id: lantern.id, at: null, turns: 0 },
    }),
  )
})

test('a Move picked in Arrange keeps the dock hidden until Arrange is done', async () => {
  const { user } = await renderFarm()
  await user.click(screen.getByRole('button', { name: 'Arrange' }))
  act(() => bridge.emit('open-decoration', demoFarm.decorations[0].id))
  await user.click(await screen.findByRole('button', { name: /^Move the / }))

  expect(screen.getByRole('region', { name: /^Move a decoration/ })).toBeInTheDocument()
  expect(screen.queryByRole('navigation', { name: 'Game' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('navigation', { name: 'Game' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Done' }))
  expect(await screen.findByRole('navigation', { name: 'Game' })).toBeInTheDocument()
})

test('Today does nothing while its quests load, and does not pop open once they arrive', async () => {
  const { gate, release } = held()
  server.use(
    http.get('/api/today', async () => {
      await gate
      return HttpResponse.json(demoToday)
    }),
  )
  const { user } = await renderFarm()

  await user.click(screen.getByRole('button', { name: /^Today/ }))
  release()

  await waitFor(() => expect(screen.getByRole('button', { name: /^Today/ })).toHaveTextContent(/\d/))
  expect(screen.queryByRole('dialog', { name: 'Today' })).not.toBeInTheDocument()
})

test('an open pot sheet tells the scene its pot, and closing it tells the scene none', async () => {
  const { user } = await renderFarm()
  const sheet = heard('sheet-pot')

  await stand({ kind: 'plant', potId: 4 })
  const dialog = await screen.findByRole('dialog', { name: 'Rosemary' })
  expect(sheet).toHaveBeenLastCalledWith(4)

  await user.click(within(dialog).getByRole('button', { name: 'Close' }))

  await waitFor(() => expect(sheet).toHaveBeenLastCalledWith(null))
})

test('a character that does not load says so, and Try again asks the scene to load it again', async () => {
  const { user } = await renderFarm()
  const retry = heard('retry-hero')

  act(() => bridge.emit('hero-failed', null))
  expect(screen.getByRole('alert')).toHaveTextContent('Your character could not load.')
  await user.click(screen.getByRole('button', { name: 'Try again' }))

  expect(retry).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('the zoom buttons drive the scene', async () => {
  const { user } = await renderFarm()
  const zoom = heard('zoom-by')

  await user.click(screen.getByRole('button', { name: 'Zoom in' }))
  await user.click(screen.getByRole('button', { name: 'Zoom out' }))

  const [[closer], [farther]] = zoom.mock.calls
  expect(closer).toBeLessThan(1)
  expect(farther).toBeGreaterThan(1)
})

test('Find me frames the gardener, a second tap shows the whole farm, and a touch on the world frees it again', async () => {
  const { user } = await renderFarm()
  const find = heard('find-hero')
  const overview = heard('overview')

  await user.click(screen.getByRole('button', { name: 'Find me' }))
  expect(find).toHaveBeenCalledOnce()
  await user.click(screen.getByRole('button', { name: 'Whole farm' }))
  expect(overview).toHaveBeenCalledOnce()
  await user.click(screen.getByRole('button', { name: 'Find me' }))
  expect(find).toHaveBeenCalledTimes(2)

  await user.pointer({ keys: '[MouseLeft]', target: document.querySelector('canvas') ?? document.body })
  expect(screen.getByRole('button', { name: 'Find me' })).toBeInTheDocument()
})

test('a long press on Find me shows the whole farm at once', async () => {
  const { user } = await renderFarm()
  const find = heard('find-hero')
  const overview = heard('overview')

  await user.pointer({ keys: '[MouseLeft>]', target: screen.getByRole('button', { name: 'Find me' }) })
  await act(() => new Promise((resolve) => setTimeout(resolve, 500)))
  await user.pointer({ keys: '[/MouseLeft]' })

  expect(overview).toHaveBeenCalledOnce()
  expect(find).not.toHaveBeenCalled()
})

test('a zoom button is disabled while the view is at that limit', async () => {
  await renderFarm()
  const [closer, farther] = [screen.getByRole('button', { name: 'Zoom in' }), screen.getByRole('button', { name: 'Zoom out' })]

  act(() => bridge.emit('zoom-limits', { nearest: true, farthest: false }))
  expect(closer).toBeDisabled()
  expect(farther).toBeEnabled()
  act(() => bridge.emit('zoom-limits', { nearest: false, farthest: true }))
  expect(closer).toBeEnabled()
  expect(farther).toBeDisabled()
})

async function buyFence() {
  const { farm } = serveFarm((farm) => {
    farm.level = 4
  })
  server.use(
    http.post('/api/farm/buy', () => {
      farm.coins = demoBuy.coins
      farm.decorations.push(demoBuy.decoration)
      return HttpResponse.json(demoBuy)
    }),
  )
  const view = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHOP)
  await view.user.click(panel('Shop').getByRole('button', { name: 'Buy Fence' }))
  await view.user.click(panel('Shop').getByRole('button', { name: 'Confirm buying Fence' }))
  await screen.findByRole('region', { name: 'Place a decoration' })
  return { ...view, mode }
}

test('a bought item is placed where it hovers with Place, and the farm plays on', async () => {
  const posted = servePlace(() => HttpResponse.json({ ...demoBuy.decoration, ...SPOT }))
  const { user, mode } = await buyFence()

  expect(mode.mock.calls).toEqual([aiming(demoBuy.decoration.id)])
  expect(screen.getByRole('button', { name: 'Place' })).toBeDisabled()
  expect(screen.getByText('Finding it a spot...')).toBeInTheDocument()

  await aimAt(SPOT, false)
  expect(screen.getByRole('button', { name: 'Place' })).toBeDisabled()
  expect(screen.getByText("It doesn't fit there. Try a highlighted spot.")).toBeInTheDocument()
  await aimAt()
  await user.click(screen.getByRole('button', { name: 'Place' }))

  await waitFor(() => expect(screen.queryByRole('region', { name: 'Place a decoration' })).not.toBeInTheDocument())
  expect(posted).toHaveBeenCalledExactlyOnceWith(String(demoBuy.decoration.id), { ...SPOT, turns: 0 })
  await waitFor(() =>
    expect(mode.mock.calls).toEqual([aiming(demoBuy.decoration.id), holding(demoBuy.decoration.id), [null]]),
  )
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Game' })).toBeInTheDocument()
})

test('a bought item kept for later stays in the shed, which the shop opens', async () => {
  const posted = servePlace()
  const { user, mode } = await buyFence()

  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(screen.getByRole('status')).toHaveTextContent('Kept a Fence in your shed. Find it from the Shop.')
  expect(mode.mock.calls).toEqual([aiming(demoBuy.decoration.id), [null]])
  expect(posted).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'Shop' }))
  await user.click(panel('Shop').getByRole('button', { name: 'Shed, 3 to place' }))

  expect(rows('Shed')).toContain('FenceIn the shedPlace')
})

function sightings() {
  const saved: Sighting[] = []
  const posted = vi.fn()
  server.use(
    http.get('/api/farm/sightings', () => HttpResponse.json(saved)),
    http.post('/api/farm/sightings/:kind', ({ params }) => {
      posted(params.kind)
      const sighting = { ...unseen, kind: String(params.kind), first_seen_at: '2026-01-15T18:00:00Z' }
      if (!saved.some(({ kind }) => kind === sighting.kind)) saved.push(sighting)
      return HttpResponse.json(sighting)
    }),
  )
  return posted
}

test('meeting a visitor saves it once, floats its name over it, and the guide shows it after a reload', async () => {
  const posted = sightings()
  const { unmount } = await renderFarm()
  const shown = heard('show-visitor')
  const known = heard('set-sightings')

  act(() => bridge.emit('visitor-met', { key: 'american_goldfinch', name: 'American goldfinch', slot: 5 }))

  expect(await screen.findByRole('status')).toHaveTextContent('New visitor: American goldfinch')
  expect(shown).toHaveBeenCalledExactlyOnceWith(5)
  await waitFor(() => expect(known).toHaveBeenLastCalledWith(['american_goldfinch']))
  expect(posted).toHaveBeenCalledExactlyOnceWith('american_goldfinch')
  unmount()

  const { user } = await renderFarm()
  await user.click(screen.getByRole('button', { name: /^Album/ }))
  await user.click(panel('Album').getByRole('tab', { name: 'Field guide' }))
  const guide = panel('Album')
  expect(await guide.findByText('American goldfinch')).toBeInTheDocument()
  expect(guide.getByText('1 of 43')).toBeInTheDocument()
  expect(guide.getByText('Met Jan 15')).toBeInTheDocument()
})

test('a kind seen only in his real garden is not told to the farm as met, until the farm meets it', async () => {
  const real = { ...unseen, kind: 'blue_jay', first_seen_at: null, real_count: 2, real_last_seen_on: '2026-01-10' }
  server.use(
    http.get('/api/farm/sightings', () => HttpResponse.json([real] satisfies Sighting[])),
    http.post('/api/farm/sightings/:kind', () => HttpResponse.json({ ...real, first_seen_at: '2026-01-15T18:00:00Z' } satisfies Sighting)),
  )
  const known = heard('set-sightings')
  await renderFarm()
  await waitFor(() => expect(known).toHaveBeenCalledWith([]))

  act(() => bridge.emit('visitor-met', { key: 'blue_jay', name: 'Blue jay', slot: 1 }))

  await waitFor(() => expect(known).toHaveBeenLastCalledWith(['blue_jay']))
})

test('a farm in a season it has not seen plays the season turn and remembers it', async () => {
  const marked = vi.fn()
  server.use(
    http.get('/api/garden', () => HttpResponse.json({ ...demoGarden, season_seen: '2001-spring' })),
    http.post('/api/season/seen', async ({ request }) => {
      marked(await request.json())
      return new HttpResponse(null, { status: 204 })
    }),
  )
  await renderFarm()

  await waitFor(() => expect(marked).toHaveBeenCalledOnce())
  expect(await screen.findByRole('dialog', { name: /has come$/ })).toBeInTheDocument()
})

test('a visitor met in a previewed season is named but not saved', async () => {
  previewing('winter')
  const posted = sightings()
  await renderFarm()

  act(() => bridge.emit('visitor-met', { key: 'american_goldfinch', name: 'American goldfinch', slot: 5 }))

  expect(await screen.findByRole('status')).toHaveTextContent('New visitor: American goldfinch')
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  expect(posted).not.toHaveBeenCalled()
})

test('a visitor not yet in the guide being about shows where to look above the dock, until it is gone', async () => {
  const { user } = await renderFarm()
  await user.click(screen.getByRole('button', { name: 'Dismiss' }))

  act(() => bridge.emit('visitors-about', ['northern_cardinal']))
  expect(await screen.findByText("Something's at a bird bath")).toBeInTheDocument()

  act(() => bridge.emit('visitors-about', []))
  expect(screen.queryByText(/^Something's/)).not.toBeInTheDocument()
})

const openHome = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Shop' }))
  await user.click(panel('Shop').getByRole('radio', { name: 'Home' }))
}

test("the shop's Home tab shows what is built, the next upgrade and the ones after it", async () => {
  serveFarm((farm) => {
    farm.level = 9
    farm.coins = 500
    farm.home_level = 1
  })
  const { user } = await renderFarm()

  await openHome(user)

  expect(panel('Shop').getByRole('radio', { name: 'Home' })).toBeChecked()
  await waitFor(() =>
    expect(rows('Shop')).toEqual([
      "Window boxes and shuttersPainted shutters, and a box of the season's flowers under each window.Built",
      'Covered porchA timber porch with a bench and a lantern that lights at dusk. The cat naps here.600Need 100 more',
      'Stone chimney and hearthA stone chimney that smokes on cold days and at night, and warm windows.1000Unlocks at Level 13',
      'Loft with a dormer windowA loft room under a dormer, its round window lit at night.1200Unlocks at Level 19',
    ]),
  )
  expect(panel('Shop').getByText("Coins come from today's quests.")).toBeInTheDocument()
})

test('the Shop button opens the shop on its shelves, with the Home tab a tap away', async () => {
  const { user } = await renderFarm()

  await user.click(screen.getByRole('button', { name: 'Shop' }))
  expect(panel('Shop').getByRole('radio', { name: 'Shop' })).toBeChecked()
  await user.click(panel('Shop').getByRole('radio', { name: 'Home' }))

  expect(rows('Shop')[0]).toContain('Window boxes and shutters')
  expect(rows('Shop')[0]).toContain('Level 4')
})

test('buying the next upgrade closes the shop, holds the cottage back, then builds it and floats its name', async () => {
  const { farm } = serveFarm((farm) => {
    farm.level = 9
    farm.coins = 1000
    farm.home_level = 1
  })
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/home/upgrade', async ({ request }) => {
      posted(await request.json())
      Object.assign(farm, { coins: 100, home_level: 2 })
      return HttpResponse.json({ coins: 100, home_level: 2 })
    }),
  )
  const { user } = await renderFarm()
  const hold = heard('hold-home')
  const build = heard('show-upgrade')
  await openHome(user)

  await user.click(await panel('Shop').findByRole('button', { name: 'Buy Covered porch' }))
  expect(posted).not.toHaveBeenCalled()
  await user.click(panel('Shop').getByRole('button', { name: 'Confirm buying Covered porch' }))

  await waitFor(() => expect(build).toHaveBeenCalledExactlyOnceWith(2))
  expect(posted).toHaveBeenCalledExactlyOnceWith({ key: 'porch' })
  expect(hold).toHaveBeenCalledOnce()
  expect(hold.mock.invocationCallOrder[0]).toBeLessThan(build.mock.invocationCallOrder[0])
  expect(screen.queryByRole('dialog', { name: 'Shop' })).not.toBeInTheDocument()
  expect(await screen.findByRole('status', {}, { timeout: 3000 })).toHaveTextContent('Built: Covered porch')
})

test('a refused upgrade shows the reason on its card', async () => {
  serveFarm((farm) => {
    farm.level = 9
    farm.coins = 1000
    farm.home_level = 1
  })
  server.use(http.post('/api/farm/home/upgrade', conflict('Window boxes and shutters is already built.')))
  const { user } = await renderFarm()
  await openHome(user)

  await user.click(await panel('Shop').findByRole('button', { name: 'Buy Covered porch' }))
  await user.click(panel('Shop').getByRole('button', { name: 'Confirm buying Covered porch' }))

  expect(await panel('Shop').findByRole('alert')).toHaveTextContent('Window boxes and shutters is already built.')
})

async function laptopToday() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width'),
    addEventListener() {},
    removeEventListener() {},
  }))
  vi.stubGlobal('innerWidth', 1280)
  cleanups.push(() => vi.unstubAllGlobals())
  const rendered = await renderFarm()
  await rendered.user.click(await screen.findByRole('button', { name: 'Today, 4 jobs' }))
  expect(screen.getByRole('list', { name: "Today's quests" })).toBeInTheDocument()
  return rendered
}

test('on a laptop Today collapses while a morning round runs and comes back when it ends', async () => {
  const { user } = await laptopToday()

  await user.click(screen.getByRole('button', { name: /Start my round/ }))

  expect(await screen.findByRole('region', { name: /^(Morning|Afternoon|Evening) round$/ })).toBeInTheDocument()
  expect(screen.queryByRole('list', { name: "Today's quests" })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'End round' }))

  expect(await screen.findByRole('list', { name: "Today's quests" })).toBeInTheDocument()
})

test('on a laptop Today collapses to its pill while another side panel is open and comes back when it closes', async () => {
  const { user } = await laptopToday()

  await stand(SHOP)

  expect(screen.queryByRole('list', { name: "Today's quests" })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Today, 4 jobs' })).toBeInTheDocument()

  await user.click(panel('Shop').getByRole('button', { name: 'Close' }))

  expect(screen.getByRole('list', { name: "Today's quests" })).toBeInTheDocument()
})

test('on a laptop the collapsed Today pill closes the side panel over it and opens Today', async () => {
  const { user } = await laptopToday()
  await user.click(screen.getByRole('button', { name: 'Weather' }))
  expect(screen.queryByRole('list', { name: "Today's quests" })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Today, 4 jobs' }))

  expect(screen.queryByRole('dialog', { name: /Weather/ })).not.toBeInTheDocument()
  expect(screen.getByRole('list', { name: "Today's quests" })).toBeInTheDocument()
})
