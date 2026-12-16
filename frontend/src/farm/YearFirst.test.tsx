import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, renderHook, screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import type { DueFirst } from '../api/types'
import { demoFirsts, server } from '../test/handlers'
import { bridge } from './bridge'
import { type Moment, rewardsReducer } from './rewards'
import { firstLine, useYearFirsts, YearFirstMoment } from './YearFirst'

const FROST: DueFirst = { kind: 'frost', year: 2025, on: '2026-01-12', name: null }
const HARVEST: DueFirst = { kind: 'harvest', year: 2026, on: '2026-01-14', name: 'basil' }

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
)

function serve(due: DueFirst[], refused: string[] = []) {
  const marked: unknown[] = []
  server.use(
    http.get('/api/firsts', () => HttpResponse.json({ ...demoFirsts, due })),
    http.post('/api/firsts/seen', async ({ request }) => {
      const body = (await request.json()) as { kind: string }
      marked.push(body)
      return new HttpResponse(null, { status: refused.includes(body.kind) ? 409 : 204 })
    }),
  )
  return marked
}

test('each first is named for what it is, the flower and harvest with the plant and the year', () => {
  expect(firstLine(FROST)).toBe('First frost of the season')
  expect(firstLine({ ...FROST, kind: 'snow' })).toBe('First snow of the season')
  expect(firstLine(HARVEST)).toBe('First harvest of 2026: Basil')
  expect(firstLine({ ...HARVEST, kind: 'flower', name: 'sweet pea' })).toBe('First flower of 2026: Sweet pea')
})

test('each due first is marked once, and plays only after the server remembers it', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  const marked = serve([FROST, HARVEST], ['harvest'])
  const add = vi.fn()
  const { rerender } = renderHook(({ ready }) => useYearFirsts(ready, add), { wrapper, initialProps: { ready: false } })
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(marked).toEqual([])

  rerender({ ready: true })
  await waitFor(() => expect(marked).toHaveLength(2))
  await waitFor(() => expect(add).toHaveBeenCalledTimes(1))
  rerender({ ready: true })
  await new Promise((resolve) => setTimeout(resolve, 50))

  expect(marked).toHaveLength(2)
  expect(marked).toEqual(expect.arrayContaining([{ kind: 'frost', year: 2025 }, { kind: 'harvest', year: 2026 }]))
  expect(add).toHaveBeenCalledWith({ kind: 'first', first: FROST })
})

test('nothing is marked or played when no first is due', async () => {
  const marked = serve([])
  const add = vi.fn()
  renderHook(() => useYearFirsts(true, add), { wrapper })
  await new Promise((resolve) => setTimeout(resolve, 100))

  expect(marked).toEqual([])
  expect(add).not.toHaveBeenCalled()
})

test('a first waits behind the season turn in the reward queue', () => {
  const moments: Moment[] = [{ kind: 'first', first: FROST }, { kind: 'season', season: 'winter' }]
  const visiting: Moment[] = [{ kind: 'visit' }]
  const queue = moments.reduce((queued, moment) => rewardsReducer(queued, { type: 'add', moment }), visiting)

  expect(queue.map(({ kind }) => kind)).toEqual(['visit', 'season', 'first'])
})

test('the moment names the first and sends a picture of the farm to the Album', async () => {
  vi.useFakeTimers()
  const shot = document.createElement('canvas')
  const off = bridge.on('snap-postcard', (take) => take(shot))
  const onSnap = vi.fn()
  render(<YearFirstMoment first={FROST} onSnap={onSnap} onDone={() => {}} />)

  expect(screen.getByRole('status')).toHaveTextContent('First frost of the season')
  expect(screen.getByRole('status')).toHaveTextContent('A postcard for your Album')
  act(() => vi.advanceTimersByTime(1500))

  expect(onSnap).toHaveBeenCalledWith(shot, 'First frost of the season')
  off()
})
