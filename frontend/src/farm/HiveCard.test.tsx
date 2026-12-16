import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { Hive } from '../api/types'
import { demoFarm, server } from '../test/handlers'
import { Collection } from './Collection'
import { hivePlaced } from './HiveCard'

vi.mock('../components/sound', () => ({ play: vi.fn() }))

const HIVE: Hive = {
  honey: 2.4,
  holds: 12,
  jars: 0,
  blooms: 3,
  daily: 0.3,
  flying_today: true,
  flight_f: 54,
  source: 'https://extension.umaine.edu/ipm/?p=15134',
}

const placing = (x: number | null) => ({ ...demoFarm, decorations: [{ id: 1, item_key: 'beehive', x, y: x, turns: 0 }] })

const shed = (x: number | null) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Collection farm={placing(x)} now="summer" />
    </QueryClientProvider>,
  )

test('only a placed hive is shown', () => {
  expect(hivePlaced(placing(null))).toBe(false)
  expect(hivePlaced(placing(4))).toBe(true)
  shed(null)

  expect(screen.queryByRole('region', { name: 'Beehive' })).not.toBeInTheDocument()
})

test('the hive says whether the bees are out, how full it is, and cites its source', async () => {
  server.use(http.get('/api/farm/hive', () => HttpResponse.json(HIVE)))
  shed(4)

  expect(await screen.findByText('The bees are out today. 3 plants in bloom for them.')).toBeInTheDocument()
  expect(screen.getByText('2.4 of 12 jars')).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'Honey in the hive' })).toHaveAttribute('aria-valuenow', '2.4')
  expect(screen.getByRole('link', { name: 'University of Maine Extension' })).toHaveAttribute('href', HIVE.source)
})

test('collecting takes the whole jars and leaves the rest to keep filling', async () => {
  const collected = vi.fn()
  server.use(
    http.get('/api/farm/hive', () => HttpResponse.json(HIVE)),
    http.post('/api/farm/hive/collect', () => {
      collected()
      return HttpResponse.json({ ...HIVE, honey: 0.4, jars: 2, taken: 2 })
    }),
  )
  shed(4)

  await userEvent.click(await screen.findByRole('button', { name: 'Collect honey' }))

  expect(await screen.findByText('0.4 of 12 jars')).toBeInTheDocument()
  expect(screen.getByText('2 jars taken so far')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Collect honey' })).toBeDisabled()
  expect(collected).toHaveBeenCalledOnce()
})

test('a hive under a jar cannot be collected yet, and a quiet day says the bees are in', async () => {
  server.use(http.get('/api/farm/hive', () => HttpResponse.json({ ...HIVE, honey: 0.6, blooms: 0, flying_today: false })))
  shed(4)

  expect(await screen.findByText('The bees are keeping in today. Nothing of yours is in bloom yet.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Collect honey' })).toBeDisabled()
})
