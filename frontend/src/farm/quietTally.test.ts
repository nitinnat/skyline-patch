import { renderHook } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { VisitorCount } from '../api/types'
import { server } from '../test/handlers'
import { bridge } from './bridge'
import { beginCount, COUNT_MS, endCount, settleCount, tallied, useQuietCount } from './quietTally'

const STARTED: VisitorCount = { id: 4, counted_on: '2026-01-15', seconds: 0, tally: {} }
const current = () => renderHook(useQuietCount).result.current

let saved: unknown[]
beforeEach(() => {
  saved = []
  server.use(
    http.put<{ id: string }, Pick<VisitorCount, 'tally'>>('/api/farm/counts/:id', async ({ params, request }) => {
      const { tally } = await request.json()
      saved.push({ id: params.id, tally })
      return HttpResponse.json({ ...STARTED, tally })
    }),
  )
})

afterEach(() => {
  endCount()
  settleCount()
  vi.useRealTimers()
})

test('every visitor walked up to while counting is tallied and saved as it is counted', async () => {
  bridge.emit('visitor-near', 'blue_jay')
  beginCount(STARTED)
  bridge.emit('visitor-near', 'blue_jay')
  bridge.emit('visitor-near', 'american_robin')
  bridge.emit('visitor-near', 'blue_jay')

  expect(current()).toMatchObject({ mode: 'counting', tally: { blue_jay: 2, american_robin: 1 } })
  await vi.waitFor(() => expect(saved).toHaveLength(3))
  expect(saved.at(-1)).toEqual({ id: '4', tally: { blue_jay: 2, american_robin: 1 } })
})

test('stopping early keeps what was counted, and nothing more is tallied', async () => {
  beginCount(STARTED)
  bridge.emit('visitor-near', 'monarch')
  endCount()
  bridge.emit('visitor-near', 'monarch')

  const kept = current()
  expect(kept).toMatchObject({ mode: 'kept', tally: { monarch: 1 } })
  if (kept.mode === 'kept') await kept.saved
  expect(saved.at(-1)).toEqual({ id: '4', tally: { monarch: 1 } })
  settleCount()
  expect(current()).toEqual({ mode: 'idle' })
})

test('a count ends by itself after ten real minutes', () => {
  vi.useFakeTimers()
  beginCount(STARTED)
  vi.advanceTimersByTime(COUNT_MS - 1)
  expect(current().mode).toBe('counting')
  vi.advanceTimersByTime(1)
  expect(current().mode).toBe('kept')
})

test('a tally adds up every visitor of every kind', () => {
  expect(tallied({ blue_jay: 2, monarch: 3 })).toBe(5)
  expect(tallied({})).toBe(0)
})

test('beginning a count tells the farm, so visitors already beside him are counted', () => {
  const began = vi.fn()
  const off = bridge.on('count-began', began)
  beginCount(STARTED)
  off()

  expect(began).toHaveBeenCalledOnce()
})
