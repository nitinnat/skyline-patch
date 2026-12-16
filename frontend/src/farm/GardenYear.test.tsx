import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { demoGardenYear, server } from '../test/handlers'
import { GardenYear } from './GardenYear'

const shown = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GardenYear />
    </QueryClientProvider>,
  )

test('each season kept is ticked with its month, the rest wait for any year, and the pavilion shows its stage', async () => {
  shown()

  const year = await screen.findByRole('region', { name: 'The Garden Year' })
  expect(within(year).getByText('Pavilion footings, 1 of 4')).toBeInTheDocument()
  expect(within(year).getAllByRole('listitem').map((season) => season.textContent)).toEqual([
    'SpringAny year',
    'SummerAny year',
    'AutumnOct 2026',
    'WinterAny year',
  ])
  expect(year.outerHTML).not.toMatch(/missed|fail|late/i)
})

test('with every season kept the pavilion is finished', async () => {
  server.use(
    http.get('/api/projects/year', () =>
      HttpResponse.json({ stage: 4, seasons: demoGardenYear.seasons.map((season) => ({ ...season, kept_on: '2026-10-12' })) }),
    ),
  )
  shown()

  expect(await screen.findByText('Garden pavilion, 4 of 4')).toBeInTheDocument()
  expect(screen.getByText(/The garden pavilion is finished/)).toBeInTheDocument()
})
