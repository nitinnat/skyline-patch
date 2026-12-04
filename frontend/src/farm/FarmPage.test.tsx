import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { type ReactNode, StrictMode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import App from '../App'
import { demoBuy, demoFarm, demoGarden, server } from '../test/handlers'
import { bridge } from './bridge'
import { startFarm } from './FarmScene3D'
import type { Interaction } from './grid'

const { stop } = vi.hoisted(() => ({ stop: vi.fn() }))
vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => stop) }))

const PLACE = { latitude: demoGarden.latitude, longitude: demoGarden.longitude }
const SHOP: Interaction = { kind: 'shop' }
const SHED: Interaction = { kind: 'shed' }
const SPOT = { x: 12, y: 15 }
const BANNER = 'Tap a free spot for the Lantern.'
const [bench, lantern] = demoFarm.decorations

const cleanups: (() => void)[] = []

afterEach(() => {
  cleanups.splice(0).forEach((off) => off())
  vi.clearAllMocks()
})

function heard(event: 'set-farm' | 'set-place-mode') {
  const listener = vi.fn()
  cleanups.push(bridge.on(event, listener))
  return listener
}

function loadGame(factory: () => object | Promise<object>) {
  vi.doMock('./FarmScene3D', factory)
  cleanups.push(() => vi.doMock('./FarmScene3D', () => ({ startFarm })))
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

const app = () => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter initialEntries={['/farm']}>
      <App />
    </MemoryRouter>
  </QueryClientProvider>
)

async function renderFarm(wrap = (page: ReactNode) => page) {
  const view = render(wrap(app()))
  await waitFor(() => expect(startFarm).toHaveBeenCalled())
  await screen.findByText(String(demoFarm.coins))
  return { ...view, user: userEvent.setup() }
}

const stand = (interaction: Interaction | null) => act(() => bridge.emit('interact', interaction))
const tap = (tile = SPOT) => act(() => bridge.emit('tile-tap', tile))
const panel = (name: string) => within(screen.getByRole('region', { name }))
const rows = (name: string) =>
  panel(name)
    .getAllByRole('listitem')
    .map((row) => row.textContent)

test('starts one game in the canvas holder with the farm and stops it on unmount', async () => {
  const { unmount } = await renderFarm()

  expect(startFarm).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLDivElement), demoFarm, PLACE)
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

test('a game that fails to load says so, and Try again loads it', async () => {
  loadGame(() => {
    throw new Error('offline')
  })
  render(app())

  expect(await screen.findByRole('alert')).toHaveTextContent('The farm could not load.')
  expect(screen.queryByText('Loading the farm...')).not.toBeInTheDocument()
  expect(startFarm).not.toHaveBeenCalled()

  vi.doMock('./FarmScene3D', () => ({ startFarm }))
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  await waitFor(() => expect(startFarm).toHaveBeenCalledExactlyOnceWith(expect.any(HTMLDivElement), demoFarm, PLACE))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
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
    'Fence30 coinsBuy',
    'Stepping stone30 coinsBuy',
    'Flower bed40 coinsBuy',
    'Signpost40 coinsBuy',
    'Barrel50 coinsBuy',
    'Lantern60 coinsBuy',
    'Bench80 coinsBuy',
    'Well120 coinsBuy',
  ])
  expect(screen.queryByRole('region', { name: 'Shed' })).not.toBeInTheDocument()
})

test('stepping off a door closes the panel', async () => {
  await renderFarm()

  await stand(SHOP)
  await stand(null)

  expect(screen.queryByRole('region')).not.toBeInTheDocument()

  await stand(SHED)

  expect(screen.getByRole('region', { name: 'Shed' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Shop' })).not.toBeInTheDocument()
})

test('Close hides a panel until the hero leaves and comes back', async () => {
  const { user } = await renderFarm()
  await stand(SHOP)

  await user.click(panel('Shop').getByRole('button', { name: 'Close' }))

  expect(screen.queryByRole('region')).not.toBeInTheDocument()

  await stand(null)
  await stand(SHOP)

  expect(screen.getByRole('region', { name: 'Shop' })).toBeInTheDocument()
})

test('Buy is disabled when coins are short', async () => {
  serveFarm((farm) => {
    farm.coins = 50
  })
  await renderFarm()

  await stand(SHOP)

  await waitFor(() => expect(panel('Shop').getByRole('button', { name: 'Buy Lantern' })).toBeDisabled())
  expect(
    panel('Shop')
      .getAllByRole('button', { name: /^Buy / })
      .map((button) => [button.getAttribute('aria-label'), button.hasAttribute('disabled')]),
  ).toEqual([
    ['Buy Fence', false],
    ['Buy Stepping stone', false],
    ['Buy Flower bed', false],
    ['Buy Signpost', false],
    ['Buy Barrel', false],
    ['Buy Lantern', true],
    ['Buy Bench', true],
    ['Buy Well', true],
  ])
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByText(/not enough|more coins|afford/i)).not.toBeInTheDocument()
})

test('buying posts the item, toasts and reads the farm again', async () => {
  const { farm, reads } = serveFarm()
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

  expect(await screen.findByRole('status')).toHaveTextContent('Bought a Fence. It is in your shed.')
  expect(posted).toHaveBeenCalledExactlyOnceWith({ item_key: 'fence' })
  await waitFor(() => expect(reads).toHaveBeenCalledTimes(2))
  await waitFor(() => expect(sent).toHaveBeenLastCalledWith(farm))
  await waitFor(() => expect(panel('Shop').getByRole('button', { name: 'Buy Well' })).toBeDisabled())
  expect(panel('Shop').getByRole('button', { name: 'Buy Bench' })).toBeEnabled()
  expect(startFarm).toHaveBeenCalledOnce()
})

test('a refused purchase shows the reason next to that item', async () => {
  server.use(http.post('/api/farm/buy', conflict('Not enough coins.')))
  const { user } = await renderFarm()
  await stand(SHOP)

  await user.click(panel('Shop').getByRole('button', { name: 'Buy Barrel' }))

  expect(await panel('Shop').findByRole('alert')).toHaveTextContent('Not enough coins.')
  expect(rows('Shop').filter((row) => row?.includes('Not enough coins.'))).toEqual([
    'Barrel50 coinsBuyNot enough coins.',
  ])
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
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

  await user.click(buttons[0])

  await waitFor(() => expect(buttons[0]).toBeDisabled())
  for (const button of buttons) expect(button).toBeDisabled()
  await user.click(buttons[1])
  expect(panel('Shop').getByRole('button', { name: 'Close' })).toBeEnabled()

  release()

  await waitFor(() => expect(buttons[0]).toBeEnabled())
  expect(posted).toHaveBeenCalledOnce()
})

test('the shed lists what is owned, with Place for stored and Move and Put away for placed', async () => {
  await renderFarm()

  await stand(SHED)

  expect(screen.getByRole('heading', { name: 'Shed' })).toBeInTheDocument()
  expect(rows('Shed')).toEqual(['BenchMovePut away', 'LanternPlace'])
})

test('an empty shed points to the shop', async () => {
  serveFarm((farm) => {
    farm.decorations = []
  })
  await renderFarm()

  await stand(SHED)

  expect(await screen.findByText('Your shed is empty. The shop sells decorations.')).toBeInTheDocument()
  expect(panel('Shed').queryByRole('listitem')).not.toBeInTheDocument()
})

test('placing sends the tapped tile', async () => {
  const { reads } = serveFarm()
  const posted = servePlace()
  const { user } = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHED)

  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  expect(screen.getByText(BANNER)).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Shed' })).not.toBeInTheDocument()
  expect(mode.mock.calls).toEqual([[lantern.id]])
  expect(posted).not.toHaveBeenCalled()

  await tap()

  await waitFor(() => expect(screen.queryByText(BANNER)).not.toBeInTheDocument())
  expect(posted).toHaveBeenCalledExactlyOnceWith(String(lantern.id), SPOT)
  expect(mode.mock.calls).toEqual([[lantern.id], [null]])
  expect(reads).toHaveBeenCalledTimes(2)
  expect(screen.getByRole('region', { name: 'Shed' })).toBeInTheDocument()
})

test('a rejected placement shows That spot is taken.', async () => {
  const posted = servePlace(conflict('That spot is taken.'))
  const { user } = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHED)
  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  await tap()

  expect(await screen.findByRole('alert')).toHaveTextContent('That spot is taken.')
  expect(screen.getByText(BANNER)).toBeInTheDocument()
  expect(mode.mock.calls).toEqual([[lantern.id]])

  await tap({ x: 13, y: 15 })

  await waitFor(() => expect(posted).toHaveBeenCalledTimes(2))
  expect(posted).toHaveBeenLastCalledWith(String(lantern.id), { x: 13, y: 15 })
  expect(screen.getByText(BANNER)).toBeInTheDocument()
})

test('a tap while a placement is pending sends nothing more, and Cancel waits', async () => {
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

  await tap()

  await waitFor(() => expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled())
  await tap({ x: 13, y: 15 })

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

  expect(screen.getByText('Tap a free spot for the Bench.')).toBeInTheDocument()
  expect(mode.mock.calls).toEqual([[bench.id]])

  await tap()

  await waitFor(() => expect(posted).toHaveBeenCalledExactlyOnceWith(String(bench.id), SPOT))
  await waitFor(() => expect(screen.getByRole('region', { name: 'Shed' })).toBeInTheDocument())
})

test('Cancel in place mode sends nothing', async () => {
  const posted = servePlace()
  const { reads } = serveFarm()
  const { user } = await renderFarm()
  const mode = heard('set-place-mode')
  await stand(SHED)
  await user.click(panel('Shed').getByRole('button', { name: 'Place Lantern' }))

  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(screen.queryByText(BANNER)).not.toBeInTheDocument()
  expect(mode.mock.calls).toEqual([[lantern.id], [null]])
  expect(screen.getByRole('region', { name: 'Shed' })).toBeInTheDocument()

  await tap()

  expect(posted).not.toHaveBeenCalled()
  expect(reads).toHaveBeenCalledOnce()
})

test('a tap outside place mode sends nothing', async () => {
  const posted = servePlace()
  await renderFarm()
  await stand(SHED)

  await tap()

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

  await waitFor(() => expect(rows('Shed')).toEqual(['BenchPlace', 'LanternPlace']))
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

test('the plant card shows each plant, the last care and what is waiting, with no buttons', async () => {
  await renderFarm()

  await stand({ kind: 'plant', potId: 2 })

  const card = panel('Tomato, Marigold')
  expect(await card.findByText('Watered today')).toBeInTheDocument()
  expect(card.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
    'TomatoFlowering or fruiting',
    'MarigoldSeedling',
    'Shelter the Tomato',
    'Look in on the Marigold',
  ])
  expect(card.getByText('Waiting in the garden:')).toBeInTheDocument()
  expect(card.getByText('Care is logged in Garden.')).toBeInTheDocument()
  expect(card.queryByText('Sheltered')).not.toBeInTheDocument()
  expect(card.queryByRole('button')).not.toBeInTheDocument()
})

test.each([
  [1, 'Basil', 'Watered 2 days ago'],
  [3, 'Aloe', 'Soil was still wet yesterday'],
  [4, 'Rosemary', 'Moved to shelter 4 days ago'],
])('the card for pot %i (%s) reads "%s"', async (potId, name, care) => {
  await renderFarm()

  await stand({ kind: 'plant', potId })

  expect(await panel(name).findByText(care)).toBeInTheDocument()
})

test('a sheltered pot says so, and a pot with nothing waiting lists nothing', async () => {
  await renderFarm()

  await stand({ kind: 'plant', potId: 4 })

  expect(panel('Rosemary').getByText('Sheltered')).toBeInTheDocument()
  expect(panel('Rosemary').getByText('Bring the Rosemary back out')).toBeInTheDocument()

  await stand({ kind: 'plant', potId: 3 })

  expect(panel('Aloe').queryByText('Sheltered')).not.toBeInTheDocument()
  expect(panel('Aloe').queryByText('Waiting in the garden:')).not.toBeInTheDocument()
})

test('two plants and two quests with the same name are both listed, with no duplicate keys', async () => {
  const errors = vi.spyOn(console, 'error')
  cleanups.push(() => errors.mockRestore())
  serveFarm((farm) => {
    farm.pots[1].plants[1].name = 'Tomato'
    farm.pots[1].open_quests = ['Water the Tomato', 'Water the Tomato']
  })
  await renderFarm()

  await stand({ kind: 'plant', potId: 2 })

  expect(panel('Tomato, Tomato').getAllByText('Water the Tomato')).toHaveLength(2)
  expect(errors).not.toHaveBeenCalled()
})

test('a pot with no care says No care logged yet.', async () => {
  serveFarm((farm) => {
    farm.pots[0].last_care = null
  })
  await renderFarm()

  await stand({ kind: 'plant', potId: 1 })

  expect(await panel('Basil').findByText('No care logged yet.')).toBeInTheDocument()
})

test('an empty pot reads An empty pot.', async () => {
  await renderFarm()

  await stand({ kind: 'plant', potId: 6 })

  expect(panel('Empty pot').getByText('An empty pot.')).toBeInTheDocument()
  expect(panel('Empty pot').queryByText('No care logged yet.')).not.toBeInTheDocument()
  expect(panel('Empty pot').queryByRole('button')).not.toBeInTheDocument()
})

test('walking away from a pot closes its card', async () => {
  await renderFarm()
  await stand({ kind: 'plant', potId: 1 })

  await stand(null)

  expect(screen.queryByRole('region')).not.toBeInTheDocument()
})
