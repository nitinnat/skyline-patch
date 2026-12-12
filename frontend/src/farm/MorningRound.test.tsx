import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest'
import App from '../App'
import { fakeClock, pass, settled } from '../test/clock'
import { loadFarmScene } from '../test/farmScene'
import { demoAction, demoToday, server } from '../test/handlers'
import { bridge } from './bridge'

vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => () => {}) }))
vi.mock('../world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))
vi.mock('../components/plantThumbs', () => ({ plantThumb: () => null, modelThumb: () => null }))

const offs: (() => void)[] = []
beforeAll(loadFarmScene)
beforeEach(fakeClock)
afterEach(() => {
  vi.useRealTimers()
  offs.splice(0).forEach((off) => off())
})

// Today as the server keeps it: each answer marks its quest done, and is counted once.
function serveGarden(paid = demoAction) {
  const today = structuredClone(demoToday)
  const answers = vi.fn()
  const answer = (id: number) => {
    answers(id)
    const quest = today.quests.find((q) => q.id === id)
    if (quest) quest.status = 'done'
    return HttpResponse.json(paid)
  }
  server.use(
    http.get('/api/today', () => HttpResponse.json(today)),
    http.post('/api/quests/:id/complete', ({ params }) => answer(Number(params.id))),
    http.post('/api/pots/:id/water', ({ params }) => answer(today.quests.find((q) => q.pot_id === Number(params.id))!.id)),
  )
  return answers
}

function listen() {
  const walks: number[][] = []
  const ends = vi.fn()
  offs.push(bridge.on('round-to', (potIds) => walks.push(potIds)), bridge.on('round-end', ends))
  return { walks, ends }
}

async function startRound() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const user = userEvent.setup({ pointerEventsCheck: 0, advanceTimers: vi.advanceTimersByTime })
  await screen.findByRole('button', { name: 'Zoom in' })
  await user.click(await screen.findByRole('button', { name: /^Today/ }))
  const today = within(await screen.findByRole('dialog', { name: 'Today' }))
  const button = await today.findByRole('button', { name: /Start my round/ })
  expect(button).toHaveTextContent('3 pots')
  await user.click(button)
  return { user, round: within(await screen.findByRole('region', { name: 'Morning round' })) }
}

const arrive = (potId: number) => act(() => bridge.emit('round-at', potId))
const head = (potId: number) => act(() => bridge.emit('round-next', potId))

test('Start my round closes Today and walks him to the nearest pot with a quest, asking its quests at its side', async () => {
  const answers = serveGarden()
  const { walks } = listen()
  const { user, round } = await startRound()

  expect(screen.queryByRole('dialog', { name: 'Today' })).not.toBeInTheDocument()
  expect(round.getByText('1 of 3')).toBeInTheDocument()
  expect(round.getByText('On to the next plant')).toBeInTheDocument()
  expect(walks).toEqual([[1, 2, 4]])
  head(2)
  expect(round.getByText('Tomato, Marigold')).toBeInTheDocument()
  expect(round.getByText('2 quests')).toBeInTheDocument()

  arrive(2)
  expect(round.getByRole('group', { name: 'Shelter the Tomato' })).toBeInTheDocument()
  expect(round.getByRole('group', { name: 'Look in on the Marigold' })).toBeInTheDocument()
  await user.click(await round.findByRole('button', { name: 'Sheltered it' }))
  await user.click(await round.findByRole('button', { name: 'Looks good' }))

  expect(await round.findByText('On to the next plant')).toBeInTheDocument()
  expect(round.getByText('2 of 3')).toBeInTheDocument()
  expect(walks).toEqual([[1, 2, 4], [1, 4]])
  expect(answers.mock.calls).toEqual([[3], [5]])
})

test('every answer of the round pays once, then a finish counts them and the view comes back', async () => {
  const answers = serveGarden({ ...demoAction, coins_earned: 0, message: 'Thanks.' })
  const { ends } = listen()
  const { user, round } = await startRound()

  arrive(1)
  await user.click(await round.findByRole('button', { name: 'Watered' }))
  await round.findByText('On to the next plant')
  arrive(2)
  await user.click(await round.findByRole('button', { name: 'Sheltered it' }))
  await user.click(await round.findByRole('button', { name: 'Looks good' }))
  await round.findByText('On to the next plant')
  arrive(4)
  await user.click(await round.findByRole('button', { name: 'Brought it out' }))

  expect(await settled(() => screen.getByText('All 3 looked after'))).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Morning round' })).not.toBeInTheDocument()
  expect(ends).toHaveBeenCalledOnce()
  expect(answers.mock.calls).toEqual([[1], [3], [5], [4]])
})

test('a pot can be passed by, and ending the round is free: the finish says the rest wait in Today', async () => {
  const answers = serveGarden({ ...demoAction, coins_earned: 0, message: 'Thanks.' })
  const { walks, ends } = listen()
  const { user, round } = await startRound()

  arrive(4)
  await user.click(await round.findByRole('button', { name: 'Not now, next plant' }))
  expect(walks).toEqual([[1, 2, 4], [1, 2]])
  arrive(1)
  await user.click(await round.findByRole('button', { name: 'Watered' }))
  await round.findByText('On to the next plant')
  await user.click(round.getByRole('button', { name: 'End round' }))

  expect(await settled(() => screen.getByText('1 of 3 looked after'))).toBeInTheDocument()
  expect(screen.getByText('The rest wait in Today.')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Morning round' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^Today/ })).toBeInTheDocument()
  expect(ends).toHaveBeenCalledOnce()
  expect(answers.mock.calls).toEqual([[1]])
})

test('a round with nothing answered, passed by or ended at once, still ends on a kind word', async () => {
  serveGarden()
  const { user, round } = await startRound()
  for (const potId of [1, 2, 4]) {
    arrive(potId)
    await user.click(await round.findByRole('button', { name: 'Not now, next plant' }))
  }
  expect(await settled(() => screen.getByText('Round ended'))).toBeInTheDocument()
  expect(screen.getByText('Everything waits in Today. No rush.')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Morning round' })).not.toBeInTheDocument()
})

test('ending the round before any stop still says so', async () => {
  serveGarden()
  const { user, round } = await startRound()
  await user.click(round.getByRole('button', { name: 'End round' }))
  expect(await settled(() => screen.getByText('Round ended'))).toBeInTheDocument()
})

test('each stop of the round is announced from one live region that outlasts them', async () => {
  serveGarden()
  const { round } = await startRound()
  const live = round.getByText('On to the next plant').closest('[aria-live]')

  arrive(2)

  expect(live).toBeInTheDocument()
  expect(live).toContainElement(round.getByRole('group', { name: 'Shelter the Tomato' }))
})

test('the finish is a button that closes it, inside a status region that was there before its words', async () => {
  serveGarden()
  const { user, round } = await startRound()
  await user.click(round.getByRole('button', { name: 'End round' }))

  const card = await settled(() => screen.getByRole('button', { name: /Round ended/ }))
  expect(card.closest('[role="status"]')).not.toBeNull()
  await user.click(card)
  await pass(1000)
  expect(screen.queryByText('Round ended')).not.toBeInTheDocument()
})
