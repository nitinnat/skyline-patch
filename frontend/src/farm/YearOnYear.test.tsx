import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { expect, test } from 'vitest'
import type { Comparison, Memory } from '../api/types'
import { server } from '../test/handlers'
import { OnThisDay } from './OnThisDay'
import { comparisonText, YearOnYearLines } from './YearOnYear'

const line = (over: Partial<Comparison>): Comparison => ({ kind: 'first_harvest', change: 0, name: 'Tomato', on: '2026-07-11', ...over })

const wrap = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)

function serve(lines: Comparison[], toDate: string | null = null) {
  server.use(http.get('/api/year-on-year/:year', ({ params }) => HttpResponse.json({ year: Number(params.year), to_date: toDate, lines })))
}

test('firsts read earlier, later or the same day, without a judgement word', () => {
  expect(comparisonText(line({ change: -9 }), null)).toBe('First Tomato picked 9 days earlier than last year')
  expect(comparisonText(line({ change: 1, kind: 'first_flower', name: 'Basil' }), null)).toBe('First Basil flower 1 day later than last year')
  expect(comparisonText(line({ change: 0 }), null)).toBe('First Tomato picked on the same day as last year')
  expect(comparisonText(line({ kind: 'first_frost', name: null, change: 5 }), null)).toBe(
    "The autumn's first frost came 5 days later than last year",
  )
})

test('harvest totals read more, fewer or as many, and to the same day while the year is under way', () => {
  const harvests = (change: number) => line({ kind: 'harvests', name: null, on: null, change })
  expect(comparisonText(harvests(12), null)).toBe('12 more harvests than last year')
  expect(comparisonText(harvests(-1), null)).toBe('1 fewer harvest than last year')
  expect(comparisonText(harvests(0), '2026-06-10')).toBe('As many harvests as by this day last year')
  expect(comparisonText(harvests(-3), '2026-06-10')).toBe('3 fewer harvests than by this day last year')
  for (const change of [-9, -1, 0, 3]) {
    expect(comparisonText(harvests(change), null)).not.toMatch(/worse|behind|only|less|down|better|best|ahead/i)
  }
})

test('the year book lists every line, and a year with nothing before it shows none', async () => {
  serve([line({ change: -9 }), line({ kind: 'harvests', name: null, on: null, change: 12 })])
  const { unmount } = wrap(<YearOnYearLines year={2026} day="2026-12-31" />)

  const lines = within(await screen.findByRole('region', { name: '2026 beside 2025' })).getAllByRole('listitem')
  expect(lines.map((item) => item.textContent)).toEqual([
    'First Tomato picked 9 days earlier than last year',
    '12 more harvests than last year',
  ])
  unmount()

  serve([])
  wrap(<YearOnYearLines year={2025} day="2026-12-31" />)
  await new Promise((resolve) => setTimeout(resolve, 50))
  expect(screen.queryByRole('region', { name: '2025 beside 2024' })).not.toBeInTheDocument()
})

test('the On this day card carries one comparison line', async () => {
  const memory: Memory = { kind: 'sown', day: '2025-06-10', years_ago: 1, name: 'Tomato', place: null, picked: null, low_f: null, photo: null }
  server.use(http.get('/api/on-this-day', () => HttpResponse.json({ memories: [memory] })))
  serve([line({ change: -9 }), line({ kind: 'harvests', name: null, on: null, change: 2 })], '2026-06-10')
  wrap(<OnThisDay day="2026-06-10" />)

  const card = await screen.findByRole('region', { name: 'On this day' })
  expect(await within(card).findByText('First Tomato picked 9 days earlier than last year')).toBeInTheDocument()
  expect(within(card).queryByText(/more harvests/)).not.toBeInTheDocument()
})
