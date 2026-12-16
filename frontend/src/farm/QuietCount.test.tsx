import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import type { CountsBySeason } from '../api/types'
import { noCounts, server } from '../test/handlers'
import { bridge } from './bridge'
import { kindsByCount, QuietCountCard, QuietCountChip } from './QuietCount'
import { endCount, settleCount } from './quietCount'

afterEach(() => {
  endCount()
  settleCount()
})

const card = (onReal = () => {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QuietCountCard onReal={onReal} />
      <QuietCountChip>
        <p>Visitor hint</p>
      </QuietCountChip>
    </QueryClientProvider>,
  )

const WINTERS: CountsBySeason = {
  season: 'winter',
  now: { year: 2025, counts: 3, days: 2, visitors: 9, kinds: { northern_cardinal: 5, blue_jay: 4 } },
  before: { year: 2024, counts: 1, days: 1, visitors: 2, kinds: { northern_cardinal: 1, american_robin: 1 } },
}

test('a count starts from the guide, tallies every visitor walked up to, and stops keeping what it counted', async () => {
  card()
  expect(screen.getByText('Visitor hint')).toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: 'Start a count' }))
  await screen.findByText('Counting: 0 visitors so far')
  act(() => {
    bridge.emit('visitor-near', 'blue_jay')
    bridge.emit('visitor-near', 'blue_jay')
  })

  expect(screen.getByText('Counting: 2 visitors so far')).toBeInTheDocument()
  expect(screen.getByText('Counting: 2 visitors')).toBeInTheDocument()
  expect(screen.queryByText('Visitor hint')).not.toBeInTheDocument()

  await userEvent.click(screen.getAllByRole('button', { name: 'Stop' })[0])
  expect(screen.getAllByText('Count kept: 2 visitors')).toHaveLength(2)
  expect(screen.getByRole('button', { name: 'Start a count' })).toBeInTheDocument()
})

test('this season sits beside the same season a year before, kind by kind', async () => {
  server.use(http.get('/api/farm/counts', () => HttpResponse.json(WINTERS)))
  card()

  const table = await screen.findByRole('table')
  const row = (name: string) => within(table).getByRole('row', { name: new RegExp(`^${name}`) })
  expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Visitor', 'This winter', 'Last winter'])
  expect(row('Visitors counted')).toHaveTextContent('92')
  expect(row('Northern cardinal')).toHaveTextContent('51')
  expect(row('American robin')).toHaveTextContent('01')
})

test('a first season stands alone, with nothing shown as missed', async () => {
  server.use(http.get('/api/farm/counts', () => HttpResponse.json({ ...WINTERS, before: noCounts.before })))
  card()

  const table = await screen.findByRole('table')
  expect(within(table).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual(['Visitor', 'This winter'])
  expect(screen.getByText('Next winter, this one sits beside it.')).toBeInTheDocument()
  expect(document.body).not.toHaveTextContent(/miss/i)
})

test('with no counts yet there is no table at all', async () => {
  card()
  await screen.findByRole('button', { name: 'Start a count' })
  expect(screen.queryByRole('table')).not.toBeInTheDocument()
})

test('counting in the real garden goes to Seen for real', async () => {
  const onReal = vi.fn()
  card(onReal)
  await userEvent.click(screen.getByRole('button', { name: 'Count in the real garden too' }))
  expect(onReal).toHaveBeenCalledOnce()
})

test('kinds are listed most counted first, then those only counted the season before', () => {
  expect(kindsByCount(WINTERS.now, WINTERS.before)).toEqual(['northern_cardinal', 'blue_jay', 'american_robin'])
})
