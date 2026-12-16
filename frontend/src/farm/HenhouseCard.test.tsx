import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { Coop } from '../api/types'
import { demoFarm, server } from '../test/handlers'
import { Collection } from './Collection'
import { henhousePlaced, hoursAndMinutes, lightTurn } from './HenhouseCard'

vi.mock('../components/sound', () => ({ play: vi.fn() }))

const COOP: Coop = {
  eggs: 5.6,
  holds: 12,
  collected: 0,
  hens: 4,
  daylight: 9.55,
  daily: 2.52,
  steady_hours: 14,
  source: 'https://poultry.extension.org/articles/poultry-management/raising-chickens-for-egg-production/',
}

const placing = (x: number | null) => ({ ...demoFarm, decorations: [{ id: 1, item_key: 'henhouse', x, y: x, turns: 0, lit: true }] })

const shed = (x: number | null) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Collection farm={placing(x)} now="winter" />
    </QueryClientProvider>,
  )

test('only a placed henhouse is shown', () => {
  expect(henhousePlaced(placing(null))).toBe(false)
  expect(henhousePlaced(placing(4))).toBe(true)
  shed(null)

  expect(screen.queryByRole('region', { name: 'Henhouse' })).not.toBeInTheDocument()
})

test('the light turns to full lay in spring and slows again in late summer at 40 degrees north, and never at the equator', () => {
  expect(lightTurn(40, new Date('2026-01-15T12:00:00Z'), 14)).toEqual({ on: new Date('2026-05-04T12:00:00Z'), steady: true })
  expect(lightTurn(40, new Date('2026-06-21T12:00:00Z'), 14)).toEqual({ on: new Date('2026-08-09T12:00:00Z'), steady: false })
  expect(lightTurn(0, new Date('2026-06-21T12:00:00Z'), 14)).toBeNull()
  expect(hoursAndMinutes(9.55)).toBe('9 h 33 m')
})

test('the henhouse says how long the day is, what it means for laying, and cites its source', async () => {
  server.use(http.get('/api/farm/henhouse', () => HttpResponse.json(COOP)))
  shed(4)

  expect(await screen.findByText(/^9 h 33 m of daylight today, so the 4 hens lay about 2.5 eggs a day\./)).toBeInTheDocument()
  expect(screen.getByText('5 of 12')).toBeInTheDocument()
  expect(screen.getByRole('meter', { name: 'Eggs in the nest boxes' })).toHaveAttribute('aria-valuenow', '5.6')
  expect(screen.getByRole('link', { name: 'Extension Foundation' })).toHaveAttribute('href', COOP.source)
})

test('collecting takes the whole eggs to the larder and leaves the part-laid one', async () => {
  const collected = vi.fn()
  server.use(
    http.get('/api/farm/henhouse', () => HttpResponse.json({ ...COOP, daylight: 14.5, daily: 3.69 })),
    http.post('/api/farm/henhouse/collect', () => {
      collected()
      return HttpResponse.json({ ...COOP, daylight: 14.5, daily: 3.69, eggs: 0.6, collected: 5, taken: 5 })
    }),
  )
  shed(4)
  expect(await screen.findByText(/so the 4 hens are in full lay\./)).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Collect eggs' }))

  expect(collected).toHaveBeenCalledOnce()
  expect(await screen.findByText('5 eggs to the larder so far')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Collect eggs' })).toBeDisabled()
})
