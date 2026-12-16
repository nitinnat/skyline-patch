import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { LarderSheet } from './LarderSheet'

vi.mock('../components/plantThumbs', () => ({ plantThumb: async () => null }))

const sheet = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LarderSheet onClose={() => {}} />
    </QueryClientProvider>,
  )

test('the larder shelves its produce by kind, each line counted in its own unit since its first pick', async () => {
  sheet()

  const fruit = within(await screen.findByRole('region', { name: 'Fruit' }))
  expect(fruit.getByRole('listitem')).toHaveTextContent('TomatoSince Jun 12, 20264fruit')
  const leaves = within(screen.getByRole('region', { name: 'Leaves, herbs and roots' }))
  expect(leaves.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
    'BasilSince Sep 20, 20257bunches',
    'RadishSince Apr 30, 20262roots',
  ])
  expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual([
    'Fruit',
    'Leaves, herbs and roots',
    expect.stringMatching(/^Recipe book/),
  ])
  expect(screen.queryByText('Picks from the garden land here')).not.toBeInTheDocument()
})

test('an empty larder says where its produce comes from', async () => {
  server.use(http.get('/api/kitchen/larder', () => HttpResponse.json({ shelves: [], honey: [] })))
  sheet()

  expect(await screen.findByText('Picks from the garden land here')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Fruit' })).not.toBeInTheDocument()
})

test("the farm's eggs sit on their own shelf with an egg in place of a plant", async () => {
  server.use(
    http.get('/api/kitchen/larder', () =>
      HttpResponse.json({
        shelves: [
          {
            category: 'farm',
            lines: [{ plant_key: 'eggs', name: 'Eggs', unit: 'eggs', count: 5, first_picked: '2026-01-15', last_picked: '2026-01-15', plant: null }],
          },
        ],
        honey: [],
      }),
    ),
  )
  sheet()

  const farm = within(await screen.findByRole('region', { name: 'From the farm' }))
  expect(farm.getByRole('listitem')).toHaveTextContent('EggsSince Jan 15, 20265eggs')
})

test("the farm's honey stands on its own shelf, labelled as the farm's, with a sourced note", async () => {
  server.use(
    http.get('/api/kitchen/larder', () =>
      HttpResponse.json({
        shelves: [],
        honey: [
          {
            variety: { key: 'herb', name: 'Herb honey', note: 'Bees on mint-family herbs make honeys named for them.', source: 'https://en.wikipedia.org/wiki/Monofloral_honey' },
            count: 3,
            first_collected: '2026-07-02',
            last_collected: '2026-08-01',
          },
        ],
      }),
    ),
  )
  sheet()

  const hive = within(await screen.findByRole('region', { name: "From the farm's hive" }))
  expect(hive.getByRole('listitem')).toHaveTextContent("Herb honeyThe farm's · since Jul 2, 2026")
  expect(hive.getByRole('listitem')).toHaveTextContent('3jars')
  expect(hive.getByRole('link', { name: 'en.wikipedia.org' })).toHaveAttribute('href', 'https://en.wikipedia.org/wiki/Monofloral_honey')
  expect(screen.queryByText('Picks from the garden land here')).not.toBeInTheDocument()
})
