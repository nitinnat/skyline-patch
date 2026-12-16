import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, onTestFinished, test, vi } from 'vitest'
import type { FarmBed, Grown, PlanItem, PlanItemIn, Plans } from '../api/types'
import { CROPS, plantedBeds } from '../test/beds'
import { demoFarm, server } from '../test/handlers'
import { PlanSheet } from './PlanSheet'

const SEASONS = [
  { key: '2025-winter', starts: '2025-12-01' },
  { key: '2026-spring', starts: '2026-03-01' },
  { key: '2026-summer', starts: '2026-06-01' },
  { key: '2026-autumn', starts: '2026-09-01' },
]

const SOURCE = 'https://yardandgarden.extension.iastate.edu/how-to/crop-rotation-vegetable-garden'

function planned(bed: FarmBed, items: PlanItem[], grown: Grown[] = []) {
  const plans: Plans = { seasons: SEASONS, items, rotation: { years: 3, source: SOURCE, grown } }
  const sent: (PlanItemIn & { season: string })[] = []
  server.use(
    http.get('/api/beds/crops', () => HttpResponse.json(CROPS)),
    http.get('/api/plans', () => HttpResponse.json(plans)),
    http.post('/api/plans/:season/items', async ({ request, params }) => {
      const body = (await request.json()) as PlanItemIn
      const season = String(params.season)
      sent.push({ ...body, season })
      const item = { ...body, id: 100 + sent.length, season, count: 16 * body.w * body.h }
      plans.items = [...plans.items, item]
      return HttpResponse.json(item, { status: 201 })
    }),
    http.delete('/api/plans/items/:id', ({ params }) => {
      plans.items = plans.items.filter(({ id }) => id !== Number(params.id))
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const onToast = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlanSheet bed={bed} onToast={onToast} onClose={vi.fn()} />
    </QueryClientProvider>,
  )
  return { sent, onToast, plans }
}

const emptyBed = () => ({ ...plantedBeds(demoFarm).beds[1], plantings: [] })
const square = (x: number, y: number) => screen.getByRole('button', { name: new RegExp(`^Row ${y}, column ${x}\\b`) })
const marks = (name: string) => screen.getByRole('grid', { name: 'Bed squares' }).querySelectorAll(`[data-crop="${name}"]`)
const item = (bed: FarmBed, over: Partial<PlanItem>): PlanItem => ({
  id: 1, season: '2026-spring', decoration_id: bed.decoration_id, catalogue_key: 'tomato', x: 0, y: 0, w: 1, h: 1, count: 1, ...over,
})

test('the plan opens on the next season and draws only that season’s crops, not what the bed grows now', async () => {
  const bed = plantedBeds(demoFarm).beds[1]
  planned(bed, [item(bed, {}), item(bed, { id: 2, season: '2026-summer', catalogue_key: 'basil', x: 1 })])

  expect(await screen.findByText('Spring 2026')).toBeInTheDocument()
  expect(screen.getByRole('radio', { name: 'Spring' })).toBeChecked()
  await vi.waitFor(() => expect(marks('Tomato')).toHaveLength(1))
  expect(marks('Basil')).toHaveLength(0)
  expect(marks('Radish')).toHaveLength(0)
  expect(square(2, 1)).toHaveAccessibleName(/free/)
})

test('switching season shows that season’s plan', async () => {
  const bed = emptyBed()
  planned(bed, [item(bed, {}), item(bed, { id: 2, season: '2026-summer', catalogue_key: 'basil', x: 1 })])
  const user = userEvent.setup()

  await user.click(await screen.findByRole('radio', { name: 'Summer' }))

  expect(screen.getByText('Summer 2026')).toBeInTheDocument()
  await vi.waitFor(() => expect(marks('Basil')).toHaveLength(1))
  expect(marks('Tomato')).toHaveLength(0)
})

test('picking free squares and a crop adds it to the season’s plan', async () => {
  const bed = emptyBed()
  const { sent, onToast } = planned(bed, [])
  const user = userEvent.setup()

  await user.click(await screen.findByRole('radio', { name: 'Autumn' }))
  await user.click(square(2, 1))
  await user.click(await screen.findByRole('radio', { name: /Carrot/ }))
  expect(screen.getByText('16 plants, 16 to a square.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Add Carrot to the plan' }))

  await vi.waitFor(() => expect(sent).toHaveLength(1))
  expect(sent[0]).toEqual({ season: '2026-autumn', decoration_id: bed.decoration_id, catalogue_key: 'carrot', x: 1, y: 0, w: 1, h: 1 })
  expect(onToast).toHaveBeenCalledWith('Carrot planned for autumn: 16 plants.')
  await vi.waitFor(() => expect(marks('Carrot')).toHaveLength(1))
  expect(screen.queryByRole('region', { name: 'Plan these squares' })).not.toBeInTheDocument()
})

test('a planned crop is seen with a tap and taken out of the plan', async () => {
  const bed = emptyBed()
  const { plans } = planned(bed, [item(bed, { count: 1 })])
  const user = userEvent.setup()

  await vi.waitFor(() => expect(marks('Tomato')).toHaveLength(1))
  await user.click(square(1, 1))
  const card = screen.getByRole('region', { name: 'Tomato' })
  expect(within(card).getByText('1 plant over 1 x 1 ft')).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: 'Take out of the plan' }))

  await vi.waitFor(() => expect(marks('Tomato')).toHaveLength(0))
  expect(plans.items).toEqual([])
})

test('squares already in the season’s plan are refused before anything is sent', async () => {
  const bed = emptyBed()
  const { sent } = planned(bed, [item(bed, {})])
  const user = userEvent.setup()
  await vi.waitFor(() => expect(marks('Tomato')).toHaveLength(1))
  document.elementFromPoint = () => square(1, 1)
  onTestFinished(() => void Reflect.deleteProperty(document, 'elementFromPoint'))

  fireEvent.pointerDown(square(2, 1))
  fireEvent.pointerMove(square(2, 1), { buttons: 1 })
  fireEvent.pointerUp(square(2, 1))
  await user.click(await screen.findByRole('radio', { name: /Carrot/ }))
  expect(screen.getByText('Some of those squares are already in the plan.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add Carrot to the plan' })).toBeDisabled()
  expect(sent).toEqual([])
})

const grew = (bed: FarmBed, over: Partial<Grown>): Grown => ({
  decoration_id: bed.decoration_id, catalogue_key: 'tomato', name: 'Tomato', family: 'Solanaceae', x: 0, y: 0, w: 2, h: 1,
  started: '2025-06-10', season: '2025-summer', ...over,
})

test('a crop whose family grew on the chosen squares carries a quiet rotation line and its source, and is not blocked', async () => {
  const bed = emptyBed()
  planned(bed, [], [grew(bed, {})])
  const user = userEvent.setup()

  await user.click(await screen.findByRole('radio', { name: 'Summer' }))
  await user.click(square(2, 1))
  await user.click(await screen.findByRole('radio', { name: /^Tomato/ }))

  expect(screen.getByText(/Tomato grew here last summer; the same family, Solanaceae\./)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Why rotate' })).toHaveAttribute('href', SOURCE)
  expect(screen.getByRole('button', { name: 'Add Tomato to the plan' })).toBeEnabled()

  await user.click(screen.getByRole('radio', { name: /^Lettuce/ }))
  expect(screen.queryByText(/grew here/)).not.toBeInTheDocument()
})

test('no rotation line for another square, another bed or a crop grown longer ago than the sourced years', async () => {
  const bed = emptyBed()
  planned(bed, [], [
    grew(bed, { x: 2 }),
    grew(bed, { decoration_id: bed.decoration_id + 1 }),
    grew(bed, { started: '2023-05-31', season: '2023-spring' }),
  ])
  const user = userEvent.setup()

  await user.click(await screen.findByRole('radio', { name: 'Summer' }))
  await user.click(square(1, 1))
  await user.click(await screen.findByRole('radio', { name: /^Tomato/ }))

  expect(screen.getByRole('button', { name: 'Add Tomato to the plan' })).toBeEnabled()
  expect(screen.queryByText(/grew here/)).not.toBeInTheDocument()
})
