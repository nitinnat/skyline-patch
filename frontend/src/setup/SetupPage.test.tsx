import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import type {
  Area,
  AreaCreate,
  Garden,
  Plant,
  Pot,
  PotCreate,
  PotPatch,
  ProfilePatch,
  ProfileSummary,
} from '../api/types'
import { useGarden } from '../api/queries'
import { demoGarden, demoPlaces, demoProfile, server } from '../test/handlers'
import { SetupPage } from './SetupPage'

const thyme: ProfileSummary = {
  id: 7,
  display_name: 'Thyme',
  category: 'leafy_herb',
  water_interval_days: 3,
  min_temp_f: 40,
  max_temp_f: 95,
  max_wind_mph: 30,
  needs_review: false,
  catalogue_key: 'thyme',
  model: 'thyme',
  form: 'bushy_herb',
  look: {
    leaf: 'round',
    leaf_color: '#5a7a5a',
    leaf_size: 0.3,
    height_in: 8,
    spread_in: 12,
    density: 0.85,
    flower_shape: 'cluster',
    flower_color: '#c8a0d0',
    fruit_shape: 'none',
    fruit_color: null,
    fruit_unripe_color: null,
    fruit_size: null,
  },
  light: 'full_sun',
  notes: 'Likes gritty soil and dry spells.',
  estimated: false,
}

const noContent = () => new HttpResponse(null, { status: 204 })

function serveGarden() {
  const garden = structuredClone(demoGarden)
  server.use(http.get('/api/garden', () => HttpResponse.json(garden)))
  return garden
}

// The flat grid editor is no longer routed; it stays in the repository until the owner agrees to its removal.
function FlatSetup() {
  const garden = useGarden()
  return garden.data === undefined ? null : <SetupPage garden={garden.data} />
}

function renderSetup() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/setup']}>
        <FlatSetup />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

const noGarden = http.get('/api/garden', () => HttpResponse.json({ detail: 'No garden yet.' }, { status: 404 }))

test('creating a garden from a place search posts its coordinates', async () => {
  let garden: Garden | undefined
  const searches: (string | null)[] = []
  const posted = vi.fn()
  server.use(
    http.get('/api/garden', () => (garden ? HttpResponse.json(garden) : HttpResponse.json({}, { status: 404 }))),
    http.get('/api/geocode', ({ request }) => {
      searches.push(new URL(request.url).searchParams.get('q'))
      return HttpResponse.json(demoPlaces)
    }),
    http.post('/api/garden', async ({ request }) => {
      posted(await request.json())
      garden = { ...demoGarden, name: 'Balcony pots', areas: [] }
      return HttpResponse.json(garden, { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.type(await screen.findByLabelText('Garden name'), 'Balcony pots')
  expect(screen.queryByRole('heading', { name: 'Areas' })).not.toBeInTheDocument()
  await user.type(screen.getByLabelText('Nearest town or city'), 'D')
  await new Promise((resolve) => setTimeout(resolve, 400))
  expect(searches).toEqual([])

  await user.type(screen.getByLabelText('Nearest town or city'), 'emo')
  expect(await screen.findByRole('button', { name: 'Demo Springs' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Create garden' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Demo Town, Nebraska, United States' }))
  expect(screen.getByText('Demo Town, Nebraska, United States')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Create garden' }))

  expect(await screen.findByRole('heading', { level: 2, name: 'Balcony pots' })).toBeInTheDocument()
  expect(posted).toHaveBeenCalledWith({
    name: 'Balcony pots',
    latitude: 40,
    longitude: -100,
    timezone: 'America/Chicago',
    place_name: 'Demo Town',
  })
  expect(searches).toEqual(['Demo'])
  expect(screen.getByRole('button', { name: 'Add area' })).toBeInTheDocument()
})

test('a failed place search shows the server message', async () => {
  server.use(
    noGarden,
    http.get('/api/geocode', () => HttpResponse.json({ detail: 'Place search is unavailable.' }, { status: 502 })),
  )
  const user = renderSetup()

  await user.type(await screen.findByLabelText('Nearest town or city'), 'De')

  expect(await screen.findByText('Place search is unavailable.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Create garden' })).toBeDisabled()
})

test('adding an area posts its fields', async () => {
  const garden = serveGarden()
  const posted = vi.fn()
  server.use(
    http.post<never, AreaCreate>('/api/areas', async ({ request }) => {
      const area: Area = { kind: 'balcony', ...(await request.json()), id: 3, pots: [] }
      posted(area)
      garden.areas.push(area)
      return HttpResponse.json(area, { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Add area' }))
  const form = within(screen.getByRole('form', { name: 'New area' }))
  await user.type(form.getByLabelText('Name'), 'Back steps')
  await user.type(form.getByLabelText('Width (feet)'), '5')
  await user.type(form.getByLabelText('Depth (feet)'), '2')
  await user.selectOptions(form.getByLabelText('Faces'), 'North-west')
  await user.click(form.getByLabelText('Rain reaches it'))
  await user.click(form.getByRole('button', { name: 'Add area' }))

  expect(await screen.findByRole('tab', { name: 'Back steps' })).toBeInTheDocument()
  expect(posted).toHaveBeenCalledWith({
    id: 3,
    name: 'Back steps',
    width_ft: 5,
    depth_ft: 2,
    sun: 'NW',
    rain_reaches: true,
    kind: 'balcony',
    pots: [],
  })
  await waitFor(() => expect(screen.queryByRole('form', { name: 'New area' })).not.toBeInTheDocument())
})

test('a rejected area resize shows the server message', async () => {
  serveGarden()
  const patched = vi.fn()
  server.use(
    http.patch('/api/areas/:id', async ({ request, params }) => {
      patched(params.id, await request.json())
      return HttpResponse.json({ detail: 'Move or remove the pots outside the new size first.' }, { status: 409 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit Front yard' }))
  const form = within(screen.getByRole('form', { name: 'Front yard' }))
  await user.clear(form.getByLabelText('Width (feet)'))
  await user.type(form.getByLabelText('Width (feet)'), '2')
  await user.click(form.getByRole('button', { name: 'Save' }))

  expect(await form.findByText('Move or remove the pots outside the new size first.')).toBeInTheDocument()
  expect(form.getByLabelText('Width (feet)')).toHaveValue(2)
  expect(patched).toHaveBeenCalledWith('1', {
    name: 'Front yard',
    width_ft: 2,
    depth_ft: 4,
    sun: 'S',
    rain_reaches: true,
  })
})

test('Cancel on a delete sends no request', async () => {
  serveGarden()
  const deleted = vi.fn()
  server.use(
    http.delete('/api/areas/:id', ({ params }) => {
      deleted(params.id)
      return noContent()
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit Front yard' }))
  const form = within(screen.getByRole('form', { name: 'Front yard' }))
  await user.click(form.getByRole('button', { name: 'Delete area' }))
  expect(form.getByText('Delete Front yard and its 3 pots? Their plants and care history go too.')).toBeInTheDocument()
  await user.click(form.getByRole('button', { name: 'Cancel' }))

  expect(
    form.queryByText('Delete Front yard and its 3 pots? Their plants and care history go too.'),
  ).not.toBeInTheDocument()
  expect(form.getByRole('button', { name: 'Delete area' })).toBeInTheDocument()
  expect(deleted).not.toHaveBeenCalled()
})

test('deleting an area after the question removes it', async () => {
  const garden = serveGarden()
  const deleted = vi.fn()
  server.use(
    http.delete('/api/areas/:id', ({ params }) => {
      deleted(params.id)
      garden.areas.shift()
      return noContent()
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit Front yard' }))
  await user.click(screen.getByRole('button', { name: 'Delete area' }))
  await user.click(screen.getByRole('button', { name: 'Delete' }))

  await waitFor(() => expect(screen.queryByRole('button', { name: 'Edit Front yard' })).not.toBeInTheDocument())
  expect(screen.queryByRole('form', { name: 'Front yard' })).not.toBeInTheDocument()
  expect(deleted).toHaveBeenCalledWith('1')
  expect(screen.getByRole('button', { name: 'Pot at column 2, row 1: Rosemary' })).toBeInTheDocument()
})

test('tapping an empty cell adds a pot there', async () => {
  const garden = serveGarden()
  const posted = vi.fn()
  server.use(
    http.post<{ id: string }, PotCreate>('/api/areas/:id/pots', async ({ request, params }) => {
      const body = await request.json()
      posted(params.id, body)
      const pot: Pot = { w: 1, h: 1, ...body, id: 7, area_id: 1, sheltered: false, plants: [] }
      garden.areas[0].pots.push(pot)
      return HttpResponse.json(pot, { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Empty spot, column 2, row 1' }))
  const sizes = within(screen.getByRole('dialog', { name: 'New pot at column 2, row 1' }))
  expect(sizes.getAllByRole('button').map((button) => button.textContent || button.getAttribute('aria-label'))).toEqual(
    ['Cancel', 'Small', 'Medium', 'Large'],
  )
  await user.click(sizes.getByRole('button', { name: 'Large' }))

  expect(await screen.findByRole('button', { name: 'Pot at column 2, row 1: empty pot' })).toBeInTheDocument()
  expect(posted).toHaveBeenCalledWith('1', { x: 1, y: 0, size: 'L' })
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('cancelling the size choice adds no pot', async () => {
  serveGarden()
  const posted = vi.fn()
  server.use(
    http.post('/api/areas/:id/pots', () => {
      posted()
      return HttpResponse.json({}, { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Empty spot, column 6, row 4' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(posted).not.toHaveBeenCalled()
})

test('moving a pot sends the tapped cell', async () => {
  const garden = serveGarden()
  const [pot] = garden.areas[0].pots
  const patched = vi.fn()
  server.use(
    http.patch<{ id: string }, PotPatch>('/api/pots/:id', async ({ request, params }) => {
      const body = await request.json()
      patched(params.id, body)
      Object.assign(pot, body)
      return HttpResponse.json(pot)
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Pot at column 1, row 1: Basil' }))
  await user.click(screen.getByRole('button', { name: 'Move' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByText('Tap a free spot for this pot.')).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Pot at column 3, row 2: Tomato, Marigold' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(screen.getByText('Tap a free spot for this pot.')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Empty spot, column 6, row 4' }))

  expect(await screen.findByRole('button', { name: 'Pot at column 6, row 4: Basil' })).toBeInTheDocument()
  expect(patched.mock.calls).toEqual([['1', { x: 5, y: 3 }]])
  await waitFor(() => expect(screen.queryByText('Tap a free spot for this pot.')).not.toBeInTheDocument())
})

test('cancelling a move leaves the pot where it is', async () => {
  serveGarden()
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Pot at column 1, row 1: Basil' }))
  await user.click(screen.getByRole('button', { name: 'Move' }))
  await user.click(screen.getByRole('button', { name: 'Cancel' }))
  expect(screen.queryByText('Tap a free spot for this pot.')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Empty spot, column 6, row 4' }))
  expect(screen.getByRole('dialog', { name: 'New pot at column 6, row 4' })).toBeInTheDocument()
})

test('changing a pot size and a plant stage saves each', async () => {
  const garden = serveGarden()
  const [pot] = garden.areas[0].pots
  const patched = vi.fn()
  server.use(
    http.patch<{ id: string }, PotPatch>('/api/pots/:id', async ({ request, params }) => {
      const body = await request.json()
      patched('pot', params.id, body)
      Object.assign(pot, body)
      return HttpResponse.json(pot)
    }),
    http.patch<{ id: string }, Pick<Plant, 'stage'>>('/api/plants/:id', async ({ request, params }) => {
      const body = await request.json()
      patched('plant', params.id, body)
      Object.assign(pot.plants[0], body)
      return HttpResponse.json(pot.plants[0])
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Pot at column 1, row 1: Basil' }))
  const sheet = within(screen.getByRole('dialog', { name: 'Pot at column 1, row 1' }))
  expect(sheet.getByRole('button', { name: 'Medium' })).toHaveAttribute('aria-pressed', 'true')
  await user.click(sheet.getByRole('button', { name: 'Large' }))
  await waitFor(() => expect(sheet.getByRole('button', { name: 'Large' })).toHaveAttribute('aria-pressed', 'true'))

  const row = within(sheet.getByRole('listitem', { name: 'Basil' }))
  expect(row.getByText('Genovese')).toBeInTheDocument()
  await user.click(
    within(row.getByRole('radiogroup', { name: 'Stage' })).getByRole('radio', { name: 'Flowering or fruiting' }),
  )
  await waitFor(() => expect(row.getByRole('radio', { name: 'Flowering or fruiting' })).toBeChecked())

  expect(patched.mock.calls).toEqual([
    ['pot', '1', { size: 'L' }],
    ['plant', '1', { stage: 'blooming' }],
  ])
})

test('deleting a pot asks first and counts its plants', async () => {
  const garden = serveGarden()
  const deleted = vi.fn()
  server.use(
    http.delete('/api/pots/:id', ({ params }) => {
      deleted(params.id)
      garden.areas[0].pots.splice(1, 1)
      return noContent()
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Pot at column 3, row 2: Tomato, Marigold' }))
  await user.click(screen.getByRole('button', { name: 'Delete pot' }))
  expect(screen.getByText('Delete this pot and its 2 plants? Their care history goes too.')).toBeInTheDocument()
  expect(deleted).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: 'Delete' }))

  expect(await screen.findByRole('button', { name: 'Empty spot, column 3, row 2' })).toBeInTheDocument()
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(deleted).toHaveBeenCalledWith('2')
})

test.each([
  [1, 'Delete Front yard and its 1 pot? Its plants and care history go too.'],
  [0, 'Delete Front yard?'],
])('the question before deleting an area with %i pots says what goes with it', async (pots, question) => {
  serveGarden().areas[0].pots.length = pots
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Edit Front yard' }))
  await user.click(screen.getByRole('button', { name: 'Delete area' }))

  expect(within(screen.getByRole('group', { name: 'Delete area' })).getByText(question)).toBeInTheDocument()
})

test.each([
  [1, 'Delete this pot and its 1 plant? Their care history goes too.'],
  [0, 'Delete this pot? Its care history goes too.'],
])('the question before deleting a pot with %i plants says what goes with it', async (plants, question) => {
  serveGarden().areas[0].pots[0].plants.length = plants
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: /^Pot at column 1, row 1:/ }))
  await user.click(screen.getByRole('button', { name: 'Delete pot' }))

  expect(within(screen.getByRole('group', { name: 'Delete pot' })).getByText(question)).toBeInTheDocument()
})

test('removing a plant asks whether it died', async () => {
  const garden = serveGarden()
  const deleted = vi.fn()
  server.use(
    http.delete('/api/plants/:id', ({ request, params }) => {
      deleted(params.id, new URL(request.url).search)
      garden.areas[0].pots[1].plants.pop()
      return noContent()
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Pot at column 3, row 2: Tomato, Marigold' }))
  const row = within(screen.getByRole('listitem', { name: 'Marigold' }))
  await user.click(row.getByRole('button', { name: 'Remove' }))
  expect(row.getAllByRole('button').map((button) => button.textContent)).toEqual([
    'Edit care',
    'Died',
    'Removed',
    'Cancel',
  ])
  expect(deleted).not.toHaveBeenCalled()
  await user.click(row.getByRole('button', { name: 'Died' }))

  await waitFor(() => expect(screen.queryByRole('listitem', { name: 'Marigold' })).not.toBeInTheDocument())
  expect(deleted).toHaveBeenCalledWith('3', '?reason=died')
  expect(screen.getByRole('button', { name: 'Pot at column 3, row 2: Tomato', hidden: true })).toBeInTheDocument()
})

test('adding a plant shows its profile summary', async () => {
  const garden = serveGarden()
  const [pot] = garden.areas[0].pots
  const posted = vi.fn()
  server.use(
    http.post<{ id: string }, Pick<Plant, 'name' | 'variety' | 'stage'>>(
      '/api/pots/:id/plants',
      async ({ request, params }) => {
        const body = await request.json()
        posted(params.id, body)
        const plant: Plant = { ...body, id: 9, pot_id: pot.id, profile: thyme }
        pot.plants.push(plant)
        return HttpResponse.json(plant, { status: 201 })
      },
    ),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Pot at column 1, row 1: Basil' }))
  const form = within(screen.getByRole('form', { name: 'Add a plant' }))
  expect(form.getByLabelText('Stage')).toHaveValue('growing')
  await user.type(form.getByLabelText('Plant name'), 'Thyme')
  await user.type(form.getByLabelText('Variety (optional)'), 'Lemon')
  await user.selectOptions(form.getByLabelText('Stage'), 'Seedling')
  await user.click(form.getByRole('button', { name: 'Add plant' }))

  const row = within(await screen.findByRole('listitem', { name: 'Thyme' }))
  expect(
    row.getByText('Water about every 3 days. Happy between 40°F and 95°F. Shelter above 30 mph wind.'),
  ).toBeInTheDocument()
  expect(posted).toHaveBeenCalledWith('1', { name: 'Thyme', variety: 'Lemon', stage: 'seedling' })
  expect(screen.getByRole('button', { name: 'Pot at column 1, row 1: Basil, Thyme', hidden: true })).toBeInTheDocument()
  await waitFor(() => expect(form.getByLabelText('Plant name')).toHaveValue(''))
  expect(form.getByLabelText('Stage')).toHaveValue('growing')
})

test('a plant without a variety is sent with none', async () => {
  serveGarden()
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/plants', async ({ request }) => {
      posted(await request.json())
      return HttpResponse.json(demoGarden.areas[0].pots[0].plants[0], { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('tab', { name: 'Balcony' }))
  await user.click(screen.getByRole('button', { name: 'Pot at column 1, row 3: empty pot' }))
  await user.type(screen.getByLabelText('Plant name'), 'Mint')
  await user.click(screen.getByRole('button', { name: 'Add plant' }))

  await waitFor(() => expect(posted).toHaveBeenCalledWith({ name: 'Mint', variety: null, stage: 'growing' }))
})

test('the add-plant button is disabled while its request is pending', async () => {
  serveGarden()
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  const posted = vi.fn()
  server.use(
    http.post('/api/pots/:id/plants', async () => {
      posted()
      await held
      return HttpResponse.json(demoGarden.areas[0].pots[0].plants[0], { status: 201 })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Pot at column 1, row 1: Basil' }))
  const form = within(screen.getByRole('form', { name: 'Add a plant' }))
  await user.type(form.getByLabelText('Plant name'), 'Thyme')
  await user.click(form.getByRole('button', { name: 'Add plant' }))

  expect(await form.findByRole('button', { name: 'Looking up care...' })).toBeDisabled()
  await user.type(form.getByLabelText('Plant name'), '{Enter}')
  await waitFor(() => expect(posted).toHaveBeenCalled())
  release()

  expect(await form.findByRole('button', { name: 'Add plant' })).toBeEnabled()
  expect(posted).toHaveBeenCalledTimes(1)
})

test('a failed plant lookup shows the server message by the button', async () => {
  serveGarden()
  server.use(http.post('/api/pots/:id/plants', () => HttpResponse.json({ detail: 'Pot not found.' }, { status: 404 })))
  const user = renderSetup()

  await user.click(await screen.findByRole('button', { name: 'Pot at column 1, row 1: Basil' }))
  const form = within(screen.getByRole('form', { name: 'Add a plant' }))
  await user.type(form.getByLabelText('Plant name'), 'Thyme')
  await user.click(form.getByRole('button', { name: 'Add plant' }))

  expect(await form.findByText('Pot not found.')).toBeInTheDocument()
  expect(form.getByLabelText('Plant name')).toHaveValue('Thyme')
})

test('a profile that needs review shows the badge', async () => {
  serveGarden()
  const user = renderSetup()

  await user.click(await screen.findByRole('tab', { name: 'Balcony' }))
  await user.click(screen.getByRole('button', { name: 'Pot at column 2, row 1: Rosemary' }))
  const rosemary = within(screen.getByRole('listitem', { name: 'Rosemary' }))
  expect(
    rosemary.getByText('Water about every 7 days. Happy between 20°F and 95°F. Shelter above 45 mph wind.'),
  ).toBeInTheDocument()
  expect(rosemary.queryByRole('button', { name: 'Check these numbers' })).not.toBeInTheDocument()
  expect(rosemary.getByRole('button', { name: 'Edit care' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Close' }))

  await user.click(screen.getByRole('button', { name: 'Pot at column 4, row 3: Mystery cutting' }))
  const cutting = within(screen.getByRole('listitem', { name: 'Mystery cutting' }))
  expect(cutting.queryByRole('button', { name: 'Edit care' })).not.toBeInTheDocument()
  await user.click(cutting.getByRole('button', { name: 'Check these numbers' }))

  expect(cutting.getByLabelText('Water every (days)')).toHaveValue(3)
  expect(cutting.getByLabelText('Kind of plant')).toHaveValue('generic')
  expect(cutting.getByText('These numbers are shared by every Mystery cutting in the garden.')).toBeInTheDocument()
})

test('saving the profile editor clears the badge', async () => {
  const garden = serveGarden()
  const [plant] = garden.areas[1].pots[1].plants
  const patched = vi.fn()
  server.use(
    http.patch<{ id: string }, ProfilePatch>('/api/care-profiles/:id', async ({ request, params }) => {
      const body = await request.json()
      patched(params.id, body)
      plant.profile = { ...plant.profile, ...body, needs_review: false }
      return HttpResponse.json({ ...demoProfile, ...plant.profile })
    }),
  )
  const user = renderSetup()

  await user.click(await screen.findByRole('tab', { name: 'Balcony' }))
  await user.click(screen.getByRole('button', { name: 'Pot at column 4, row 3: Mystery cutting' }))
  const row = within(screen.getByRole('listitem', { name: 'Mystery cutting' }))
  await user.click(row.getByRole('button', { name: 'Check these numbers' }))
  await user.clear(row.getByLabelText('Water every (days)'))
  await user.type(row.getByLabelText('Water every (days)'), '5')
  await user.selectOptions(row.getByLabelText('Kind of plant'), 'Succulent')
  await user.click(row.getByRole('button', { name: 'Save' }))

  expect(await row.findByRole('button', { name: 'Edit care' })).toBeInTheDocument()
  expect(row.queryByRole('button', { name: 'Check these numbers' })).not.toBeInTheDocument()
  expect(
    row.getByText('Water about every 5 days. Happy between 40°F and 95°F. Shelter above 30 mph wind.'),
  ).toBeInTheDocument()
  expect(patched).toHaveBeenCalledWith('6', {
    category: 'succulent',
    water_interval_days: 5,
    min_temp_f: 40,
    max_temp_f: 95,
    max_wind_mph: 30,
  })
})
