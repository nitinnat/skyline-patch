import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { demoPlantCards, server } from '../test/handlers'
import { PlantReports } from './PlantReports'

const page = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlantReports />
    </QueryClientProvider>,
  )

const card = async (name: string) => within(await screen.findByRole('listitem', { name }))

test('a sown plant is counted in days from sowing against the books', async () => {
  page()

  const tomato = await card('Tomato')
  expect(tomato.getByText('Front yard, sown Mar 1, 2026')).toBeInTheDocument()
  expect(tomato.getByText('140')).toBeInTheDocument()
  expect(tomato.getByText('First flowers').nextSibling).toHaveTextContent(
    'Apr 20, 2026Day 50 from sowing; the books say 56 daysEarlier than the books',
  )
  expect(tomato.getByText('First harvest').nextSibling).toHaveTextContent(
    'Not logged yetThe books say 82 to 146 days from sowing',
  )
  expect(tomato.getByText('Jul 2026: about every 1.5 days')).toBeInTheDocument()
  expect(tomato.getByText('Sheltered through 2 frosts')).toBeInTheDocument()
  expect(tomato.getByRole('link', { name: 'hgic.clemson.edu' })).toHaveAttribute(
    'href',
    'https://hgic.clemson.edu/factsheet/tomato/',
  )
  expect(tomato.getByText(/and 1 other source/)).toBeInTheDocument()
})

test('a bought plant is not counted against the books, and a thin month gives only its waterings', async () => {
  page()

  const basil = await card('Basil')
  expect(basil.getByText('First harvest').nextSibling).toHaveTextContent(
    'Apr 28, 2026Not sown here, so not counted against the books’ 60 to 80 days',
  )
  expect(basil.queryByText(/than the books|Within the books/)).not.toBeInTheDocument()
  expect(basil.getByText('Jun 2026: 2 waterings')).toBeInTheDocument()
  expect(basil.getByText('4 harvests')).toBeInTheDocument()
  expect(basil.queryByText(/days from sowing$/)).not.toBeInTheDocument()
})

test('a harvest after the range says only that it was logged after it, and a removed plant says how it ended', async () => {
  page()

  const radish = await card('Radish')
  expect(radish.getByText('Vegetable bed, sown Feb 14, 2026, harvested whole May 12, 2026')).toBeInTheDocument()
  expect(radish.getByText('First harvest').nextSibling).toHaveTextContent(
    'Apr 30, 2026Day 75 from sowing; the books say 30 to 70 daysLogged after the books',
  )
})

test('a perennial with no sowing is set against the books’ months', async () => {
  server.use(
    http.get('/api/almanac/plants', () =>
      HttpResponse.json({
        plants: [
          {
            ...demoPlantCards.plants[0],
            plant: { ...demoPlantCards.plants[0].plant, name: 'Strawberry' },
            flowers: { on: '2026-04-20', days: null, books: null, months: [5], against: 'out_of_season' },
            harvest: { on: '2026-06-10', days: null, books: null, months: [6, 7, 8, 9, 10], against: 'in_season' },
          },
        ],
      }),
    ),
  )
  page()

  const strawberry = await card('Strawberry')
  expect(strawberry.getByText('First flowers').nextSibling).toHaveTextContent(
    'Apr 20, 2026The books say MayOutside the books’ months',
  )
  expect(strawberry.getByText('First harvest').nextSibling).toHaveTextContent(
    'Jun 10, 2026The books say Jun to OctIn the books’ months',
  )
})

test('a plant with nothing logged and a garden with no plants say so', async () => {
  server.use(
    http.get('/api/almanac/plants', () =>
      HttpResponse.json({
        plants: [
          {
            ...demoPlantCards.plants[0],
            harvest: { on: null, days: null, books: [60, 80], months: null, against: null },
            watering: [],
            harvests: 0,
          },
        ],
      }),
    ),
  )
  const { unmount } = page()

  expect(await screen.findByText(/^Nothing logged yet\./)).toBeInTheDocument()
  unmount()

  server.use(http.get('/api/almanac/plants', () => HttpResponse.json({ plants: [] })))
  page()
  expect(await screen.findByText('No plants yet')).toBeInTheDocument()
})
