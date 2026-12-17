import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import App from '../App'
import { CROPS, plantedBeds, todayPot } from '../test/beds'
import { demoFarm, demoGarden, demoToday, server } from '../test/handlers'
import { bridge } from './bridge'
import { startFarm } from './FarmScene3D'

vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => () => {}) }))
vi.mock('../world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))
vi.mock('../components/plantThumbs', () => ({ plantThumb: () => null, modelThumb: () => null }))

const tomato = CROPS[2]

afterEach(() => server.events.removeAllListeners())

function serveTrial() {
  const farm = plantedBeds(demoFarm)
  const bed = { ...farm.beds[1], plantings: [] }
  bed.trial = {
    plantings: [
      {
        id: 1, catalogue_key: tomato.key, name: tomato.name, category: tomato.category, model: tomato.model, form: tomato.form, look: tomato.look,
        x: 0, y: 0, w: 1, h: 1, count: 1, sown_on: null, planted_out_on: '2026-06-01', up_on: '2026-05-20', stage: 'seedling',
        days: 14, grown_days: 9, expected: null, stress: [], stressed: null, verdict: null, reasons: [],
      },
    ],
  }
  farm.beds[1] = bed
  farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, plants: [] } : pot))
  const today = { ...demoToday, areas: [...demoToday.areas, { ...demoToday.areas[0], id: bed.area_id, pots: [todayPot(farm, bed)] }] }
  const written: string[] = []
  server.events.on('request:start', ({ request }) => {
    if (request.method !== 'GET') written.push(`${request.method} ${new URL(request.url).pathname}`)
  })
  const planted: unknown[] = []
  server.use(
    http.get('/api/farm', () => HttpResponse.json(farm)),
    http.get('/api/today', () => HttpResponse.json(today)),
    http.post('/api/areas/:id/pots', async ({ request }) => {
      planted.push(await request.json())
      return HttpResponse.json(demoGarden.areas[0].pots[0], { status: 201 })
    }),
  )
  return { bed, written, planted }
}

test('Grow it for real takes the trial’s plant to Arrange, where the next spot planted opens the picker on it', async () => {
  const { bed, written, planted } = serveTrial()
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const user = userEvent.setup({ pointerEventsCheck: 0 })
  await waitFor(() => expect(startFarm).toHaveBeenCalled(), { timeout: 5000 })
  await screen.findByRole('navigation', { name: 'Game' }, { timeout: 5000 })

  await act(() => bridge.emit('interact', { kind: 'plant', potId: bed.pot_id }))
  await user.click(await screen.findByRole('button', { name: /^Row 1, column 1\b/ }))
  await user.click(within(screen.getByRole('region', { name: 'Tomato' })).getByRole('button', { name: 'Grow it for real' }))

  expect(await screen.findByText('Drag across free squares to plant Tomato, or tap a pot to add it there.')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Tomato' })).not.toBeInTheDocument()
  await act(() => bridge.emit('select-cells', { areaId: 1, x: 1, y: 0, w: 1, h: 1 }))
  await user.click(screen.getByRole('button', { name: 'Plant Tomato here' }))
  const picker = within(await screen.findByRole('dialog', { name: /^Plant in / }))
  expect(picker.getByText('Tomato')).toBeInTheDocument()
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  await waitFor(() => expect(planted).toEqual([{ x: 1, y: 0, w: 1, h: 1, size: 'M', plant: { catalogue_key: tomato.key, stage: 'growing' } }]))
  expect(written.filter((one) => one.includes('/trials'))).toEqual([])
  expect(await screen.findByText('Drag across free squares to plant. Drag a pot or decoration to move it, or tap it to change it.')).toBeInTheDocument()
  server.events.removeAllListeners()
})
