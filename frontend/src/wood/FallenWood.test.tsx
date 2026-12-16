import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import type { ReactNode } from 'react'
import { expect, test, vi } from 'vitest'
import { demoFarm, server } from '../test/handlers'
import { FallenWoodSheet, listDays } from './FallenWood'
import { Workbench } from './Workbench'

vi.mock('../components/sound', () => ({ play: vi.fn() }))

const wrap = (children: ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>)
const wood = (lying: string[], bundles = 0) => ({ lying, bundles, gale_mph: 30 })

test('gale days are named the way a person would say them', () => {
  expect(listDays(['2026-01-02'])).toBe('Jan 2')
  expect(listDays(['2026-01-02', '2026-01-05'])).toBe('Jan 2 and Jan 5')
  expect(listDays(['2026-01-02', '2026-01-05', '2026-01-09'])).toBe('Jan 2, Jan 5 and Jan 9')
})

test('the sticks say which gales brought them down and gather a bundle a gale to the shed', async () => {
  const gathered = vi.fn()
  const posted = vi.fn()
  server.use(
    http.post('/api/farm/wood/gather', () => {
      posted()
      return HttpResponse.json({ ...wood([], 3), gathered: 2 })
    }),
  )
  wrap(<FallenWoodSheet wood={wood(['2026-01-02', '2026-01-05'], 1)} onGathered={gathered} onClose={vi.fn()} />)

  expect(screen.getByText('Gusts of 30 mph or more on Jan 2 and Jan 5 brought sticks down under the trees.')).toBeInTheDocument()
  expect(screen.getByText(/1 bundle already in the shed\./)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Gather 2 bundles' }))

  await vi.waitFor(() => expect(gathered).toHaveBeenCalledWith(2))
  expect(posted).toHaveBeenCalledTimes(1)
})

test('with nothing lying the sheet says what brings sticks down and offers no gather', () => {
  wrap(<FallenWoodSheet wood={wood([])} onGathered={vi.fn()} onClose={vi.fn()} />)

  expect(screen.getByText('Nothing lies under the trees. Sticks come down after a day with gusts of 30 mph or more.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Gather sticks' })).toBeDisabled()
})

test('the bench makes only what the bundles in the shed cover, and sends the piece it makes', async () => {
  const made = vi.fn()
  server.use(
    http.post('/api/farm/wood/make', async ({ request }) => {
      made(await request.json())
      return HttpResponse.json({ decoration: { id: 9, item_key: 'bean_tepee', x: null, y: null, turns: 0 }, wood: wood([], 0) }, { status: 201 })
    }),
  )
  wrap(<Workbench farm={{ made: demoFarm.made, wood: wood([], 3) }} />)

  expect(screen.getByText('3 bundles of sticks')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Make Rustic bench' })).toBeDisabled()
  expect(screen.getByRole('button', { name: 'Make Woven obelisk' })).toBeEnabled()
  await userEvent.click(screen.getByRole('button', { name: 'Make Bean tepee' }))

  await vi.waitFor(() => expect(made).toHaveBeenCalledWith({ key: 'bean_tepee', request_id: expect.any(String) }))
})

test('with no bundles the bench says where sticks come from', () => {
  wrap(<Workbench farm={{ made: demoFarm.made, wood: wood([]) }} />)

  expect(screen.getByText("After a day with gusts of 30 mph or more, sticks lie under the farm's trees to gather.")).toBeInTheDocument()
  expect(screen.getAllByRole('button', { name: /^Make / }).every((button) => button.hasAttribute('disabled'))).toBe(true)
})
