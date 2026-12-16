import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { demoGreenhouseFarm, demoSowingCalendar, server } from '../test/handlers'
import { SowingCalendar } from './SowingCalendar'

const page = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <SowingCalendar />
    </QueryClientProvider>,
  )

test('each plant he grows gets its sowing dates from his measured frosts', async () => {
  page()

  const tomato = await screen.findByRole('listitem', { name: 'Tomato' })
  expect(within(tomato).getByText('Sow indoors Mar 7, plant out from Apr 19')).toBeInTheDocument()
  expect(within(tomato).getByText('Sow outdoors Apr 19 to Jul 5')).toBeInTheDocument()
  const okra = screen.getByRole('listitem', { name: 'Okra' })
  expect(within(okra).queryByText(/Sow indoors/)).not.toBeInTheDocument()
  expect(within(okra).getByText('Sow outdoors Apr 19 to Aug 25')).toBeInTheDocument()
  expect(screen.getByText('Measured Apr 18, 2025')).toBeInTheDocument()
  expect(screen.getByText('Oct 27')).toBeInTheDocument()
  expect(screen.getByText(/Your 2026 dates, counted from the frosts your garden measured/)).toBeInTheDocument()
  expect(within(tomato).getByText(/Comes up in 5 to 12 days, ready to plant out 30 to 56 days from sowing, first harvest 82 to 146 days/)).toBeInTheDocument()
  expect(within(tomato).getByRole('link', { name: 'hgic.clemson.edu' })).toHaveAttribute('href', 'https://hgic.clemson.edu/factsheet/tomato/')
  expect(screen.queryByRole('button', { name: 'Sow in a tray' })).not.toBeInTheDocument()
})

test('a season too short for the crop says so instead of naming an outdoor window', async () => {
  const [, , tomato] = demoSowingCalendar.rows
  server.use(
    http.get('/api/almanac/sowing', () =>
      HttpResponse.json({ ...demoSowingCalendar, rows: [{ ...tomato, direct_from: null, direct_until: null, short: true }] }),
    ),
  )
  page()

  expect(await screen.findByText('Its 82 to 146 days to harvest outrun your frost-free days, so no outdoor sowing; start it indoors')).toBeInTheDocument()
  expect(screen.queryByText(/Sow outdoors/)).not.toBeInTheDocument()
})

test('before a spring is measured through it names no dates and shows the catalogue timings', async () => {
  const unknown = { state: 'unknown', measured: null, on: null }
  server.use(
    http.get('/api/almanac/sowing', () =>
      HttpResponse.json({
        ...demoSowingCalendar,
        spring: unknown,
        autumn: unknown,
        rows: demoSowingCalendar.rows.map((row) => ({ ...row, sow_indoors: null, transplant: null, direct_from: null, direct_until: null })),
      }),
    ),
  )
  page()

  expect(await screen.findByText(/Dates come once your garden has measured a spring through to its last frost/)).toBeInTheDocument()
  expect(screen.getAllByText('Not yet')).toHaveLength(2)
  expect(screen.queryByText(/Sow indoors|Sow outdoors/)).not.toBeInTheDocument()
  expect(screen.queryByRole('list', { name: 'What the colours mean' })).not.toBeInTheDocument()
  expect(screen.getAllByText("The catalogue's timings")).toHaveLength(3)
})

test('a plant he plans joins the calendar marked as planned', async () => {
  const asked: (string | null)[] = []
  server.use(
    http.get('/api/catalogue', () =>
      HttpResponse.json([{ key: 'spinach', name: 'Spinach', scientific_name: 'Spinacia oleracea', category: 'leafy_herb', light: 'part_sun', model: null, form: 'bushy_herb', look: {} }]),
    ),
    http.get('/api/almanac/sowing', ({ request }) => {
      const plan = new URL(request.url).searchParams.get('plan')
      asked.push(plan)
      const spinach = { ...demoSowingCalendar.rows[1], key: 'spinach', name: 'Spinach', growing: false, direct_until: '2026-09-14' }
      return HttpResponse.json(plan ? { ...demoSowingCalendar, rows: [...demoSowingCalendar.rows, spinach] } : demoSowingCalendar)
    }),
  )
  page()

  await userEvent.type(await screen.findByRole('textbox', { name: 'Plan another plant' }), 'spin')
  await userEvent.click(await screen.findByRole('button', { name: 'Spinach' }))

  const spinach = await screen.findByRole('listitem', { name: 'Spinach' })
  expect(within(spinach).getByText('Planning')).toBeInTheDocument()
  expect(within(spinach).getByText('Sow outdoors Apr 19 to Sep 14')).toBeInTheDocument()
  expect(within(screen.getByRole('listitem', { name: 'Tomato' })).queryByText('Planning')).not.toBeInTheDocument()
  expect(asked).toEqual([null, 'spinach'])
})

test('a plan the catalogue cannot time keeps the calendar and says why', async () => {
  server.use(
    http.get('/api/catalogue', () =>
      HttpResponse.json([{ key: 'monstera', name: 'Monstera', scientific_name: 'Monstera deliciosa', category: 'generic', light: 'part_sun', model: null, form: 'broadleaf_tropical', look: {} }]),
    ),
    http.get('/api/almanac/sowing', ({ request }) =>
      new URL(request.url).searchParams.get('plan')
        ? HttpResponse.json({ detail: 'The catalogue has no sowing timings for that plant.' }, { status: 422 })
        : HttpResponse.json(demoSowingCalendar),
    ),
  )
  page()

  await userEvent.type(await screen.findByRole('textbox', { name: 'Plan another plant' }), 'mons')
  await userEvent.click(await screen.findByRole('button', { name: 'Monstera' }))

  expect(await screen.findByText('The catalogue has no sowing timings for that plant.')).toBeInTheDocument()
  expect(screen.getByRole('listitem', { name: 'Tomato' })).toBeInTheDocument()
})

test('with the greenhouse built a row sows its seeds into the first tray with room', async () => {
  let sown: { tray: string; body: unknown } | null = null
  server.use(
    http.get('/api/farm', () => HttpResponse.json(demoGreenhouseFarm)),
    http.post('/api/greenhouse/trays/:id/sowings', async ({ params, request }) => {
      sown = { tray: String(params.id), body: await request.json() }
      return HttpResponse.json({ plant_id: 900, first_cell: 16 }, { status: 201 })
    }),
  )
  page()

  const tomato = await screen.findByRole('listitem', { name: 'Tomato' })
  await userEvent.click(await within(tomato).findByRole('button', { name: 'Sow in a tray' }))
  expect(within(tomato).getByText('Tray 1')).toBeInTheDocument()
  await userEvent.click(within(tomato).getByRole('button', { name: 'Fewer cells' }))
  await userEvent.click(within(tomato).getByRole('button', { name: 'Sow 5 cells today' }))

  expect(await within(tomato).findByText('Sown in Tray 1, 5 cells.')).toBeInTheDocument()
  expect(sown).toEqual({ tray: '301', body: { catalogue_key: 'tomato', cells: 5 } })
})
