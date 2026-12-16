import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import type { Sighting } from '../api/types'
import { server, unseen } from '../test/handlers'
import { VISITORS } from '../world/visitors'
import { CalendarPage } from './CalendarPage'

const NOW = new Date('2026-12-16T18:00:00Z')
const [robin] = VISITORS

const page = (sightings: Sighting[] = [{ ...unseen, kind: robin.key, first_seen_at: '2026-03-10T15:00:00Z' }]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CalendarPage latitude={40} longitude={-100} timezone="America/Chicago" sightings={sightings} now={NOW} />
    </QueryClientProvider>,
  )

test('the coming sky and garden events sit soonest first, and this year firsts in the order they came', async () => {
  page()

  const firsts = within(await screen.findByRole('region', { name: 'Firsts this year' }))
  expect(firsts.getAllByRole('listitem').map((item) => item.getAttribute('aria-label'))).toEqual([
    `First visit: ${robin.name}`,
    'First flower: Basil',
    'First harvest: Tomato',
    'First frost of the season',
  ])
  expect(firsts.getByRole('listitem', { name: 'First flower: Basil' })).toHaveTextContent('May 20')

  const coming = within(screen.getByRole('region', { name: 'Coming up' }))
  expect(coming.getAllByRole('listitem').map((item) => item.getAttribute('aria-label'))).toEqual([
    'Winter solstice',
    'Ursids peak',
    'Full moon',
    'New moon',
    'First bloom',
  ])
  expect(coming.getByRole('listitem', { name: 'First bloom' })).toHaveTextContent('Around June 2027')
})

test('a garden with no records yet still has the sky, and says what its own events wait on', async () => {
  server.use(
    http.get('/api/firsts', () =>
      HttpResponse.json({
        year: 2026,
        first_frost: null,
        first_snow: null,
        last_first_frost: null,
        first_flower: null,
        first_harvest: null,
        bloom: null,
        due: [],
      }),
    ),
  )
  page([])

  expect(await screen.findByText('Nothing yet this year')).toBeInTheDocument()
  const coming = within(screen.getByRole('region', { name: 'Coming up' }))
  expect(coming.getByRole('listitem', { name: 'First frost' })).toHaveTextContent(
    'Not yet knownExpected from your own garden once it has measured a whole autumn',
  )
  expect(coming.getByRole('listitem', { name: 'First bloom' })).toHaveTextContent('Not yet known')
  expect(coming.getByRole('listitem', { name: 'Full moon' })).toBeInTheDocument()
})

test('the sky shows while his garden records load', () => {
  page()

  expect(screen.getByRole('listitem', { name: 'Winter solstice' })).toHaveTextContent('Mon, Dec 21')
  expect(screen.queryByRole('region', { name: 'Firsts this year' })).not.toBeInTheDocument()
})
