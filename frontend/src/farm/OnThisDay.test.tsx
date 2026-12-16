import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { afterEach, expect, test, vi } from 'vitest'
import { keepReadPass } from '../api/laptop'
import type { Memory } from '../api/types'
import { demoToday, server } from '../test/handlers'
import { OnThisDay } from './OnThisDay'
import { TodayPanel } from './TodayPanel'

const memory = (over: Partial<Memory>): Memory => ({
  kind: 'picked',
  day: '2025-06-10',
  years_ago: 1,
  name: 'Tomato',
  place: 'Balcony',
  picked: null,
  low_f: null,
  photo: null,
  ...over,
})

function serve(memories: Memory[]) {
  server.use(http.get('/api/on-this-day', () => HttpResponse.json({ memories })))
}

const wrap = (ui: ReactNode) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>)

test('each memory says how long ago, where, and what happened, with the photo from that day', async () => {
  serve([
    memory({ kind: 'first_harvest', photo: '/media/tomato.jpg' }),
    memory({ kind: 'picked', picked: 6, name: 'Basil', place: null }),
    memory({ kind: 'first_flower', years_ago: 2, day: '2024-06-10', name: 'Marigold' }),
    memory({ kind: 'first_frost', name: null, place: null, low_f: 28.4 }),
  ])
  wrap(<OnThisDay day="2026-06-10" />)

  const card = await screen.findByRole('region', { name: 'On this day' })
  const lines = within(card).getAllByRole('listitem').map((item) => item.textContent)
  expect(lines).toEqual([
    'A year ago today · BalconyYou picked the first Tomato',
    'A year ago todayYou picked 6 Basil',
    '2 years ago today · BalconyThe Marigold opened its first flower',
  ])
  expect(within(card).getByRole('img', { name: 'Tomato, a year ago today' })).toHaveAttribute(
    'src',
    '/media/tomato.jpg?thumb=1',
  )
})

afterEach(() => keepReadPass(undefined))

test("on the laptop the day's photo carries the read pass", async () => {
  keepReadPass('99.abc')
  serve([memory({ kind: 'photo', photo: '/media/tomato.jpg' })])
  wrap(<OnThisDay day="2026-06-10" />)

  expect(await screen.findByRole('img', { name: 'Tomato, a year ago today' })).toHaveAttribute(
    'src',
    '/media/tomato.jpg?thumb=1&pass=99.abc',
  )
})

test('a first frost reads its low', async () => {
  serve([memory({ kind: 'first_frost', name: null, place: null, low_f: 28.4 })])
  wrap(<OnThisDay day="2026-11-04" />)

  expect(await screen.findByText(/The autumn's first frost/)).toHaveTextContent("The autumn's first frost, a low of 28°F")
})

test('with nothing to remember, Today shows no card', async () => {
  wrap(<TodayPanel today={demoToday} folded={[]} onFold={vi.fn()} onOpen={vi.fn()} onToast={vi.fn()} onPaid={vi.fn()} />)

  await screen.findByRole('region', { name: 'Today' })
  expect(screen.queryByRole('region', { name: 'On this day' })).not.toBeInTheDocument()
})

test('Today shows the card when there is a memory', async () => {
  serve([memory({ kind: 'sown' })])
  wrap(<TodayPanel today={demoToday} folded={[]} onFold={vi.fn()} onOpen={vi.fn()} onToast={vi.fn()} onPaid={vi.fn()} />)

  expect(await screen.findByRole('region', { name: 'On this day' })).toHaveTextContent('You sowed the Tomato')
})
