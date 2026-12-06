import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import { bridge } from '../farm/bridge'
import { demoFarm, server } from '../test/handlers'
import { useFurnish } from './useFurnish'

const offs: (() => void)[] = []
afterEach(() => offs.splice(0).forEach((off) => off()))

function Harness() {
  const furnish = useFurnish(demoFarm, true, () => {})
  return (
    <>
      <button type="button" onClick={furnish.arrange}>
        Arrange
      </button>
      {furnish.banner}
    </>
  )
}

function mount() {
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
      <Harness />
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
