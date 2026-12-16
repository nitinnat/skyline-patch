import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { delay, HttpResponse, http } from 'msw'
import { expect, test } from 'vitest'
import type { Brood } from '../api/types'
import { server } from '../test/handlers'
import { bridge } from './bridge'
import { useBroodKeeper } from './useBroodKeeper'

function Keeper() {
  useBroodKeeper()
  return null
}

test('a butterfly laying on a plant without its brood leaves eggs there, once, even before the first lay lands, and a visitor without a brood leaves none', async () => {
  const laid: unknown[] = []
  const held: Brood[] = []
  server.use(
    http.get('/api/farm/broods', () => HttpResponse.json(held)),
    http.post<never, { kind: string; plant_id: number }>('/api/farm/broods', async ({ request }) => {
      const body = await request.json()
      laid.push(body)
      held.push({ id: 1, kind: body.kind, plant_id: body.plant_id, pot_id: 1, laid_on: '2026-07-01', phase: 'egg', emerged_on: null })
      await delay(60)
      return HttpResponse.json(held)
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Keeper />
    </QueryClientProvider>,
  )
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

  act(() => bridge.emit('visitor-laid', { key: 'luna_moth', plant: 'Birch', plantId: 2 }))
  act(() => bridge.emit('visitor-laid', { key: 'cabbage_white', plant: 'Kale', plantId: 1 }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))
  act(() => bridge.emit('visitor-laid', { key: 'cabbage_white', plant: 'Kale', plantId: 1 }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)))

  expect(laid).toEqual([{ kind: 'cabbage_white', plant_id: 1 }])
})
