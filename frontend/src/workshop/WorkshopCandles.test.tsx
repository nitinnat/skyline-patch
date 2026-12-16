import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { expect, test, vi } from 'vitest'
import type { Candle } from '../api/types'
import { demoCandles, demoFarm, server } from '../test/handlers'
import { WorkshopCandles } from './WorkshopCandles'

const shown = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WorkshopCandles />
    </QueryClientProvider>,
  )

const candle = (over: Partial<Candle>): Candle => ({ id: 4, poured_on: '2026-06-10', ready_on: '2026-06-11', ready: true, decoration_id: null, ...over })

test('the wax of the collected honey is shown with its cited ratio, and a Pour while there is enough', async () => {
  let poured = 0
  server.use(
    http.post('/api/workshop/candles', () => {
      poured += 1
      return HttpResponse.json(candle({ ready: false }), { status: 201 })
    }),
  )
  shown()

  const section = within(await screen.findByRole('region', { name: 'Candles' }))
  expect(section.getByText('Beeswax 2.9 oz')).toBeInTheDocument()
  expect(section.getByText('From 12 jars of honey collected. A candle takes 2 oz.')).toBeInTheDocument()
  expect(section.getByText(/the farm takes 1.5 lb, counting each jar as a pound/)).toBeInTheDocument()
  expect(section.getByRole('link', { name: 'USU Extension' })).toHaveAttribute('href', demoCandles.source)

  await userEvent.click(section.getByRole('button', { name: 'Pour' }))
  await vi.waitFor(() => expect(poured).toBe(1))
})

test('with too little wax there is nothing to pour, and no honey yet says where wax comes from', async () => {
  server.use(http.get('/api/workshop/candles', () => HttpResponse.json({ ...demoCandles, jars: 0, wax_oz: 0 })))
  shown()

  expect(await screen.findByText('Collect honey from the hive and its wax comes here.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Pour' })).toBeDisabled()
})

test('a candle cures a day, is set out to the shed, and says where it is', async () => {
  const out: string[] = []
  const placed = { id: 9, item_key: 'beeswax_candles', x: 6, y: 16, turns: 0 }
  server.use(
    http.get('/api/workshop/candles', () =>
      HttpResponse.json({ ...demoCandles, candles: [candle({ id: 1, ready: false }), candle({}), candle({ id: 5, decoration_id: 9 })] }),
    ),
    http.get('/api/farm', () => HttpResponse.json({ ...demoFarm, decorations: [...demoFarm.decorations, placed] })),
    http.post('/api/workshop/candles/:id/set-out', ({ params }) => {
      out.push(String(params.id))
      return HttpResponse.json(candle({ decoration_id: 10 }))
    }),
  )
  shown()

  const rows = await screen.findAllByRole('listitem')
  expect(rows[0]).toHaveTextContent('Curing, ready tomorrow')
  await vi.waitFor(() => expect(rows[2]).toHaveTextContent('On the farm'))

  await userEvent.click(within(rows[1]).getByRole('button', { name: 'Set out' }))
  await vi.waitFor(() => expect(out).toEqual(['4']))
})
