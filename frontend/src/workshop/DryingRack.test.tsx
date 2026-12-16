import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { demoRack, server } from '../test/handlers'
import { DryingRack, seasonWords } from './DryingRack'

const rack = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DryingRack />
    </QueryClientProvider>,
  )

const made: unknown[] = []
const listen = () =>
  server.use(
    http.post('/api/workshop/rack/make', async ({ request }) => {
      made.push(await request.json())
      return HttpResponse.json(demoRack.pieces[0], { status: 201 })
    }),
  )

test('a season key reads as its name and year', () => {
  expect(seasonWords('2026-autumn')).toBe('Autumn 2026')
})

test('the rack counts down the bunches still drying and shows the dry ones as dry', async () => {
  rack()

  const hanging = within(await screen.findByRole('region', { name: 'On the drying rack' }))
  expect(hanging.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
    'LavenderHung Jun 10, 2026Dry in 16 days',
    'StaticeHung May 1, 2026Dry',
    'YarrowHung May 1, 2026Dry',
  ])
  expect(screen.getByRole('link', { name: 'MU Extension' })).toHaveAttribute('href', demoRack.source)
  expect(within(screen.getByRole('region', { name: 'Made' })).getByRole('listitem')).toHaveTextContent(
    'Autumn 2025 wreathStrawflower, Statice, Wildflowers',
  )
})

test('one dry bunch chosen ties a hanging bunch; a wreath needs three', async () => {
  made.length = 0
  listen()
  rack()

  await userEvent.click(await screen.findByRole('button', { name: /^Statice/ }))

  expect(screen.getByRole('button', { name: /^Statice/ })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByRole('button', { name: 'Make the door wreath' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Tie a hanging bunch' }))
  await vi.waitFor(() => expect(made).toEqual([{ kind: 'bunch', drying_ids: [2] }]))
})

test('three dry bunches chosen make the door wreath', async () => {
  made.length = 0
  const ready = demoRack.dryings.map((drying) => ({ ...drying, ready: true, days_left: 0 }))
  server.use(http.get('/api/workshop/rack', () => HttpResponse.json({ ...demoRack, dryings: ready })))
  listen()
  rack()

  for (const name of ['Lavender', 'Statice', 'Yarrow']) await userEvent.click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }))

  expect(screen.getByRole('button', { name: 'Tie a hanging bunch' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Make the door wreath' }))
  await vi.waitFor(() => expect(made).toEqual([{ kind: 'wreath', drying_ids: [1, 2, 3] }]))
})

test("with this season's wreath on the door, another waits for next season", async () => {
  const wreath = { ...demoRack.pieces[0], id: 2, season: '2026-summer' }
  server.use(http.get('/api/workshop/rack', () => HttpResponse.json({ ...demoRack, pieces: [...demoRack.pieces, wreath], wreath })))
  rack()

  expect(await screen.findByText(/^The Summer 2026 wreath is on the cottage door\./)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Make the door wreath' })).toBeDisabled()
  expect(within(screen.getByRole('region', { name: 'Made' })).getAllByRole('listitem')[0]).toHaveTextContent('Summer 2026 wreath')
  expect(screen.getByText('On the door')).toBeInTheDocument()
})
