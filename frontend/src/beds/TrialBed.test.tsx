import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { FarmBed, TrialPlanting, TrialPlantingIn } from '../api/types'
import { CROPS, plantedBeds, todayPot } from '../test/beds'
import { demoFarm, server } from '../test/handlers'
import { BedSheet } from './BedSheet'
import { trialCrops } from './bedModel'
import { trialLine } from './TrialBed'

const DAY = '2026-01-15'
const [radish, , tomato] = CROPS

const trialOf = (crop: (typeof CROPS)[number], more: Partial<TrialPlanting>): TrialPlanting => ({
  id: 1, catalogue_key: crop.key, name: crop.name, category: crop.category, model: crop.model, form: crop.form, look: crop.look,
  x: 0, y: 0, w: 1, h: 1, count: 1, sown_on: null, planted_out_on: '2026-01-01', up_on: '2025-12-20', stage: 'seedling',
  days: 14, grown_days: 9, expected: 'first fruit around March 10', ...more,
})

function open(trial: FarmBed['trial'], plantings = false, onGrow = vi.fn()) {
  const farm = plantedBeds(demoFarm)
  const bed = { ...farm.beds[1], plantings: plantings ? farm.beds[1].plantings : [], trial }
  farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id && !plantings ? { ...pot, plants: [] } : pot))
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BedSheet bed={bed} pot={todayPot(farm, bed)} quests={[]} day={DAY} timezone="America/Chicago" greenhouse={false} onToast={vi.fn()} onPaid={vi.fn()} onClose={vi.fn()} onGrow={onGrow} />
    </QueryClientProvider>,
  )
  return bed
}

const square = (x: number, y: number) => screen.getByRole('button', { name: new RegExp(`^Row ${y}, column ${x}\\b`) })

test('an empty vegetable bed offers to become the trial bed, and a planted one does not', async () => {
  const asked: string[] = []
  server.use(http.put('/api/trials/:id', ({ params }) => (asked.push(String(params.id)), new HttpResponse(null, { status: 204 }))))
  const bed = open(null)

  await userEvent.setup().click(screen.getByRole('button', { name: 'Make it a trial bed' }))

  await vi.waitFor(() => expect(asked).toEqual([String(bed.decoration_id)]))
})

test('a planted vegetable bed is never offered as a trial bed', () => {
  open(null, true)

  expect(screen.queryByRole('button', { name: 'Make it a trial bed' })).not.toBeInTheDocument()
})

test('an empty trial bed says it is the farm’s, apart from the garden, and can go back to a vegetable bed', async () => {
  let ended = false
  server.use(http.delete('/api/trials/:id', () => ((ended = true), new HttpResponse(null, { status: 204 }))))
  open({ plantings: [] })

  expect(screen.getByText("Trial bed · the farm's")).toBeInTheDocument()
  expect(screen.getByText(/never part of your garden's record/)).toBeInTheDocument()
  expect(screen.getByText('0 trials')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Care' })).not.toBeInTheDocument()
  await userEvent.setup().click(screen.getByRole('button', { name: 'Make it a vegetable bed again' }))
  await vi.waitFor(() => expect(ended).toBe(true))
})

test('a trial shows in its squares, and tapping it tells how the garden’s weather has grown it', async () => {
  open({ plantings: [trialOf(tomato, { x: 1, y: 1 })] })

  expect(screen.queryByRole('button', { name: 'Make it a vegetable bed again' })).not.toBeInTheDocument()
  await userEvent.setup().click(square(2, 2))

  const card = screen.getByRole('region', { name: 'Tomato' })
  expect(within(card).getByText('Planted out Jan 1 · Seedling · 9 of 14 days warm enough to grow in full')).toBeInTheDocument()
  expect(within(card).getByText('On this weather: first fruit around March 10.')).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: 'Clear this trial' })).toBeInTheDocument()
})

test('Grow it for real hands on the trial’s catalogue plant', async () => {
  const onGrow = vi.fn()
  open({ plantings: [trialOf(tomato, { x: 1, y: 1 })] }, false, onGrow)

  const user = userEvent.setup()
  await user.click(square(2, 2))
  await user.click(within(screen.getByRole('region', { name: 'Tomato' })).getByRole('button', { name: 'Grow it for real' }))

  expect(onGrow).toHaveBeenCalledWith({ key: tomato.key, name: tomato.name, model: tomato.model, form: tomato.form, look: tomato.look })
})

test('picking free squares and a plant starts a trial going in today', async () => {
  const sent: TrialPlantingIn[] = []
  server.use(
    http.get('/api/trials/plants', () => HttpResponse.json(CROPS)),
    http.post('/api/trials/:id/plantings', async ({ request }) => {
      sent.push((await request.json()) as TrialPlantingIn)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  open({ plantings: [] })
  const user = userEvent.setup()

  await user.click(square(2, 3))
  await user.click(await screen.findByRole('radio', { name: /Radish/ }))
  await user.click(screen.getByRole('radio', { name: 'Seeds' }))
  expect(screen.getByText('16 plants, 16 to a square, going in today.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Try Radish here' }))

  await vi.waitFor(() => expect(sent).toEqual([{ catalogue_key: 'radish', x: 1, y: 2, w: 1, h: 1, start: 'sow' }]))
})

test('a trial not up yet says when it should come up', () => {
  const sown = trialOf(radish, { sown_on: '2026-01-12', planted_out_on: null, up_on: '2026-01-19', stage: null, days: 3, expected: null })

  expect(trialLine(sown, DAY)).toBe('Sown Jan 12 · up around Jan 19')
})

test('the bed model draws a trial once it is up, at the stage its weather grew it to, apart from the garden’s plants', () => {
  const bed = { ...plantedBeds(demoFarm).beds[1], trial: { plantings: [trialOf(tomato, { id: 4, stage: 'growing' }), trialOf(radish, { id: 5, stage: null })] } }

  expect(trialCrops(bed)).toEqual([
    {
      planting: { plant_id: -4, x: 0, y: 0, w: 1, h: 1, count: 1 },
      plant: { id: -4, stage: 'growing', deciduous: false, catalogue_key: 'tomato', model: 'tomato', form: 'staked_vine', look: tomato.look },
    },
  ])
})
