import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { Hive, HoneyVariety } from '../api/types'
import { demoFarm, server } from '../test/handlers'
import { Collection } from './Collection'
import { hivePlaced } from './HiveCard'

vi.mock('../components/sound', () => ({ play: vi.fn() }))

const CITRUS: HoneyVariety = {
  key: 'citrus_blossom',
  name: 'Citrus blossom honey',
  note: 'Honey mostly from citrus flowers is sold as orange blossom honey.',
  source: 'https://honey.com/about-honey/honey-varietals',
}

const HIVE: Hive = {
  honey: 2.4,
  holds: 12,
  jars: 0,
  blooms: 3,
  daily: 0.3,
  flying_today: true,
  flight_f: 54,
  source: 'https://extension.umaine.edu/ipm/?p=15134',
  blend: { citrus_blossom: 1.6, herb: 0.8 },
  variety: CITRUS,
}

const placing = (x: number | null) => ({ ...demoFarm, decorations: [{ id: 1, item_key: 'beehive', x, y: x, turns: 0, lit: true }] })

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
      return HttpResponse.json({ ...HIVE, honey: 0.4, jars: 2, blend: { citrus_blossom: 0.27, herb: 0.13 }, taken: 2, taken_variety: CITRUS })
    }),
  )
  shed(4)

  await userEvent.click(await screen.findByRole('button', { name: 'Collect honey' }))

  expect(await screen.findByText('0.4 of 12 jars')).toBeInTheDocument()
  expect(screen.getByText('2 jars of citrus blossom honey to the larder')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Collect honey' })).toBeDisabled()
  expect(collected).toHaveBeenCalledOnce()
})

test('a hive under a jar cannot be collected yet, and a quiet day says the bees are in', async () => {
  server.use(http.get('/api/farm/hive', () => HttpResponse.json({ ...HIVE, honey: 0.6, blooms: 0, flying_today: false })))
  shed(4)

  expect(await screen.findByText('The bees are keeping in today. Nothing of yours is in bloom yet.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Collect honey' })).toBeDisabled()
})

test('the honey in the hive is named for its blooms, banded by variety, and its note cites a source', async () => {
  server.use(http.get('/api/farm/hive', () => HttpResponse.json({ ...HIVE, honey: 6, blend: { citrus_blossom: 3, herb: 1.5 } })))
  shed(4)

  expect(await screen.findByText('Citrus blossom honey in the hive')).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'honey.com' })).toHaveAttribute('href', CITRUS.source)
  const bands = screen.getByRole('meter', { name: 'Honey in the hive' }).querySelectorAll<HTMLElement>('[data-variety]')
  expect([...bands].map((band) => [band.dataset.variety, band.style.width])).toEqual([
    ['citrus_blossom', '25%'],
    ['herb', '12.5%'],
    ['wildflower', '12.5%'],
  ])
})
