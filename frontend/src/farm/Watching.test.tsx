import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import { keys } from '../api/queries'
import type { Sketch } from '../api/types'
import { server } from '../test/handlers'
import { bridge } from './bridge'
import { Watching } from './Watching'

vi.mock('../world/portraits', () => ({ sketchPlate: async () => 'data:image/png;base64,BB' }))

const offs: (() => void)[] = []
afterEach(() => offs.splice(0).forEach((off) => off()))

const watching = (sketches: Sketch[] = []) => {
  const client = new QueryClient()
  client.setQueryData(keys.sketches, sketches)
  server.use(http.get('/api/farm/sketches', () => HttpResponse.json(sketches)))
  const show = vi.fn()
  render(
    <QueryClientProvider client={client}>
      <Watching show={show} />
    </QueryClientProvider>,
  )
  return { client, show }
}

test('a right-click or long press on a visitor offers Watch, which sends him to watch it', async () => {
  const watch = vi.fn()
  offs.push(bridge.on('watch-visitor', watch))
  const user = userEvent.setup()
  watching()

  act(() => bridge.emit('visitor-menu', { slot: 4, key: 'american_robin', x: 200, y: 300 }))
  expect(screen.getByRole('menu', { name: 'American robin' })).toBeInTheDocument()
  await user.click(screen.getByRole('menuitem', { name: 'Watch' }))

  expect(watch).toHaveBeenCalledExactlyOnceWith(4)
  expect(screen.queryByRole('menu')).not.toBeInTheDocument()
})

test('each new act is kept on the server and shown as a sketch, and the scene learns the book', async () => {
  const sent: unknown[] = []
  server.use(
    http.post('/api/farm/sketches', async ({ request }) => {
      const body = await request.json()
      sent.push(body)
      return HttpResponse.json({ ...Object(body), seen_at: '2026-01-15T18:00:00Z', temp_f: null, precip_in: null }, { status: 201 })
    }),
  )
  const book = vi.fn()
  offs.push(bridge.on('set-sketched', book))
  const { client } = watching([{ visitor_key: 'american_robin', act: 'ground', seen_at: '2026-01-14T18:00:00Z', temp_f: null, precip_in: null }])
  expect(book).toHaveBeenLastCalledWith(['american_robin:ground'])
  await vi.waitFor(() => expect(client.isFetching()).toBe(0))

  act(() => bridge.emit('sketched', { key: 'american_robin', act: 'perched' }))

  expect(screen.getByRole('status')).toHaveTextContent('American robinSketched: perched')
  await vi.waitFor(() => expect(sent).toEqual([{ visitor_key: 'american_robin', act: 'perched' }]))
  await vi.waitFor(() => expect(client.getQueryData<Sketch[]>(keys.sketches)).toHaveLength(2))
  expect(book).toHaveBeenLastCalledWith(['american_robin:ground', 'american_robin:perched'])
})

test('a visitor he cannot get near is said so, and leaving hides the ring without a word', () => {
  const { show } = watching()

  act(() => bridge.emit('watch-ended', 'left'))
  expect(show).not.toHaveBeenCalled()
  act(() => bridge.emit('watch-ended', 'unreachable'))
  expect(show).toHaveBeenCalledExactlyOnceWith("He can't get near enough to watch it from here.")
})
