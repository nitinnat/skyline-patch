import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { demoAlmanac, server } from '../test/handlers'
import { AlmanacPage } from './Almanac'

const page = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AlmanacPage />
    </QueryClientProvider>,
  )

test('under thirty measured days it says only how many there are', async () => {
  server.use(
    http.get('/api/almanac', () =>
      HttpResponse.json({ ...demoAlmanac, measured_days: 12, since: '2026-03-01', enough: false, frosts: [], months: [], hottest: null, coldest: null, seasons: [] }),
    ),
  )
  page()

  expect(await screen.findByText('Still measuring')).toBeInTheDocument()
  expect(screen.getByText(/It starts once 30 days are measured; 12 days so far\./)).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Frost dates' })).not.toBeInTheDocument()
})

test('each frost year gives its measured frost dates, and the frost-free days only when both are settled', async () => {
  page()

  expect(await screen.findByText('From 420 days measured in your garden since Feb 10, 2025')).toBeInTheDocument()
  const settled = within(screen.getByRole('region', { name: 'Frosts 2025' }))
  expect(settled.getByText('Last spring frost').parentElement).toHaveTextContent('Last spring frostApr 18')
  expect(settled.getByText('First autumn frost').parentElement).toHaveTextContent('First autumn frostOct 27')
  expect(settled.getByText('191 frost-free days')).toBeInTheDocument()

  const running = within(screen.getByRole('region', { name: 'Frosts 2026' }))
  expect(running.getByText('First autumn frost').parentElement).toHaveTextContent('None yetthe season is still running')
  expect(running.queryByText(/frost-free/)).not.toBeInTheDocument()
})

test('a frost date that rests on unmeasured days or a running season says so', async () => {
  server.use(
    http.get('/api/almanac', () =>
      HttpResponse.json({
        ...demoAlmanac,
        frosts: [
          {
            year: 2026,
            last_spring: { on: '2026-04-02', state: 'so_far' },
            first_autumn: { on: '2026-10-20', state: 'gaps' },
            frost_free_days: null,
          },
        ],
      }),
    ),
  )
  page()

  const year = within(await screen.findByRole('region', { name: 'Frosts 2026' }))
  expect(year.getByText('Apr 2').parentElement).toHaveTextContent('so far')
  expect(year.getByText('Oct 20').parentElement).toHaveTextContent('some days around it were not measured')
})

test('the hottest and coldest weeks, the months and the seasons read back his own numbers', async () => {
  page()

  const weeks = within(await screen.findByRole('region', { name: 'Hottest and coldest weeks' }))
  expect(weeks.getByText('Jul 8 to 14').parentElement).toHaveTextContent('Highs averaged 94°F')
  expect(weeks.getByText('Dec 29 to Jan 4').parentElement).toHaveTextContent('Lows averaged 15°F')

  const months = within(screen.getByRole('region', { name: 'Month by month' }))
  expect(months.getAllByRole('row').slice(1).map((row) => row.textContent)).toEqual([
    'Apr 20265 of 30 days0.42 in61°F40°F',
    'Mar 20263.2 in56°F35°F',
  ])

  const seasons = within(screen.getByRole('region', { name: 'Season by season' }))
  expect(seasons.getByRole('listitem', { name: 'Spring 2026' })).toHaveTextContent(
    'Spring 202636 days measured3.6 in of rain4 frost nights18 waterings loggedSheltered 2 times',
  )
  expect(seasons.getByRole('listitem', { name: 'Winter 2025 to 2026' })).toHaveTextContent('51 frost nights')
  expect(seasons.getByRole('listitem', { name: 'Winter 2025 to 2026' })).not.toHaveTextContent('watering')
})
