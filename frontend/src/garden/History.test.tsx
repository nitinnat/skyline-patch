import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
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
  created_at: `2026-01-${String(id).padStart(2, '0')}T15:00:00Z`,
})

function serveHistory(ids: number[]) {
  const served = { ids }
  server.use(http.get('/api/pots/1/history', () => HttpResponse.json(served.ids.map(entry))))
  const client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <History potId={1} day="2026-01-20" timezone="UTC" fold={2} />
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
