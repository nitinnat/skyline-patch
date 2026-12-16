import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import { useToday } from '../api/queries'
import type { HistoryEntry, TodayOut } from '../api/types'
import { ago, lastFed } from '../labels'
import { demoToday, server } from '../test/handlers'
import { Feeding } from './Feeding'
import { History } from './History'

const onToast = vi.fn()
afterEach(() => onToast.mockClear())

const [pot] = demoToday.areas[0].pots

function TodaysFeeding() {
  const today = useToday().data
  const fed = today?.areas[0].pots[0]
  return today && fed ? <Feeding pot={fed} day={today.day} onToast={onToast} /> : null
}

function serveFeeds() {
  const served: { today: TodayOut } = { today: demoToday }
  const sent = vi.fn()
  server.use(
    http.get('/api/today', () => HttpResponse.json(served.today)),
    http.post<{ id: string }, { on?: string }>('/api/pots/:id/fed', async ({ params, request }) => {
      const body = await request.json()
      sent(params.id, body)
      const on = body.on ?? served.today.day
      served.today = {
        ...served.today,
        areas: [{ ...served.today.areas[0], pots: [{ ...pot, last_fed_on: on }, ...served.today.areas[0].pots.slice(1)] }],
      }
      return HttpResponse.json(
        { log_id: 51, can_undo: true, message: body.on ? 'Logged as fed yesterday.' : 'Logged as fed today.' },
        { status: 201 },
      )
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <TodaysFeeding />
    </QueryClientProvider>,
  )
  return sent
}

test('Fed logs a feed for today, offers its undo and shows the new last feed', async () => {
  const sent = serveFeeds()
  const feeding = within(await screen.findByRole('region', { name: 'Feeding' }))
  expect(feeding.getByText('No feed logged yet')).toBeInTheDocument()

  await userEvent.click(feeding.getByRole('button', { name: 'Fed' }))

  expect(await feeding.findByText('Last fed today')).toBeInTheDocument()
  expect(sent).toHaveBeenCalledExactlyOnceWith(String(pot.id), {})
  expect(onToast).toHaveBeenCalledExactlyOnceWith('Logged as fed today.', undefined, {
    logIds: [51],
    potIds: [pot.id],
    care: 'fed',
  })
})

test('a feed on an earlier day goes through the same picker watering uses', async () => {
  const sent = serveFeeds()
  const feeding = within(await screen.findByRole('region', { name: 'Feeding' }))

  await userEvent.click(feeding.getByRole('button', { name: 'Fed on an earlier day?' }))
  await userEvent.click(within(feeding.getByRole('list', { name: 'Fed on' })).getByRole('button', { name: 'Fed yesterday' }))

  expect(await feeding.findByText('Last fed yesterday')).toBeInTheDocument()
  expect(sent).toHaveBeenCalledExactlyOnceWith(String(pot.id), { on: '2026-06-14' })
})

test.each([
  [null, 'No feed logged yet'],
  ['2026-06-15', 'Last fed today'],
  ['2026-06-05', 'Last fed 10 days ago'],
  ['2026-05-25', 'Last fed 3 weeks ago'],
  ['2026-02-15', 'Last fed 4 months ago'],
])('a last feed on %s reads "%s"', (on, words) => {
  expect(lastFed(on, '2026-06-15')).toBe(words)
})

test('the days since a feed read the way the tip says them', () => {
  expect([0, 1, 13, 14, 59, 90].map(ago)).toEqual([
    'today',
    'yesterday',
    '13 days ago',
    '2 weeks ago',
    '8 weeks ago',
    '3 months ago',
  ])
})

const fed: HistoryEntry = {
  id: 51,
  action: 'fed',
  note: null,
  photo_url: null,
  plant_name: 'basil',
  count: null,
  countable: false,
  created_at: '2026-01-19T15:00:00Z',
  can_undo: true,
}

test('a feed reads as a feed in History, and its undo takes it off', async () => {
  const served = { entries: [fed] }
  const undone = vi.fn()
  server.use(
    http.get('/api/pots/1/history', () => HttpResponse.json(served.entries)),
    http.post('/api/answers/undo', async ({ request }) => {
      undone(await request.json())
      served.entries = []
      return HttpResponse.json({ log_ids: [51], message: 'Undone.' })
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <History potId={1} day="2026-01-19" timezone="UTC" onToast={onToast} />
    </QueryClientProvider>,
  )
  const [row] = await screen.findAllByRole('listitem')
  expect(row).toHaveTextContent(/^FedbasilToday/)

  await userEvent.click(within(row).getByRole('button', { name: 'Undo Fed' }))

  expect(await screen.findByText('Nothing logged for this pot yet.')).toBeInTheDocument()
  expect(undone).toHaveBeenCalledExactlyOnceWith({ log_ids: [51] })
  expect(onToast).toHaveBeenCalledExactlyOnceWith('Undone.')
})
