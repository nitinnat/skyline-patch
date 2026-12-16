import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import type { WrapUp } from '../api/types'
import App from '../App'
import { fakeClock, pass, settled } from '../test/clock'
import { loadFarmScene } from '../test/farmScene'
import { demoToday, demoWrapUp, server } from '../test/handlers'
import { bridge } from './bridge'
import { startFarm } from './FarmScene3D'
import { WrapUpCard } from './WrapUp'

vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => () => {}) }))
vi.mock('../world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))

beforeAll(loadFarmScene)
beforeEach(fakeClock)
afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
  window.history.replaceState(null, '', '/')
})

function serveWrapUp(change: Partial<WrapUp> = {}) {
  let wrap = { ...demoWrapUp, show: true, ...change }
  const asked = vi.fn()
  const seen = vi.fn()
  server.use(
    http.get('/api/wrap-up', () => {
      asked()
      return HttpResponse.json(wrap)
    }),
    http.post('/api/wrap-up/seen', () => {
      seen()
      wrap = { ...wrap, show: false }
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return { asked, seen }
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
  return userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
}

const card = () => screen.queryByRole('dialog', { name: /day in the garden/ })
const goodDay = () => screen.getByRole('dialog', { name: 'A good day in the garden' })

test('the wrap-up sums up the day once the farm settles, and one tap puts it away for the day', async () => {
  const { seen } = serveWrapUp()
  const user = await renderFarm()

  const dialog = await settled(goodDay)
  await pass(2000)

  expect(dialog).toHaveTextContent('Basil started flowering')
  expect(dialog).toHaveTextContent('Tomorrow: dry, 75°F high and 50°F low.')
  expect(dialog).toHaveTextContent(/3\s*Quests/)
  expect(dialog).toHaveTextContent(/25\s*Coins/)
  expect(dialog).not.toHaveTextContent(/miss|streak|left|still/i)
  await waitFor(() => expect(seen).toHaveBeenCalledOnce())

  await user.click(screen.getByRole('button', { name: /A good day/ }))
  await pass(1000)
  expect(card()).not.toBeInTheDocument()

  await pass(10_000)
  expect(card()).not.toBeInTheDocument()
  expect(seen).toHaveBeenCalledOnce()
})

test("once put away, the day can be summed up again from Today's All done card with the latest tallies", async () => {
  server.use(
    http.get('/api/today', () =>
      HttpResponse.json({ ...demoToday, quests: demoToday.quests.map((quest) => ({ ...quest, status: 'done' })) }),
    ),
  )
  const { seen } = serveWrapUp()
  const user = await renderFarm()
  await user.click(await settled(goodDay))
  await pass(1000)
  expect(card()).not.toBeInTheDocument()

  await user.click(await screen.findByRole('button', { name: /^Today/ }))
  const today = within(await screen.findByRole('dialog', { name: 'Today' }))
  await user.click(today.getByRole('button', { name: 'Sum up the day' }))

  const again = await settled(goodDay)
  await pass(2000)
  expect(again).toHaveTextContent(/3\s*Quests/)
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Today' })).not.toBeInTheDocument())
  expect(seen).toHaveBeenCalledOnce()
})

test('the wrap-up waits for the level-up card to leave', async () => {
  const { asked } = serveWrapUp()
  const user = await renderFarm()

  act(() => bridge.emit('level-up', { level: 3, unlocked: [] }))
  await waitFor(() => expect(asked).toHaveBeenCalled())
  await pass(4000)

  expect(card()).not.toBeInTheDocument()
  await user.click(screen.getByRole('dialog', { name: 'Level 3' }))

  expect(await settled(goodDay)).toBeInTheDocument()
  expect(screen.queryByRole('dialog', { name: 'Level 3' })).not.toBeInTheDocument()
})

test('a season preview shows the wrap-up without using up the day’s', async () => {
  window.history.replaceState(null, '', '/?season=winter')
  const { seen } = serveWrapUp()
  await renderFarm()

  expect(await settled(goodDay)).toBeInTheDocument()
  await pass(1000)
  expect(seen).not.toHaveBeenCalled()
})

test('a wrap-up that is not due never shows', async () => {
  const { asked, seen } = serveWrapUp({ show: false })
  await renderFarm()

  await waitFor(() => expect(asked).toHaveBeenCalled())
  await pass(10_000)

  expect(card()).not.toBeInTheDocument()
  expect(seen).not.toHaveBeenCalled()
})

test('a quiet day shows no zero tallies, only the evening and tomorrow', () => {
  render(<WrapUpCard wrap={{ ...demoWrapUp, show: true, answered: 0, coins_earned: 0, xp_earned: 0, grew: [] }} onDone={() => {}} />)

  const dialog = screen.getByRole('dialog', { name: 'A quiet day in the garden' })

  expect(dialog).not.toHaveTextContent(/\b0\b|Quests|Coins|Grew/)
  expect(dialog).toHaveTextContent('Tomorrow: dry')
})

test("the wrap-up tallies the season's harvest per plant, names what was counted, and leaves it out when nothing was picked", () => {
  const picked = [
    { plant_id: 2, name: 'Cherry tomato', count: 12, picked: null },
    { plant_id: 5, name: 'Okra', count: 3, picked: 6 },
  ]
  const { unmount } = render(<WrapUpCard wrap={{ ...demoWrapUp, show: true, picked }} onDone={() => {}} />)

  expect(screen.getByText('Harvested this season').parentElement).toHaveTextContent('Cherry tomato 12 harvestsOkra 6 picked, 3 harvests')
  unmount()
  render(<WrapUpCard wrap={{ ...demoWrapUp, show: true }} onDone={() => {}} />)
  expect(screen.queryByText('Harvested this season')).not.toBeInTheDocument()
})

test('the wrap-up keeps Tab on its card and hands focus back to where it was when it goes', async () => {
  const user = userEvent.setup()
  render(<button type="button">Today</button>)
  screen.getByRole('button', { name: 'Today' }).focus()
  const { unmount } = render(<WrapUpCard wrap={{ ...demoWrapUp, show: true }} onDone={() => {}} />)
  const dialog = screen.getByRole('dialog', { name: 'A good day in the garden' })
  await waitFor(() => expect(dialog).toHaveFocus())

  await user.tab()
  await user.tab()
  expect(dialog).toContainElement(document.activeElement as HTMLElement)
  expect(document.activeElement).not.toBe(dialog)
  await user.tab({ shift: true })
  expect(dialog).toContainElement(document.activeElement as HTMLElement)

  unmount()
  expect(screen.getByRole('button', { name: 'Today' })).toHaveFocus()
})
