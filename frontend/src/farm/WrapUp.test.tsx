import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { WrapUp } from '../api/types'
import App from '../App'
import { demoWrapUp, server } from '../test/handlers'
import { bridge } from './bridge'
import { startFarm } from './FarmScene3D'
import { WrapUpCard } from './WrapUp'

vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => () => {}) }))

const SETTLED = { timeout: 5000 }
const SLOW = 15_000

afterEach(() => vi.clearAllMocks())

function serveWrapUp(change: Partial<WrapUp> = {}) {
  let wrap = { ...demoWrapUp, show: true, ...change }
  const seen = vi.fn()
  server.use(
    http.get('/api/wrap-up', () => HttpResponse.json(wrap)),
    http.post('/api/wrap-up/seen', () => {
      seen()
      wrap = { ...wrap, show: false }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return seen
}

async function renderFarm() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await waitFor(() => expect(startFarm).toHaveBeenCalled())
  await screen.findByRole('navigation', { name: 'Game' })
  return userEvent.setup()
}

const card = () => screen.queryByRole('dialog', { name: /day in the garden/ })

test('the wrap-up sums up the day once the farm settles, and one tap puts it away for the day', async () => {
  const seen = serveWrapUp()
  const user = await renderFarm()

  const dialog = await screen.findByRole('dialog', { name: 'A good day in the garden' }, SETTLED)

  expect(dialog).toHaveTextContent('Basil started flowering')
  expect(dialog).toHaveTextContent('Tomorrow: dry, 75°F high and 50°F low.')
  await waitFor(() => expect(dialog).toHaveTextContent(/3\s*Quests/), SETTLED)
  await waitFor(() => expect(dialog).toHaveTextContent(/25\s*Coins/), SETTLED)
  expect(dialog).not.toHaveTextContent(/miss|streak|left|still/i)
  await waitFor(() => expect(seen).toHaveBeenCalledOnce())

  await user.click(screen.getByRole('button', { name: /A good day/ }))

  await waitFor(() => expect(card()).not.toBeInTheDocument())
  await act(() => new Promise((resolve) => setTimeout(resolve, 1500)))
  expect(card()).not.toBeInTheDocument()
  expect(seen).toHaveBeenCalledOnce()
}, SLOW)

test('the wrap-up waits for the level-up card to leave', async () => {
  serveWrapUp()
  const user = await renderFarm()

  act(() => bridge.emit('level-up', { level: 3, unlocked: [] }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 1500)))

  expect(card()).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: /Level 3 reached/ }))

  expect(await screen.findByRole('dialog', { name: 'A good day in the garden' }, SETTLED)).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Level 3 reached/ })).not.toBeInTheDocument()
}, SLOW)

test('a wrap-up that is not due never shows', async () => {
  const seen = serveWrapUp({ show: false })
  await renderFarm()

  await act(() => new Promise((resolve) => setTimeout(resolve, 1500)))

  expect(card()).not.toBeInTheDocument()
  expect(seen).not.toHaveBeenCalled()
}, SLOW)

test('a quiet day shows no zero tallies, only the evening and tomorrow', () => {
  render(<WrapUpCard wrap={{ ...demoWrapUp, show: true, answered: 0, coins_earned: 0, xp_earned: 0, grew: [] }} onDone={() => {}} />)

  const dialog = screen.getByRole('dialog', { name: 'A quiet day in the garden' })

  expect(dialog).not.toHaveTextContent(/\b0\b|Quests|Coins|Grew/)
  expect(dialog).toHaveTextContent('Tomorrow: dry')
})
