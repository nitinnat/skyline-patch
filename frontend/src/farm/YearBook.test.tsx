import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { demoYearBooks, server } from '../test/handlers'
import { bookPages, YearBookPage } from './YearBook'

const page = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <YearBookPage timezone="UTC" />
    </QueryClientProvider>,
  )

const lines = (name: string) =>
  within(screen.getByRole('region', { name }))
    .getAllByRole('listitem')
    .map((line) => line.textContent)

test('a whole year has every section, and one that kept little leaves the empty ones out', () => {
  expect(bookPages(demoYearBooks[2025]).map(({ title }) => title)).toEqual([
    'Firsts',
    'Harvest',
    'Weather',
    'Projects finished',
    'New visitors',
  ])
  expect(bookPages(demoYearBooks[2026]).map(({ title }) => title)).toEqual(['Firsts', 'New visitors'])
  expect(
    bookPages({ ...demoYearBooks[2026], firsts: { ...demoYearBooks[2026].firsts, sown: null }, visitors: [] }),
  ).toEqual([])
})

test('the newest year opens on its cover, and its pages turn through only what it kept', async () => {
  page()

  expect((await screen.findAllByRole('button', { pressed: true })).map((year) => year.textContent)).toEqual(['2026'])
  const cover = within(await screen.findByRole('region', { name: 'Cover' }))
  expect(cover.getByText('So far, and still being written')).toBeInTheDocument()
  expect(cover.getAllByRole('listitem').map((line) => line.textContent)).toEqual(['Firsts', 'New visitors'])
  expect(screen.getByRole('button', { name: 'Turn back' })).toBeDisabled()

  await userEvent.click(screen.getByRole('button', { name: 'Turn the page' }))
  expect(lines('Firsts')).toEqual(['First sowingPepperFeb 20'])
  await userEvent.click(screen.getByRole('button', { name: 'Turn the page' }))
  expect(lines('New visitors')).toEqual(['First seenBlue jayJan 3'])
  expect(screen.getByRole('button', { name: 'Turn the page' })).toBeDisabled()
  expect(screen.queryByRole('region', { name: 'Weather' })).not.toBeInTheDocument()
})

test('a past year reads its firsts, harvest, weather, projects and visitors from the record', async () => {
  page()
  await userEvent.click(await screen.findByRole('button', { name: '2025' }))

  expect(within(await screen.findByRole('region', { name: 'Cover' })).getByText('2025')).toBeInTheDocument()
  const turn = () => userEvent.click(screen.getByRole('button', { name: 'Turn the page' }))
  await turn()
  expect(lines('Firsts')).toEqual([
    'First sowingTomatoMar 28',
    'First flowerBasilMay 20',
    'First harvestTomatoJul 4',
    'Last spring frostApr 12',
    'First autumn frostOct 27',
    'First snowDec 3',
  ])
  await turn()
  const harvest = within(screen.getByRole('region', { name: 'Harvest' }))
  expect(harvest.getByText('23').nextSibling).toHaveTextContent('Harvests')
  expect(harvest.getByText('41').nextSibling).toHaveTextContent('Picked')
  expect(lines('Harvest')).toEqual(['41 picked, 12 harvestsTomato', '8 harvestsBasil', '3 harvestsRadish'])
  await turn()
  expect(lines('Weather')).toEqual([
    'Hottest day97°FJul 21',
    'Coldest night5°FJan 22',
    'Wettest day2.3 inSep 10',
    'Rain38.4 in365 days measured',
    'Frost nights61',
  ])
  await turn()
  expect(lines('Projects finished')).toEqual(['FinishedFirst FruitsAug 2'])
  await turn()
  expect(lines('New visitors')).toEqual(['First seenAmerican robinApr 3', 'First seenMonarchJul 19'])
})

test('a garden that has kept nothing yet has no books', async () => {
  server.use(http.get('/api/year-book', () => HttpResponse.json({ years: [] })))
  page()

  expect(await screen.findByText('The first book is not started yet')).toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'Years' })).not.toBeInTheDocument()
})

test("the chosen year's book is set beside the year before it", async () => {
  server.use(
    http.get('/api/year-on-year/:year', ({ params }) =>
      HttpResponse.json({
        year: Number(params.year),
        to_date: null,
        lines: Number(params.year) === 2025 ? [{ kind: 'harvests', change: 12, name: null, on: null }] : [],
      }),
    ),
  )
  page()
  await screen.findByRole('region', { name: 'Cover' })
  expect(screen.queryByRole('region', { name: '2026 beside 2025' })).not.toBeInTheDocument()

  await userEvent.click(screen.getByRole('button', { name: '2025' }))

  await screen.findByRole('region', { name: '2025 beside 2024' })
  expect(lines('2025 beside 2024')).toEqual(['12 more harvests than last year'])
})
