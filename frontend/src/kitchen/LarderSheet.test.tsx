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
  server.use(http.get('/api/kitchen/larder', () => HttpResponse.json({ shelves: [] })))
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
      }),
    ),
  )
  sheet()

  const farm = within(await screen.findByRole('region', { name: 'From the farm' }))
  expect(farm.getByRole('listitem')).toHaveTextContent('EggsSince Jan 15, 20265eggs')
})
