import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import type { FarmBed, SeedPacket, TodayArea, TodayOut } from '../api/types'
import { flashBed } from '../beds/bedFlash'
import { demoGreenhouseFarm, demoToday, server } from '../test/handlers'
import { GreenhouseSheet } from './GreenhouseSheet'

vi.mock('../beds/bedFlash', () => ({ flashBed: vi.fn() }))

const [frontYard] = demoToday.areas
const emptyPot = (id: number) => ({ ...frontYard.pots[0], id, size: 'L' as const, plants: [] })
const spot = (id: number, name: string, more: Partial<TodayArea>): TodayArea => ({ ...frontYard, id, name, pots: [emptyPot(id + 10)], ...more })
const bed: FarmBed = { decoration_id: 7, pot_id: 103, area_id: 93, name: 'Vegetable bed', sun: 'S', w: 4, h: 4, max_w: 4, max_h: 4, plantings: [], trial: null }
const today: TodayOut = {
  ...demoToday,
  day: '2026-01-15',
  areas: [
    ...demoToday.areas,
    spot(90, 'Greenhouse', { kind: 'nursery' }),
    spot(91, 'North wall', { sun: 'N' }),
    spot(92, 'Back step', { sun: 'SW' }),
    spot(93, 'Vegetable bed', { kind: 'bed' }),
  ],
  quests: [...demoToday.quests, { ...demoToday.quests[0], id: 77, kind: 'water', pot_id: 302, status: 'open' }],
}

function open(props: Partial<Parameters<typeof GreenhouseSheet>[0]> = {}) {
  const posted: { path: string; body: unknown }[] = []
  server.use(
    http.post('/api/greenhouse/*', async ({ request }) => {
      posted.push({ path: new URL(request.url).pathname, body: await request.text().then((text) => (text ? JSON.parse(text) : null)) })
      if (request.url.endsWith('/sprouted')) return new HttpResponse(null, { status: 204 })
      return HttpResponse.json(request.url.endsWith('/plant-out') ? { plant_id: 404, planted: 4, left: 8 } : {})
    }),
  )
  render(
    <MemoryRouter>
      <QueryClientProvider client={new QueryClient()}>
        <GreenhouseSheet farm={{ ...demoGreenhouseFarm, beds: [bed] }} today={today} onCare={() => {}} onToast={() => {}} onClose={() => {}} {...props} />
      </QueryClientProvider>
    </MemoryRouter>,
  )
  return { page: within(screen.getByRole('dialog', { name: 'Greenhouse' })), posted }
}

test('each tray lists its sowings, when they should come up and when they will be ready, and which tray wants water', () => {
  const { page } = open()
  const first = within(page.getByRole('region', { name: 'Tray 1' }))

  expect(first.getByText('Sprouts expected around Jan 24')).toBeInTheDocument()
  expect(first.getByText('Up, and ready to pot up around Feb 10')).toBeInTheDocument()
  expect(first.getByText('Waiting for sprouts')).toBeInTheDocument()
  expect(first.queryByText('Due for water')).not.toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Tray 6' })).getByText('Due for water')).toBeInTheDocument()
  expect(page.getByText('2 trays of 8 on the benches')).toBeInTheDocument()
})

test('a tray walked up to inside comes first', () => {
  const { page } = open({ focus: 302 })

  expect(page.getAllByRole('region').map((region) => region.getAttribute('aria-label'))).toEqual(['Tray 6', 'Tray 1'])
})

test("saying seeds are up, and adding a tray, go to the greenhouse", async () => {
  const user = userEvent.setup()
  const { page, posted } = open()

  await user.click(within(page.getByRole('region', { name: 'Tray 1' })).getAllByRole('button', { name: "They're up" })[0])
  await user.click(page.getByRole('button', { name: 'Add a tray' }))

  await waitFor(() => expect(posted.map(({ path }) => path)).toEqual(['/api/greenhouse/sowings/401/sprouted', '/api/greenhouse/trays']))
})

test('sowing picks real seeds from the catalogue, the cells they fill and the day they were sown', async () => {
  const user = userEvent.setup()
  const { page, posted } = open()
  const tray = within(page.getByRole('region', { name: 'Tray 1' }))

  await user.click(tray.getByRole('button', { name: 'Sow seeds' }))
  await user.type(tray.getByRole('textbox', { name: 'Search for the seeds you sowed' }), 'mi')
  await user.click(await tray.findByRole('button', { name: /^Mint/ }))
  await user.type(tray.getByRole('textbox', { name: 'Variety (optional)' }), 'Moroccan')
  await user.click(tray.getByRole('button', { name: 'Fewer cells' }))
  await user.click(tray.getByRole('button', { name: 'Sow 5 cells' }))

  await waitFor(() =>
    expect(posted).toEqual([
      { path: '/api/greenhouse/trays/301/sowings', body: { catalogue_key: 'mint', variety: 'Moroccan', cells: 5, sown_on: '2026-01-15' } },
    ]),
  )
})

const basil = frontYard.pots[0].plants[0]
const packet: SeedPacket = {
  log_id: 12,
  saved_on: '2025-09-20',
  parent: { ...basil, name: 'Basil', variety: 'Genovese', growing: true },
  viability: { low: 3, high: 5, sources: ['https://my.ucanr.edu/sites/ucmgnevada/files/403269.pdf'] },
  sown: 1,
}

test('the seed tin lists each saved packet with its year and how long such seed keeps, with its source', async () => {
  server.use(http.get('/api/seed-tin', () => HttpResponse.json([packet, { ...packet, log_id: 13, viability: null, sown: 0 }])))
  const { page } = open()

  const tin = within(await page.findByRole('region', { name: 'Seed tin' }))
  const [first, second] = tin.getAllByRole('listitem')
  expect(within(first).getByText('Basil Genovese')).toBeInTheDocument()
  expect(within(first).getByText('Saved 2025 · Sown once')).toBeInTheDocument()
  expect(within(first).getByText(/Typically keeps 3 to 5 years, stored cool and dry/)).toBeInTheDocument()
  expect(within(first).getByRole('link', { name: 'my.ucanr.edu' })).toHaveAttribute('href', packet.viability?.sources[0])
  expect(within(second).getByText('Saved 2025')).toBeInTheDocument()
  expect(within(second).queryByText(/Typically keeps/)).not.toBeInTheDocument()
})

test('a tray sows from a packet in the seed tin', async () => {
  server.use(http.get('/api/seed-tin', () => HttpResponse.json([packet])))
  const user = userEvent.setup()
  const { page, posted } = open()
  const tray = within(page.getByRole('region', { name: 'Tray 1' }))

  await user.click(tray.getByRole('button', { name: 'Sow seeds' }))
  const fromTin = within(await tray.findByRole('list', { name: 'From your seed tin' }))
  await user.click(fromTin.getByRole('button', { name: /^Basil Genovese/ }))
  expect(tray.getByText('Basil Genovese seed from your tin')).toBeInTheDocument()
  expect(tray.getByText('Saved 2025 · Typically keeps 3 to 5 years')).toBeInTheDocument()
  await user.click(tray.getByRole('button', { name: 'Sow 6 cells' }))

  await waitFor(() =>
    expect(posted).toEqual([
      { path: '/api/greenhouse/trays/301/sowings', body: { packet: 12, variety: null, cells: 6, sown_on: '2026-01-15' } },
    ]),
  )
})

test('the seed search asks for what grows from seed first, a short list that keeps the form on screen', async () => {
  const asked: URLSearchParams[] = []
  server.use(
    http.get('/api/catalogue', ({ request }) => {
      asked.push(new URL(request.url).searchParams)
      return HttpResponse.json([])
    }),
  )
  const user = userEvent.setup()
  const { page } = open()
  const tray = within(page.getByRole('region', { name: 'Tray 1' }))

  await user.click(tray.getByRole('button', { name: 'Sow seeds' }))
  await user.type(tray.getByRole('textbox', { name: 'Search for the seeds you sowed' }), 'tom')

  await waitFor(() => expect(asked.at(-1)?.toString()).toBe('q=tom&seeds=true&limit=8'))
})

test('each tray has a key to what its cell colours mean', () => {
  const { page } = open()
  const key = within(within(page.getByRole('region', { name: 'Tray 1' })).getByRole('list', { name: 'What the colours mean' }))

  expect(key.getAllByRole('listitem').map((item) => item.textContent)).toEqual(['Empty', 'Sown', 'Up', 'Ready'])
})

test('seedlings pot up into the garden pots that suit them first, each saying why, never a tray or a vegetable bed', async () => {
  const user = userEvent.setup()
  const { page, posted } = open()
  const tray = within(page.getByRole('region', { name: 'Tray 6' }))

  await user.click(tray.getByRole('button', { name: 'Pot up' }))
  const choices = within(tray.getByRole('list', { name: 'Pots to move it into' })).getAllByRole('button')
  expect(choices.slice(0, 4).map((choice) => choice.textContent)).toEqual([
    'Empty large potSuits itBack step · Sunny · Room to grow',
    'Large pot with Tomato, MarigoldFront yard · Sunny · Room to grow',
    'Empty large potNorth wall · Shady, too dark for it · Room to grow',
    'Medium pot with BasilFront yard · Sunny · Too small for it',
  ])
  expect(choices).toHaveLength(8)
  await user.click(choices[0])

  await waitFor(() => expect(posted).toEqual([{ path: '/api/greenhouse/sowings/404/pot-up', body: { pot_id: 102 } }]))
})

test('a list longer than its room fades at its foot until it is scrolled to the end', async () => {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(400)
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(190)
  const user = userEvent.setup()
  const { page } = open()
  const tray = within(page.getByRole('region', { name: 'Tray 6' }))

  await user.click(tray.getByRole('button', { name: 'Pot up' }))
  const list = tray.getByRole('list', { name: 'Pots to move it into' })
  expect(list).toHaveAttribute('data-more')
  list.scrollTop = 210
  fireEvent.scroll(list)

  await waitFor(() => expect(list).not.toHaveAttribute('data-more'))
  vi.restoreAllMocks()
})

test('Care opens the tray as a pot, for its watering', async () => {
  const onCare = vi.fn()
  const user = userEvent.setup()
  const { page } = open({ onCare })

  await user.click(within(page.getByRole('region', { name: 'Tray 6' })).getByRole('button', { name: 'Care' }))

  expect(onCare).toHaveBeenCalledWith(302)
})

test('potting up survives browsers whose scrollIntoView returns a promise', async () => {
  vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => Promise.resolve())
  const user = userEvent.setup()
  const { page, posted } = open()
  const tray = within(page.getByRole('region', { name: 'Tray 6' }))

  await user.click(tray.getByRole('button', { name: 'Pot up' }))
  await user.click(tray.getAllByRole('button').filter((button) => button.textContent?.includes(demoToday.areas[0].name))[0])

  await waitFor(() => expect(posted).toHaveLength(1))
  expect(page.getByRole('region', { name: 'Tray 6' })).toBeInTheDocument()
  vi.restoreAllMocks()
})

const lettuceTrays = demoGreenhouseFarm.greenhouse.trays.map((tray) => ({
  ...tray,
  sowings: tray.sowings.map((sowing) => (sowing.name === 'Lettuce' ? { ...sowing, spacing: { per_square: 4, span: 1 } } : sowing)),
}))
const withBeds = (...beds: FarmBed[]) => ({ ...demoGreenhouseFarm, greenhouse: { ...demoGreenhouseFarm.greenhouse, trays: lettuceTrays }, beds })
const square = (region: ReturnType<typeof within>, x: number, y: number) =>
  region.getByRole('button', { name: new RegExp(`^Row ${y}, column ${x}\\b`) })

test('a bed crop plants out into a bed it picks, then the free squares it takes, and what does not fit stays in the tray', async () => {
  const user = userEvent.setup()
  const onToast = vi.fn()
  const { page, posted } = open({ farm: withBeds(bed), onToast })
  const region = page.getByRole('region', { name: 'Tray 6' })
  const tray = within(region)

  expect(tray.getByText('Ready to plant out')).toBeInTheDocument()
  await user.click(tray.getByRole('button', { name: 'Plant out' }))
  expect(tray.getByText('Where should the 12 lettuce seedlings go?')).toBeInTheDocument()
  expect(tray.getByText("Into a vegetable bed's free squares, 4 to a square.")).toBeInTheDocument()
  expect(tray.getByText('Or up into a pot. Empty pots with the room and light it likes come first.')).toBeInTheDocument()
  await user.click(within(tray.getByRole('list', { name: 'Beds to plant it out in' })).getByRole('button', { name: /Vegetable bed/ }))
  const squares = within(tray.getByRole('region', { name: 'Plant out in the Vegetable bed' }))
  expect(squares.getByRole('button', { name: 'Plant out' })).toBeDisabled()
  await user.click(square(squares, 2, 3))

  expect(squares.getByText('4 seedlings of 12 go in, 8 stay in the tray.')).toBeInTheDocument()
  await user.click(squares.getByRole('button', { name: 'Plant out 4 seedlings' }))
  await waitFor(() =>
    expect(posted).toEqual([{ path: '/api/greenhouse/sowings/404/plant-out', body: { decoration_id: 7, x: 1, y: 2, w: 1, h: 1 } }]),
  )

  await waitFor(() => expect(onToast).toHaveBeenCalledWith('4 lettuce seedlings planted out in the Vegetable bed, 8 still in the tray.'))
  expect(flashBed).toHaveBeenCalledWith(7)
  expect(tray.queryByRole('region', { name: 'Plant out in the Vegetable bed' })).not.toBeInTheDocument()
  const lettuce = lettuceTrays[1].sowings.find(({ name }) => name === 'Lettuce')
  const cells = [...region.querySelectorAll('[aria-hidden] > span')]
  expect(cells.flatMap((cell, at) => (cell.querySelector('[data-lifting]') ? [at] : []))).toEqual([0, 1, 2, 3].map((k) => (lettuce?.first_cell ?? 0) + k))
})

test('a bed with no room for the crop says so, and planted squares are refused before anything is sent', async () => {
  const lettuce = { count: 4, sown_on: '2026-01-01', planted_out_on: null }
  const full: FarmBed = { ...bed, decoration_id: 8, name: 'Full bed', w: 1, h: 1, plantings: [{ plant_id: 1, x: 0, y: 0, w: 1, h: 1, ...lettuce }] }
  const half: FarmBed = { ...bed, plantings: [{ plant_id: 2, x: 0, y: 0, w: 2, h: 4, ...lettuce, count: 32 }] }
  const user = userEvent.setup()
  const { page, posted } = open({ farm: withBeds(full, half) })
  const tray = within(page.getByRole('region', { name: 'Tray 6' }))

  await user.click(tray.getByRole('button', { name: 'Plant out' }))
  const [roomy, none] = within(tray.getByRole('list', { name: 'Beds to plant it out in' })).getAllByRole('button')
  expect([roomy.textContent, none.textContent]).toEqual(['Vegetable bed4 x 4 ft · 8 free squares', 'Full bed1 x 1 ft · No room for it'])
  expect(none).toBeDisabled()
  await user.click(roomy)
  const squares = within(tray.getByRole('region', { name: 'Plant out in the Vegetable bed' }))
  document.elementFromPoint = () => square(squares, 2, 1)
  fireEvent.pointerDown(square(squares, 3, 1))
  fireEvent.pointerMove(square(squares, 3, 1), { buttons: 1 })
  fireEvent.pointerUp(square(squares, 3, 1))

  expect(squares.getByText('Some of those squares are already planted.')).toBeInTheDocument()
  expect(squares.getByRole('button', { name: 'Plant out' })).toBeDisabled()
  await user.click(squares.getByRole('button', { name: 'Back' }))
  expect(tray.getByRole('list', { name: 'Pots to move it into' })).toBeInTheDocument()
  expect(posted).toEqual([])
})

test('seedlings that are no bed crop only pot up', async () => {
  const user = userEvent.setup()
  const { page } = open({ farm: withBeds(bed) })
  const first = within(page.getByRole('region', { name: 'Tray 1' }))

  await user.click(first.getByRole('button', { name: 'Pot up' }))

  expect(first.queryByRole('list', { name: 'Beds to plant it out in' })).not.toBeInTheDocument()
  expect(first.getByText('Up into a pot. Empty pots with the room and light it likes come first.')).toBeInTheDocument()
})

test('the seed search shows a ring while the keyboard is in it', async () => {
  const user = userEvent.setup()
  const { page } = open()
  const tray = within(page.getByRole('region', { name: 'Tray 1' }))

  await user.click(tray.getByRole('button', { name: 'Sow seeds' }))

  expect(tray.getByRole('textbox', { name: 'Search for the seeds you sowed' }).closest('label')).toHaveClass('focus-within:ring-2')
})

test('a square chosen with the keyboard grows to the block a sprawling seedling needs', async () => {
  const trays = lettuceTrays.map((tray) => ({
    ...tray,
    sowings: tray.sowings.map((sowing) => (sowing.name === 'Lettuce' ? { ...sowing, spacing: { per_square: 1, span: 2 } } : sowing)),
  }))
  const user = userEvent.setup()
  const { page, posted } = open({ farm: { ...demoGreenhouseFarm, greenhouse: { ...demoGreenhouseFarm.greenhouse, trays }, beds: [bed] } })
  const tray = within(page.getByRole('region', { name: 'Tray 6' }))
  await user.click(tray.getByRole('button', { name: 'Plant out' }))
  await user.click(within(tray.getByRole('list', { name: 'Beds to plant it out in' })).getByRole('button', { name: /Vegetable bed/ }))
  const squares = within(tray.getByRole('region', { name: 'Plant out in the Vegetable bed' }))

  square(squares, 4, 4).focus()
  await user.keyboard('{Enter}')

  expect(square(squares, 3, 3).closest('[role="gridcell"]')).toHaveAttribute('aria-selected', 'true')
  await user.click(squares.getByRole('button', { name: 'Plant out 1 seedling' }))
  await waitFor(() =>
    expect(posted).toEqual([{ path: '/api/greenhouse/sowings/404/plant-out', body: { decoration_id: 7, x: 2, y: 2, w: 2, h: 2 } }]),
  )
})
