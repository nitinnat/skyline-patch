import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { demoHarvests, server } from '../test/handlers'
import { HarvestsPage } from './Harvests'

vi.mock('../components/plantThumbs', () => ({ plantThumb: async () => null }))

const page = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HarvestsPage />
    </QueryClientProvider>,
  )

test('the record is kept by year, newest first, and by season, each year with its totals and every row with its place', async () => {
  page()

  const year = within(await screen.findByRole('region', { name: '2026' }))
  expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['2026', '2025'])
  expect(year.getByText('3 plants')).toBeInTheDocument()
  expect(year.getByText('7 harvests')).toBeInTheDocument()
  expect(year.getByText('First: Basil, Apr 28')).toBeInTheDocument()
  expect(year.getAllByRole('heading', { level: 4 }).map((heading) => heading.textContent)).toEqual(['Summer', 'Spring'])
  const spring = within(year.getByRole('region', { name: 'Spring 2026' }))
  expect(spring.getAllByRole('listitem').map((row) => row.textContent)).toEqual([
    'BasilApr 28 to May 30Front yard4harvests',
    'RadishApr 30 to May 12Vegetable bed, harvested whole May 122harvests',
  ])
  expect(within(year.getByRole('region', { name: 'Summer 2026' })).getByRole('listitem')).toHaveTextContent(
    'TomatoJun 12, 1 harvestFront yard4picked',
  )
  expect(year.getByText('4 picked')).toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: '2025' })).queryByText(/picked/)).not.toBeInTheDocument()
})

test('a plant since removed stays, marked with where it grew and when it went, and opens nothing', async () => {
  page()

  const autumn = within(await screen.findByRole('region', { name: 'Autumn 2025' }))
  expect(autumn.getByRole('listitem')).toHaveTextContent('Sweet basilSep 20 to Oct 12Balcony, cleared Jan 8, 20263harvests')
  expect(autumn.queryByRole('button')).not.toBeInTheDocument()
  expect(within(screen.getByRole('region', { name: 'Spring 2026' })).getAllByRole('button')).toHaveLength(1)
})

test('a plant that died reads as removed', async () => {
  const [, autumn] = demoHarvests.years
  const [season] = autumn.seasons
  const died = { ...season.plants[0], removed: { on: '2025-10-12', how: 'died' as const } }
  server.use(
    http.get('/api/harvests', () => HttpResponse.json({ years: [{ ...autumn, seasons: [{ ...season, plants: [died] }] }] })),
  )
  page()

  expect(await screen.findByRole('listitem')).toHaveTextContent('Balcony, removed Oct 12')
})

test('a plant still growing opens its journal', async () => {
  page()

  await userEvent.click(await screen.findByRole('button', { name: /Tomato/ }))

  expect(await screen.findByRole('dialog', { name: "Tomato's journal" })).toBeInTheDocument()
})

test('a year holding both ends of the winter tells the two apart by their months', async () => {
  const [, autumn] = demoHarvests.years
  const winter = (start: string) => ({ ...autumn.seasons[0], season: 'winter' as const, start })
  server.use(
    http.get('/api/harvests', () =>
      HttpResponse.json({ years: [{ ...autumn, seasons: [winter('2025-12-01'), winter('2024-12-01')] }] }),
    ),
  )
  page()

  expect(await screen.findByRole('region', { name: 'Winter, December 2025' })).toBeInTheDocument()
  expect(screen.getAllByRole('heading', { level: 4 }).map((heading) => heading.textContent)).toEqual([
    'Winter, December',
    'Winter, January and February',
  ])
})

test('with nothing harvested the page says what will be kept here and how', async () => {
  server.use(http.get('/api/harvests', () => HttpResponse.json({ years: [] })))
  page()

  expect(await screen.findByText('Nothing brought in yet')).toBeInTheDocument()
  expect(screen.getByText(/Tap Picked on a fruiting plant when you bring something in/)).toBeInTheDocument()
  expect(screen.queryByRole('region')).not.toBeInTheDocument()
})
