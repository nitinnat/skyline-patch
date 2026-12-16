import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import type { HistoryEntry } from '../api/types'
import { keys } from '../api/queries'
import { server } from '../test/handlers'
import { History } from './History'

const entry = (id: number): HistoryEntry => ({
  id,
  action: 'watered',
  note: `Entry ${id}`,
  photo_url: null,
  plant_name: null,
  count: null,
  countable: false,
  created_at: `2026-01-${String(id).padStart(2, '0')}T15:00:00Z`,
  can_undo: false,
})

const onToast = vi.fn()
afterEach(() => onToast.mockClear())

function serveHistory(ids: number[]) {
  const served = { ids }
  server.use(http.get('/api/pots/1/history', () => HttpResponse.json(served.ids.map(entry))))
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <History potId={1} day="2026-01-20" timezone="UTC" fold={2} onToast={onToast} />
    </QueryClientProvider>,
  )
  const refetch = async (next: number[]) => {
    served.ids = next
    await act(() => client.invalidateQueries({ queryKey: keys.history(1) }))
  }
  return { refetch }
}

const items = () => within(screen.getByRole('list', { name: 'History' })).queryAllByRole('listitem')
const fading = () => items().filter((item) => item.className.includes('fade-in')).map((item) => item.textContent?.match(/Entry \d+/)?.[0])

test('the disclosure counts the entries it would reveal', async () => {
  serveHistory([10, 9, 8, 7, 6, 5, 4, 3, 2, 1])

  expect(await screen.findByRole('button', { name: 'Show 8 more' })).toHaveAttribute('aria-expanded', 'false')
})

test('only the entries a press revealed fade in; one a new entry pushes past the fold does not', async () => {
  const { refetch } = serveHistory([5, 4, 3])
  await userEvent.click(await screen.findByRole('button', { name: 'Show 1 more' }))
  expect(fading()).toEqual(['Entry 3'])

  await refetch([6, 5, 4, 3])

  await waitFor(() => expect(items()).toHaveLength(4))
  expect(fading()).toEqual(['Entry 3'])
})

test('a list that drops to two while open closes, keeps focus in the section, and does not reopen by itself', async () => {
  const { refetch } = serveHistory([5, 4, 3])
  const user = userEvent.setup()
  await user.click(await screen.findByRole('button', { name: 'Show 1 more' }))
  expect(screen.getByRole('button', { name: 'Show fewer' })).toHaveFocus()

  await refetch([5, 4])
  await waitFor(() => expect(screen.queryByRole('button', { name: /^Show / })).toBeNull())
  expect(screen.getByRole('heading', { name: 'History' })).toHaveFocus()

  await refetch([6, 5, 4])
  await waitFor(() => expect(screen.getByRole('button', { name: 'Show 1 more' })).toHaveAttribute('aria-expanded', 'false'))
  expect(items()).toHaveLength(2)
})

function serveUndoable() {
  const served = { entries: [{ ...entry(19), can_undo: true }, entry(18)] }
  const undone = vi.fn()
  server.use(
    http.get('/api/pots/1/history', () => HttpResponse.json(served.entries)),
    http.post('/api/answers/undo', async ({ request }) => {
      undone(await request.json())
      served.entries = [entry(18)]
      return HttpResponse.json({ log_ids: [19], message: 'Undone. The quest is open again.' })
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <History potId={1} day="2026-01-19" timezone="UTC" onToast={onToast} />
    </QueryClientProvider>,
  )
  return undone
}

test('only an entry that can still be undone offers Undo, named for what it takes back', async () => {
  serveUndoable()

  const [latest, older] = await screen.findAllByRole('listitem')

  expect(within(latest).getByRole('button', { name: 'Undo Watered' })).toHaveTextContent('Undo')
  expect(within(older).queryByRole('button')).not.toBeInTheDocument()
})

test('Undo on an entry sends that entry once, says so and takes it off the list', async () => {
  const undone = serveUndoable()

  await userEvent.click(await screen.findByRole('button', { name: 'Undo Watered' }))

  await waitFor(() => expect(items()).toHaveLength(1))
  expect(undone).toHaveBeenCalledExactlyOnceWith({ log_ids: [19] })
  expect(onToast).toHaveBeenCalledExactlyOnceWith('Undone. The quest is open again.')
})

test('an undo the garden refuses shows its reason above the list', async () => {
  serveUndoable()
  server.use(
    http.post('/api/answers/undo', () =>
      HttpResponse.json({ detail: 'A later entry for this pot replaced it, so it can no longer be undone.' }, { status: 409 }),
    ),
  )

  await userEvent.click(await screen.findByRole('button', { name: 'Undo Watered' }))

  expect(await screen.findByRole('alert')).toHaveTextContent('A later entry for this pot replaced it')
})

test('a pick of fruit says how many from the History, and the amount can be changed or cleared', async () => {
  const picked: HistoryEntry = { ...entry(3), action: 'picked', note: null, plant_name: 'Okra', countable: true }
  const leafy: HistoryEntry = { ...entry(2), action: 'picked', note: null, plant_name: 'Basil' }
  const served = { count: null as number | null }
  const sent = vi.fn()
  server.use(
    http.get('/api/pots/1/history', () => HttpResponse.json([{ ...picked, count: served.count }, leafy])),
    http.patch<{ logId: string }, { count: number | null }>('/api/picked/:logId', async ({ params, request }) => {
      const { count } = await request.json()
      sent(params.logId, count)
      served.count = count
      return new HttpResponse(null, { status: 204 })
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <History potId={1} day="2026-01-20" timezone="UTC" onToast={onToast} />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()

  expect(await screen.findAllByRole('button', { name: 'Say how many' })).toHaveLength(1)
  await user.click(screen.getByRole('button', { name: 'Say how many' }))
  await user.type(screen.getByRole('textbox', { name: 'How many did you pick?' }), '{Backspace}12')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  expect(await screen.findByText('12 picked')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Change' }))
  expect(screen.getByRole('textbox', { name: 'How many did you pick?' })).toHaveValue('12')
  await user.click(screen.getByRole('button', { name: 'Clear' }))
  expect(await screen.findByRole('button', { name: 'Say how many' })).toBeInTheDocument()
  expect(screen.queryByText(/picked$/)).not.toBeInTheDocument()
  expect(sent.mock.calls).toEqual([['3', 12], ['3', null]])
})

test('a pick made today is undone from the History like an answer, and the harvest counts read again', async () => {
  const picked: HistoryEntry = { ...entry(3), action: 'picked', note: null, plant_name: 'Okra', countable: true, can_undo: true }
  const served = { entries: [picked] }
  const undone = vi.fn()
  server.use(
    http.get('/api/pots/1/history', () => HttpResponse.json(served.entries)),
    http.post('/api/answers/undo', async ({ request }) => {
      undone(await request.json())
      served.entries = []
      return HttpResponse.json({ log_ids: [3], message: 'Undone.' })
    }),
  )
  const client = new QueryClient()
  const invalidated = vi.spyOn(client, 'invalidateQueries')
  render(
    <QueryClientProvider client={client}>
      <History potId={1} day="2026-01-03" timezone="UTC" onToast={onToast} />
    </QueryClientProvider>,
  )

  expect(await screen.findByRole('button', { name: 'Say how many' })).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Undo Harvested' }))

  await waitFor(() => expect(items()).toHaveLength(0))
  expect(undone).toHaveBeenCalledExactlyOnceWith({ log_ids: [3] })
  expect(invalidated).toHaveBeenCalledWith({ queryKey: keys.harvests })
})
