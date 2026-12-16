import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { demoFarm, demoRack, demoWorkshop, server } from '../test/handlers'
import { WorkshopSheet } from './WorkshopSheet'

vi.mock('../components/plantThumbs', () => ({ plantThumb: async () => null, pressedThumb: async () => null }))

const sheet = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WorkshopSheet onClose={() => {}} />
    </QueryClientProvider>,
  )

test('the basket lists each unpressed bunch with the day it was gathered and a Press', async () => {
  sheet()

  const basket = within(await screen.findByRole('region', { name: 'Basket' }))
  expect(basket.getByRole('listitem')).toHaveTextContent('TomatoGathered Jun 14, 2026Press')
  expect(screen.queryByText('Flowers in bloom on the farm can be gathered here')).not.toBeInTheDocument()
})

test('pressing a bunch sends it to the press and reads the workshop again', async () => {
  const pressed: unknown[] = []
  server.use(
    http.post('/api/workshop/press', async ({ request }) => {
      pressed.push(await request.json())
      return HttpResponse.json(demoWorkshop.pressings[1], { status: 201 })
    }),
  )
  sheet()

  await userEvent.click(await screen.findByRole('button', { name: 'Press' }))

  await vi.waitFor(() => expect(pressed).toEqual([{ bunch_id: 3 }]))
})

test('the press counts down to a pressing that is still drying and shows a finished one as pressed', async () => {
  sheet()

  const press = within(await screen.findByRole('region', { name: 'In the press' }))
  expect(press.getAllByRole('listitem').map((line) => line.textContent)).toEqual([
    'WildflowersGathered May 20, 2026Pressed',
    'TomatoGathered Jun 6, 2026Ready in 9 days',
  ])
  expect(screen.getByRole('link', { name: 'RHS' })).toHaveAttribute('href', demoWorkshop.source)
})

test('one day left reads as a day', async () => {
  server.use(
    http.get('/api/workshop', () =>
      HttpResponse.json({ ...demoWorkshop, pressings: [{ ...demoWorkshop.pressings[1], days_left: 1 }] }),
    ),
  )
  sheet()

  expect(await screen.findByText('Ready in 1 day')).toBeInTheDocument()
})

test('with nothing gathered the press says where flowers come from and what is in flower', async () => {
  server.use(http.get('/api/workshop', () => HttpResponse.json({ ...demoWorkshop, basket: [], pressings: [] })))
  sheet()

  expect(await screen.findByText('Flowers in bloom on the farm can be gathered here')).toBeInTheDocument()
  expect(screen.getByText(/^In flower now: Tomato\./)).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Basket' })).not.toBeInTheDocument()
})

test('with nothing in flower the empty press says so', async () => {
  server.use(http.get('/api/workshop', () => HttpResponse.json({ ...demoWorkshop, sources: [], basket: [], pressings: [] })))
  sheet()

  expect(await screen.findByText(/^Nothing is in flower on the farm today\./)).toBeInTheDocument()
})

test('choosing pressed flowers and making a frame mounts them, and drying ones cannot be chosen', async () => {
  const framed: unknown[] = []
  server.use(
    http.post('/api/workshop/frames', async ({ request }) => {
      framed.push(await request.json())
      return HttpResponse.json(demoWorkshop.frames[0], { status: 201 })
    }),
  )
  sheet()

  const make = await screen.findByRole('button', { name: 'Make a frame' })
  expect(make).toBeDisabled()
  expect(screen.queryByRole('button', { name: 'Frame the pressed Tomato' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Frame the pressed Wildflowers' }))
  expect(screen.getByRole('button', { name: 'Frame the pressed Wildflowers' })).toHaveAttribute('aria-pressed', 'true')
  expect(screen.getByText('1 of up to 3 chosen for a frame.')).toBeInTheDocument()
  await userEvent.click(make)

  await vi.waitFor(() => expect(framed).toEqual([{ pressing_ids: [1] }]))
})

test('no more than three pressings can be chosen for one frame', async () => {
  const ready = (id: number) => ({ ...demoWorkshop.pressings[0], id, bunch: { ...demoWorkshop.pressings[0].bunch, id, name: `Bunch ${id}` } })
  server.use(http.get('/api/workshop', () => HttpResponse.json({ ...demoWorkshop, pressings: [1, 2, 3, 4].map(ready) })))
  sheet()

  for (const id of [1, 2, 3]) await userEvent.click(await screen.findByRole('button', { name: `Frame the pressed Bunch ${id}` }))

  expect(screen.getByRole('button', { name: 'Frame the pressed Bunch 4' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Frame the pressed Bunch 1' }))
  expect(screen.getByRole('button', { name: 'Frame the pressed Bunch 4' })).toBeEnabled()
})

test('each frame lists its flowers with the days they were gathered and where it is', async () => {
  sheet()

  const region = await screen.findByRole('region', { name: 'Frames' })
  const flowers = within(region).getAllByText(/, gathered /).map((line) => line.parentElement?.textContent)
  expect(flowers).toEqual(['Tomato, gathered May 12, 2026', 'Wildflowers, gathered May 13, 2026'])
  expect(await within(region).findByText('In the shed, ready to hang in the cottage')).toBeInTheDocument()
})

test('a frame hung in the cottage says so', async () => {
  server.use(
    http.get('/api/farm', () =>
      HttpResponse.json({ ...demoFarm, furniture: [...demoFarm.furniture, { id: 5, item_key: 'pressed_frame', interior: 'cottage', x: 0, y: 1, turns: 3 }] }),
    ),
  )
  sheet()

  expect(await screen.findByText('On the cottage wall')).toBeInTheDocument()
})

test('a bunch that dries well hung can go on the rack instead of the press', async () => {
  const hung: unknown[] = []
  server.use(
    http.get('/api/workshop/rack', () => HttpResponse.json({ ...demoRack, dries: [3] })),
    http.post('/api/workshop/rack/hang', async ({ request }) => {
      hung.push(await request.json())
      return HttpResponse.json(demoRack.dryings[0], { status: 201 })
    }),
  )
  sheet()

  await userEvent.click(await screen.findByRole('button', { name: 'Hang' }))

  await vi.waitFor(() => expect(hung).toEqual([{ bunch_id: 3 }]))
  expect(screen.getAllByRole('button', { name: 'Press' })).toHaveLength(1)
})

test('a bunch that does not dry well has only the press', async () => {
  sheet()

  await screen.findByRole('region', { name: 'Basket' })
  expect(screen.queryByRole('button', { name: 'Hang' })).not.toBeInTheDocument()
})
