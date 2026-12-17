import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { FarmBed, TrialPlanting, TrialPlantingIn, TrialRecord, TrialStress } from '../api/types'
import { CROPS, plantedBeds, todayPot } from '../test/beds'
import { demoFarm, server } from '../test/handlers'
import { BedSheet } from './BedSheet'
import { trialCrops } from './bedModel'
import { stressReason, stressTally, trialLine } from './TrialBed'

const DAY = '2026-01-15'
const [radish, , tomato] = CROPS

const trialOf = (crop: (typeof CROPS)[number], more: Partial<TrialPlanting>): TrialPlanting => ({
  id: 1, catalogue_key: crop.key, name: crop.name, category: crop.category, model: crop.model, form: crop.form, look: crop.look,
  x: 0, y: 0, w: 1, h: 1, count: 1, sown_on: null, planted_out_on: '2026-01-01', up_on: '2025-12-20', stage: 'seedling',
  days: 14, grown_days: 9, expected: 'first fruit around March 10', stress: [], stressed: null, verdict: null, reasons: [], ...more,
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
      plant: { id: -4, stage: 'growing', deciduous: false, catalogue_key: 'tomato', model: 'tomato', form: 'staked_vine', look: tomato.look, pose: null },
    },
  ])
})

test('a trial past its limits today is drawn frost-dulled after a cold night and drooped in heat or wind', () => {
  const bed = (stressed: TrialPlanting['stressed']) => ({ ...plantedBeds(demoFarm).beds[1], trial: { plantings: [trialOf(tomato, { stressed })] } })

  const limits: TrialPlanting['stressed'][] = [null, 'cold', 'heat', 'wind']

  expect(limits.map((stressed) => trialCrops(bed(stressed))[0].plant.pose)).toEqual([null, 'frosted', 'drooped', 'drooped'])
})

const stress = (on: string, limit: TrialStress['limit'], figure: number, bound: number): TrialStress => ({ on, limit, figure, bound })

test('each stress reason names the day, the figure and the limit, whole unless rounding lands on the limit', () => {
  expect(stressReason(stress('2026-03-03', 'cold', 38.2, 45))).toBe('Down to 38°F on Mar 3; its limit is 45°F')
  expect(stressReason(stress('2026-07-09', 'heat', 97.6, 90))).toBe('Up to 98°F on Jul 9; its limit is 90°F')
  expect(stressReason(stress('2026-04-02', 'wind', 41, 25))).toBe('Gusts to 41 mph on Apr 2; its limit is 25 mph')
  expect(stressReason(stress('2026-03-04', 'cold', 44.6, 45))).toBe('Down to 44.6°F on Mar 4; its limit is 45°F')
  expect(stressTally([stress('2026-03-03', 'cold', 38, 45), stress('2026-03-04', 'cold', 40, 45), stress('2026-04-02', 'wind', 41, 25)])).toBe(
    '2 cold nights, 1 gusty day',
  )
})

test('a trial card lists its days past its limits newest first, says today’s stress, and keeps the plant in the bed', async () => {
  const days = Array.from({ length: 7 }, (_, n) => stress(`2026-01-0${n + 2}`, 'cold', 30 + n, 45))
  open({ plantings: [trialOf(tomato, { stress: [...days, stress(DAY, 'wind', 41, 25)], stressed: 'wind' })] })

  await userEvent.setup().click(square(1, 1))

  const card = screen.getByRole('region', { name: 'Tomato' })
  expect(within(card).getByText('Buffeted by the wind today.')).toBeInTheDocument()
  const list = within(card).getByRole('region', { name: 'Weather past its limits' })
  expect(within(list).getByText('Past its limits: 7 cold nights, 1 gusty day')).toBeInTheDocument()
  expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'Gusts to 41 mph on Jan 15; its limit is 25 mph',
    'Down to 36°F on Jan 8; its limit is 45°F',
    'Down to 35°F on Jan 7; its limit is 45°F',
    'Down to 34°F on Jan 6; its limit is 45°F',
    'Down to 33°F on Jan 5; its limit is 45°F',
  ])
  expect(within(list).getByText('and 3 more before')).toBeInTheDocument()
  expect(within(card).getByRole('button', { name: 'Clear this trial' })).toBeInTheDocument()
})

test('a trial with no day past its limits says so', async () => {
  open({ plantings: [trialOf(tomato, {})] })

  await userEvent.setup().click(square(1, 1))

  expect(within(screen.getByRole('region', { name: 'Tomato' })).getByText('No night, heat or gust past its limits since it went in.')).toBeInTheDocument()
})

const RECORDS: TrialRecord[] = [
  {
    id: 2, catalogue_key: 'tomato', name: 'Tomato', model: tomato.model, form: tomato.form, look: tomato.look, count: 2,
    sown_on: null, planted_out_on: '2025-06-01', ended_on: '2025-09-10', verdict: 'heat',
    reasons: ['Ready to harvest at 80 days old; typically 60 to 85 days', '9 days above its 95°F limit, up to 103°F'],
  },
  { id: 1, catalogue_key: 'gone-plant', name: 'Old melon', model: null, form: null, look: null, count: 1, sown_on: '2025-04-01', planted_out_on: null, ended_on: '2025-05-01', verdict: 'unfinished', reasons: [] },
]

test('a trial at harvest age shows its verdict and reasons, and ending it keeps the record', async () => {
  let ended = ''
  server.use(
    http.post('/api/trials/:id/plantings/:trialId/end', ({ params }) => ((ended = String(params.trialId)), new HttpResponse(null, { status: 204 }))),
  )
  open({ plantings: [trialOf(tomato, { id: 7, verdict: 'cold', reasons: ['4 nights below its 50°F limit, down to 38°F'] })] })
  const user = userEvent.setup()

  await user.click(square(1, 1))
  const card = screen.getByRole('region', { name: 'Tomato' })
  expect(within(card).getByText('Struggled in the cold')).toBeInTheDocument()
  expect(within(card).getByText('4 nights below its 50°F limit, down to 38°F')).toBeInTheDocument()
  await user.click(within(card).getByRole('button', { name: 'End this trial' }))
  await user.click(within(card).getByRole('button', { name: 'End and keep it' }))

  await vi.waitFor(() => expect(ended).toBe('7'))
})

test('a trial short of harvest age shows no verdict yet', async () => {
  open({ plantings: [trialOf(tomato, {})] })

  await userEvent.setup().click(square(1, 1))

  expect(screen.queryByText(/Grew|Struggled|Ended before/)).not.toBeInTheDocument()
})

test('past trials are listed with their verdicts and reasons, latest first, as the farm’s', async () => {
  server.use(http.get('/api/trials/records', () => HttpResponse.json(RECORDS)))
  open({ plantings: [] })

  const past = await screen.findByRole('region', { name: 'Past trials' })
  const [tomatoRow, melonRow] = within(past).getAllByRole('article')
  expect(within(past).getByText("Past trials · the farm's")).toBeInTheDocument()
  expect(within(tomatoRow).getByText('Struggled in the heat')).toBeInTheDocument()
  expect(within(tomatoRow).getByText('2 plants · Planted out Jun 1, 2025 · ended Sep 10, 2025')).toBeInTheDocument()
  expect(within(tomatoRow).getByText('9 days above its 95°F limit, up to 103°F')).toBeInTheDocument()
  expect(within(melonRow).getByText('Ended before harvest')).toBeInTheDocument()
  expect(melonRow.querySelector('[data-crop]')).toBeNull()
})

test('with no past trials the list is not shown', async () => {
  open({ plantings: [] })

  await screen.findByText('0 trials')
  expect(screen.queryByRole('region', { name: 'Past trials' })).not.toBeInTheDocument()
})
