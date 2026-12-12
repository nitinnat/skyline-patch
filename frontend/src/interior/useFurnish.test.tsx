import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { bridge } from '../farm/bridge'
import { demoFarm, server } from '../test/handlers'
import type { Place } from './scenes'
import { useFurnish } from './useFurnish'

const offs: (() => void)[] = []
afterEach(() => {
  offs.splice(0).forEach((off) => off())
  vi.clearAllMocks()
})

const COTTAGE: Place = { kind: 'inside', key: 'cottage', name: 'Cottage' }
const ways = { onToast: vi.fn(), onFail: vi.fn(), onShop: vi.fn(), onGarden: vi.fn() }

function Harness({ farm, place }: { farm: FarmOut; place: Place }) {
  const furnish = useFurnish(farm, place, ways)
  return (
    <>
      <button type="button" onClick={furnish.arrange}>
        Arrange
      </button>
      {furnish.banner}
    </>
  )
}

function mount(farm: FarmOut = demoFarm, place: Place = COTTAGE) {
  const placed = vi.fn()
  server.use(
    http.post('/api/farm/furniture/:id/place', async ({ params, request }) => {
      placed(params.id, await request.json())
      return HttpResponse.json({})
    }),
  )
  const modes = vi.fn()
  const shown = vi.fn()
  offs.push(bridge.on('set-furnish-mode', modes), bridge.on('piece-shown', shown))
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Harness farm={farm} place={place} />
    </QueryClientProvider>,
  )
  return { placed, modes, shown, user: userEvent.setup() }
}

const aim = (at: { x: number; y: number; turns: number }, fits: boolean) => act(() => bridge.emit('furnish-aim', { at, fits }))

test('a piece being placed follows the finger, and only Place saves it, on a spot that fits', async () => {
  const { placed, modes, user } = mount()
  act(() => bridge.emit('furnish-piece', { id: 4, turns: 0 }))

  expect(screen.getByRole('region', { name: 'Place a piece' })).toHaveTextContent('Place the Sofa')
  expect(modes).toHaveBeenLastCalledWith({ id: 4, turns: 0, at: null })
  aim({ x: 5, y: 2, turns: 0 }, false)
  expect(screen.getByRole('button', { name: 'Place' })).toBeDisabled()
  aim({ x: 4, y: 2, turns: 0 }, true)
  expect(placed).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Place' }))

  await waitFor(() => expect(placed).toHaveBeenCalledExactlyOnceWith('4', { interior: 'cottage', x: 4, y: 2, turns: 0 }))
  await waitFor(() => expect(screen.queryByRole('region', { name: 'Place a piece' })).not.toBeInTheDocument())
  expect(modes).toHaveBeenLastCalledWith(null)
})

test('a picked piece gets the same bar as outdoors, highlighted in the room, and a Move comes back to it', async () => {
  const { modes, shown, user } = mount()
  await user.click(screen.getByRole('button', { name: 'Arrange' }))
  act(() => bridge.emit('piece-picked', 1))

  const bar = within(screen.getByRole('region', { name: 'Reading armchair' }))
  expect(bar.getAllByRole('button').map((button) => button.textContent)).toEqual(['Move', 'Turn', 'Put away', 'Done'])
  expect(shown).toHaveBeenLastCalledWith(1)
  await user.click(bar.getByRole('button', { name: 'Move the Reading armchair' }))
  expect(modes).toHaveBeenLastCalledWith({ id: 1, turns: 1, at: null })
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(screen.getByRole('region', { name: 'Reading armchair' })).toBeInTheDocument()
  expect(shown).toHaveBeenLastCalledWith(1)
})

test('a piece dragged in Arrange and let go on free floor is saved there, and Arrange carries on', async () => {
  const { placed, modes, user } = mount()
  await user.click(screen.getByRole('button', { name: 'Arrange' }))

  act(() => bridge.emit('furnish-drop', { id: 1, at: { x: 5, y: 3, turns: 1 } }))

  expect(modes).toHaveBeenLastCalledWith({ id: 1, turns: 1, at: { x: 5, y: 3, turns: 1 } })
  await waitFor(() => expect(placed).toHaveBeenCalledExactlyOnceWith('1', { interior: 'cottage', x: 5, y: 3, turns: 1 }))
  expect(await screen.findByRole('region', { name: 'Reading armchair' })).toBeInTheDocument()
})

test('a dragged piece whose drop is refused goes back where it was, says so, and never asks for Place', async () => {
  const { user } = mount()
  const refused = vi.fn()
  offs.push(bridge.on('furnish-refused', refused))
  server.use(http.post('/api/farm/furniture/:id/place', () => HttpResponse.json({ detail: 'That spot is taken.' }, { status: 409 })))
  await user.click(screen.getByRole('button', { name: 'Arrange' }))

  act(() => bridge.emit('furnish-drop', { id: 1, at: { x: 5, y: 3, turns: 1 } }))

  await waitFor(() => expect(ways.onFail).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('stayed where it was')))
  expect(refused).toHaveBeenCalledExactlyOnceWith(1)
  expect(screen.queryByRole('region', { name: 'Move a piece' })).not.toBeInTheDocument()
  expect(screen.queryByText(/then Place/)).not.toBeInTheDocument()
  expect(screen.getByRole('region', { name: 'Reading armchair' })).toBeInTheDocument()
})

test('stored pieces are listed inside Arrange and come out from there without the shop', async () => {
  const { modes, user } = mount()
  await user.click(screen.getByRole('button', { name: 'Arrange' }))

  await user.click(screen.getByRole('button', { name: 'Stored · 1' }))
  await user.click(screen.getByRole('button', { name: 'Bring out the Sofa' }))

  expect(screen.getByRole('region', { name: 'Place a piece' })).toHaveTextContent('Place the Sofa')
  expect(modes).toHaveBeenLastCalledWith({ id: 4, turns: 0, at: null })
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.getByRole('region', { name: 'Arrange the cottage' })).toBeInTheDocument()
})

test('a piece bought or brought out says Cancel, like a move, and nowhere to go only once the room has looked', async () => {
  mount()
  act(() => bridge.emit('furnish-piece', { id: 4, turns: 0 }))

  const bar = within(screen.getByRole('region', { name: 'Place a piece' }))
  expect(bar.getAllByRole('button').map((button) => button.textContent)).toEqual(['Turn', 'Cancel', 'Place'])
  expect(bar.getByText('Finding it a spot...')).toBeInTheDocument()
  act(() => bridge.emit('furnish-aim', null))
  expect(bar.getByText('No free floor for it right now.')).toBeInTheDocument()
})

test('a piece missing from the farm cancels its placing and says so as a failure, leaving no bar and no placing behind', () => {
  const { modes } = mount()
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

  act(() => bridge.emit('furnish-piece', { id: 999, turns: 0 }))

  expect(screen.queryByRole('region', { name: 'Place a piece' })).not.toBeInTheDocument()
  expect(modes).toHaveBeenLastCalledWith(null)
  expect(ways.onFail).toHaveBeenCalledExactlyOnceWith(expect.stringContaining('Arrange'))
  expect(ways.onToast).not.toHaveBeenCalled()
  warn.mockRestore()
})

test('an empty cottage Arrange offers the Shop, which ends Arrange', async () => {
  const { user } = mount({ ...structuredClone(demoFarm), furniture: [] })
  await user.click(screen.getByRole('button', { name: 'Arrange' }))

  const bar = within(screen.getByRole('region', { name: 'Arrange the cottage' }))
  expect(bar.getByText(/Nothing in the cottage yet/)).toBeInTheDocument()
  await user.click(bar.getByRole('button', { name: 'Visit the Shop' }))

  expect(ways.onShop).toHaveBeenCalledOnce()
  expect(screen.queryByRole('region', { name: 'Arrange the cottage' })).not.toBeInTheDocument()
})

test('Arrange in the shed walks nowhere: it offers the garden or the cottage instead', async () => {
  const left = vi.fn()
  offs.push(bridge.on('leave-building', left))
  const { user } = mount(demoFarm, { kind: 'inside', key: 'shed', name: 'Shed' })
  await user.click(screen.getByRole('button', { name: 'Arrange' }))

  const bar = within(screen.getByRole('region', { name: 'Nothing to arrange here' }))
  expect(left).not.toHaveBeenCalled()
  await user.click(bar.getByRole('button', { name: 'Arrange the garden' }))
  expect(ways.onGarden).toHaveBeenCalledOnce()
  expect(screen.queryByRole('region', { name: 'Nothing to arrange here' })).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Arrange' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByRole('region', { name: 'Nothing to arrange here' })).not.toBeInTheDocument()
})

test('choosing the cottage from the shed walks out, then in, and arranges it', async () => {
  const left = vi.fn()
  const entered = vi.fn()
  offs.push(bridge.on('leave-building', left), bridge.on('enter-building', entered))
  const client = new QueryClient()
  const view = (place: Place) => (
    <QueryClientProvider client={client}>
      <Harness farm={demoFarm} place={place} />
    </QueryClientProvider>
  )
  const { rerender } = render(view({ kind: 'inside', key: 'shed', name: 'Shed' }))
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'Arrange' }))
  await user.click(screen.getByRole('button', { name: 'Arrange the cottage' }))
  expect(left).toHaveBeenCalledOnce()

  rerender(view({ kind: 'farm' }))
  expect(entered).toHaveBeenCalledExactlyOnceWith('cottage')
  rerender(view(COTTAGE))
  expect(screen.getByRole('region', { name: 'Arrange the cottage' })).toBeInTheDocument()
})
