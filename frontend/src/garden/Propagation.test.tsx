import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import type { TodayPlant } from '../api/types'
import { demoToday, server } from '../test/handlers'
import { Propagation } from './Propagation'

const onToast = vi.fn()
afterEach(() => onToast.mockClear())

const pot = demoToday.areas.flatMap((area) => area.pots).find(({ plants }) => plants.some((p) => p.propagation))
const basil = pot?.plants.find((p) => p.propagation)
if (!pot || !basil) throw new Error('The demo garden has no plant with propagation facts.')
const potId = pot.id

function show(plant: TodayPlant) {
  const sent = vi.fn()
  server.use(
    http.get('/api/today', () => HttpResponse.json(demoToday)),
    http.post<{ id: string }, { method: string; on?: string }>('/api/plants/:id/propagated', async ({ params, request }) => {
      sent(params.id, await request.json())
      return HttpResponse.json({ log_id: 77, can_undo: true, message: 'Logged.' }, { status: 201 })
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <Propagation potId={potId} plant={plant} onToast={onToast} />
    </QueryClientProvider>,
  )
  return { sent, section: within(screen.getByRole('region', { name: `More ${plant.name}` })) }
}

test('opens on the first sourced method, with its fact and its sources', () => {
  const { section } = show(basil)

  const [cutting, division, seed] = ['Cutting', 'Division', 'Seed'].map((name) => section.getByRole('button', { name }))
  expect(cutting).toHaveAttribute('aria-pressed', 'true')
  expect(division).toHaveAttribute('aria-pressed', 'false')
  expect([cutting, division, seed].map((button) => button.querySelector('svg') !== null)).toEqual([true, false, true])
  expect(section.getByText('Roots easily from shoot-tip cuttings.')).toBeInTheDocument()
  expect(section.getByRole('link', { name: 'purdue.edu' })).toHaveAttribute('href', basil.propagation?.sources[0])
  expect(section.getByRole('link', { name: 'rhs.org.uk' })).toBeInTheDocument()
})

test('a method no source names says so, and seed carries the hybrid fact', async () => {
  const { section } = show(basil)

  await userEvent.click(section.getByRole('button', { name: 'Division' }))
  expect(section.getByText(`The sources here say nothing of dividing for ${basil.name}.`)).toBeInTheDocument()

  await userEvent.click(section.getByRole('button', { name: 'Seed' }))
  expect(section.getByText(/does not come true/)).toBeInTheDocument()
  expect(section.getByRole('link', { name: 'extension.umn.edu' })).toBeInTheDocument()
})

test('logging sends the chosen method and offers its undo', async () => {
  const { sent, section } = show(basil)

  await userEvent.click(section.getByRole('button', { name: 'Seed' }))
  await userEvent.click(section.getByRole('button', { name: 'Saved seed' }))

  await vi.waitFor(() => expect(onToast).toHaveBeenCalledOnce())
  expect(sent).toHaveBeenCalledExactlyOnceWith(String(basil.id), { method: 'seed' })
  expect(onToast).toHaveBeenCalledWith('Logged.', undefined, { logIds: [77], potIds: [potId], care: 'seed_saved' })
})

test('an earlier day goes through the same picker as watering', async () => {
  const { sent, section } = show(basil)

  await userEvent.click(await section.findByRole('button', { name: 'Took a cutting on an earlier day?' }))
  await userEvent.click(section.getByRole('button', { name: 'Took a cutting yesterday' }))

  await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce())
  expect(sent).toHaveBeenCalledWith(String(basil.id), { method: 'cutting', on: '2026-06-14' })
})

test('a plant with no sourced facts can still be logged', async () => {
  const { sent, section } = show({ ...basil, propagation: null })

  expect(section.getByRole('button', { name: 'Cutting' })).toHaveAttribute('aria-pressed', 'true')
  expect(section.getByText(`No sourced propagation facts for ${basil.name} yet.`)).toBeInTheDocument()
  expect(section.queryByText('Sources:')).not.toBeInTheDocument()

  await userEvent.click(section.getByRole('button', { name: 'Took a cutting' }))
  await vi.waitFor(() => expect(sent).toHaveBeenCalledOnce())
})
