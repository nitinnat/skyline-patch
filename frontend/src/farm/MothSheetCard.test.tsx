import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { MothSheet, NightHour } from '../api/types'
import { demoFarm, server } from '../test/handlers'
import { catchOf, nightsOf } from '../world/mothSheet'
import { MothSheetCard, mothSheetPlaced } from './MothSheetCard'

const hours = (date: string, next: string, warmth: number): NightHour[] =>
  [...[15, 16, 17, 18, 19, 20, 21, 22, 23].map((hour) => `${date}T${hour}`), ...['00', '01', '02', '03', '04', '05', '06', '07', '08'].map((hour) => `${next}T${hour}`)].map(
    (key) => ({ at: `${key}:00:00`, temp_f: warmth, gust_mph: 4 }),
  )
const SHEET: MothSheet = { since: '2026-07-10', hours: [...hours('2026-07-10', '2026-07-11', 58), ...hours('2026-07-11', '2026-07-12', 76)] }
const PLACE = { latitude: 40, longitude: -100, timezone: 'America/Chicago' }
const NOW = new Date('2026-07-12T14:00:00Z')

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  server.use(http.get('/api/farm/moth-sheet', () => HttpResponse.json(SHEET)))
})
afterEach(() => vi.useRealTimers())

const show = (met: string[] | undefined, onMet = vi.fn()) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MothSheetCard met={met} onMet={onMet} />
    </QueryClientProvider>,
  )

test('only a placed sheet is out', () => {
  const placing = (x: number | null) => ({ ...demoFarm, decorations: [{ id: 1, item_key: 'moth_sheet', x, y: x, turns: 0, lit: true }] })
  expect(mothSheetPlaced(placing(null))).toBe(false)
  expect(mothSheetPlaced(placing(3))).toBe(true)
})

test("the card shows last night's catch with its weather, the night before in a line, labels the catch as the game's and cites it", async () => {
  const [last, before] = nightsOf(SHEET.hours, PLACE, SHEET.since, NOW)
  const caught = catchOf(last)
  const many = caught.reduce((sum, { count }) => sum + count, 0)
  show([])

  expect(await screen.findByRole('heading', { name: `Jul 11: ${many} moth${many === 1 ? '' : 's'}` })).toBeInTheDocument()
  expect(screen.getByText(/^76°F at dusk, 76°F at midnight, gusts to 4 mph, the moon \d+% lit$/)).toBeInTheDocument()
  for (const { visitor, count } of caught) expect(screen.getByText(visitor.name).closest('li')).toHaveTextContent(`×${count}`)
  const earlier = within(screen.getByRole('list', { name: 'Nights before' }))
  expect(earlier.getByText('Jul 10')).toBeInTheDocument()
  expect(earlier.getAllByRole('listitem')).toHaveLength(1)
  expect(before.date).toBe('2026-07-10')
  expect(screen.getByText(/The catch is the game's, drawn from each night's real weather/)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Yela and Holyoak, 1997' })).toHaveAttribute('href', 'https://doi.org/10.1093/ee/26.6.1283')
})

test('the moths caught are met in the guide once the sightings are known, and those already met are not met again', async () => {
  const [last] = nightsOf(SHEET.hours, PLACE, SHEET.since, NOW)
  const [first, ...rest] = catchOf(last).map(({ visitor }) => visitor.key)
  const onMet = vi.fn()
  const { rerender } = show(undefined, onMet)
  await screen.findByRole('heading', { name: /^Jul 11/ })
  expect(onMet).not.toHaveBeenCalled()

  rerender(
    <QueryClientProvider client={new QueryClient()}>
      <MothSheetCard met={[first]} onMet={onMet} />
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { name: /^Jul 11/ })
  expect(onMet.mock.calls.map(([key]) => key)).not.toContain(first)
  expect(onMet.mock.calls.map(([key]) => key)).toEqual(expect.arrayContaining(rest))
})

test('a sheet put out today says when to look', async () => {
  server.use(http.get('/api/farm/moth-sheet', () => HttpResponse.json({ since: '2026-07-12', hours: [] })))
  show([])

  expect(await screen.findByRole('heading', { name: 'Out from tonight' })).toBeInTheDocument()
  expect(screen.getByText('The light comes on at dusk. Look in the morning to see what came.')).toBeInTheDocument()
})
