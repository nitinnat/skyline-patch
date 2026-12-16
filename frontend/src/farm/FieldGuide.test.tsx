import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import { keepReadPass } from '../api/laptop'
import { keys } from '../api/queries'
import type { Brood, FarmOut, Sighting, Sketch } from '../api/types'
import { demoFarm, demoLandFarm, demoRestoration, server, unseen } from '../test/handlers'
import { bridge } from './bridge'
import { FieldGuidePage } from './FieldGuide'

vi.mock('../world/portraits', () => ({
  portraits: () => new Map([['monarch', 'data:image/png;base64,AA']]),
  sketchPlate: async () => 'data:image/png;base64,BB',
}))

const SIGHTINGS: Sighting[] = [
  { ...unseen, kind: 'monarch', first_seen_at: '2026-07-04T15:00:00Z' },
  { ...unseen, kind: 'northern_cardinal', first_seen_at: '2026-01-16T03:30:00Z' },
]

afterEach(() => keepReadPass(undefined))

const NO_FARM = { ...demoFarm, pots: [] }

const guide = (
  farm: FarmOut = NO_FARM,
  sightings = SIGHTINGS,
  broods: Brood[] = [],
  sketches: Sketch[] = [],
  restoration = demoRestoration,
) => {
  const client = new QueryClient()
  client.setQueryData(keys.broods, broods)
  client.setQueryData(keys.sketches, sketches)
  client.setQueryData(keys.restoration, restoration)
  server.use(http.get('/api/farm/sketches', () => HttpResponse.json(sketches)))
  const { container } = render(
    <QueryClientProvider client={client}>
      <FieldGuidePage sightings={sightings} timezone="America/Chicago" farm={farm} />
    </QueryClientProvider>,
  )
  return within(container)
}

test('a butterfly raised on his plants is marked raised here, on the day the first one came out', () => {
  const brood = { kind: 'monarch', plant_id: 1, pot_id: 1, laid_on: '2026-07-01' } as const
  const page = guide(NO_FARM, SIGHTINGS, [
    { ...brood, id: 1, phase: 'emerged', emerged_on: '2026-08-09' },
    { ...brood, id: 2, phase: 'emerged', emerged_on: '2026-08-02' },
    { ...brood, id: 3, kind: 'cabbage_white', phase: 'caterpillar', emerged_on: null },
  ])

  expect(page.getByText('Monarch').closest('li')).toHaveTextContent('Raised here Aug 2')
  expect(page.queryAllByText(/Raised here/)).toHaveLength(1)
})

test('the guide counts the visitors met out of every kind, shelf by shelf', () => {
  const page = guide()

  expect(page.getByText('2 of 43')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Birds' })).getByText('1 of 14')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Butterflies' })).getByText('1 of 8')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Moths' })).getByText('0 of 8')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Bees and dragonflies' })).getByText('0 of 5')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Mammals' })).getByText('0 of 3')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Frogs and toads' })).getByText('0 of 2')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Bats' })).getByText('0 of 2')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Fireflies' })).getByText('0 of 1')).toBeInTheDocument()
  expect(page.getByText('2 more frogs and toads to find')).toBeInTheDocument()
  expect(page.getByText("Spring to autumn days, at the water's edge, rain or shine")).toBeInTheDocument()
})

test('a visitor met shows its name, the garden day it was first seen and what drew it', () => {
  const page = guide()

  const cardinal = page.getByText('Northern cardinal').closest('li')
  if (!cardinal) throw new Error('no cardinal card')
  expect(cardinal).toHaveTextContent('Met Jan 15')
  expect(cardinal).toHaveTextContent('Came to bathe in your bird bath.')
  expect(page.getByText('Monarch').closest('li')).toHaveTextContent('Came for your flowers in bloom.')
})

test('the visitors not met yet are one card a shelf, with how many are left and where to look, never their names', async () => {
  const page = guide()

  const birds = within(page.getByRole('region', { name: 'Birds' }))
  expect(birds.getByText('13 more birds to find')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Butterflies' })).getByText('7 more butterflies to find')).toBeInTheDocument()
  const moths = within(page.getByRole('region', { name: 'Moths' }))
  expect(moths.getByText('8 more moths to find')).toBeInTheDocument()
  expect(moths.getAllByText('Summer nights, near a light')).toHaveLength(1)
  expect(page.queryByText('Luna moth')).not.toBeInTheDocument()
  expect(document.body.textContent).not.toMatch(/miss|streak|lost|late|again tomorrow/i)
  await vi.waitFor(() => expect(page.getByText('Monarch').closest('li')?.querySelector('img')).toHaveAttribute('src'))
})

test('a visitor met whose picture could not be drawn keeps its card with an empty frame', async () => {
  const page = guide()

  await vi.waitFor(() => expect(page.getByText('Monarch').closest('li')?.querySelector('img')).toHaveAttribute('src'))
  expect(page.getByText('Northern cardinal').closest('li')?.querySelector('img')).toBeNull()
})

test('the guide says how many visitors not yet in it are on the farm now, and nothing when none are', () => {
  act(() => bridge.emit('visitors-about', ['great_horned_owl']))
  const page = guide()
  expect(page.getByText('1 visitor nearby')).toBeInTheDocument()

  act(() => bridge.emit('visitors-about', ['great_horned_owl', 'winter_moth']))
  expect(page.getByText('2 visitors nearby')).toBeInTheDocument()

  act(() => bridge.emit('visitors-about', []))
  expect(page.queryByText(/nearby/)).not.toBeInTheDocument()
})

test('a butterfly met says what its caterpillars feed on, with its source, and which of his plants they are', () => {
  const [pot] = demoFarm.pots
  const yard = demoFarm.layout.yards.find(({ x, y, w, h }) => pot.tile_x >= x && pot.tile_x < x + w && pot.tile_y >= y && pot.tile_y < y + h)
  const [plant] = pot.plants
  const milkweed = { ...plant, name: 'swamp milkweed', scientific_name: 'Asclepias incarnata', stage: 'dormant' as const }
  const basil = { ...plant, name: 'basil', scientific_name: 'Ocimum basilicum' }
  const page = guide({ ...demoFarm, pots: [{ ...pot, plants: [milkweed, basil] }] })

  const monarch = page.getByText('Monarch').closest('li')
  if (!monarch) throw new Error('no monarch card')
  expect(monarch).toHaveTextContent('Caterpillars feed on: milkweeds.')
  expect(within(monarch).getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://www.canr.msu.edu/uploads/resources/pdfs/Milkweeds_Monarchs.pdf')
  expect(monarch).toHaveTextContent(`In your garden: Swamp milkweed (${yard?.name})`)
  expect(page.getByText('Northern cardinal').closest('li')).not.toHaveTextContent('Caterpillars')
})

test('a sown meadow with milkweed in leaf is named in the garden by its plot', () => {
  vi.setSystemTime(new Date('2027-07-15T17:00:00Z'))
  const [plot] = demoLandFarm.land
  const milkweed = { ...demoRestoration.natives[0], name: 'Common milkweed', latin: 'Asclepias syriaca' }
  const restoration = { ...demoRestoration, natives: [milkweed], plots: [{ plot_key: plot.key, future: 'meadow' as const, sown_on: '2026-04-20' }] }
  const monarch = guide({ ...demoLandFarm, pots: [] }, SIGHTINGS, [], [], restoration).getByText('Monarch').closest('li')
  expect(monarch).toHaveTextContent(`In your garden: Meadow (${plot.name})`)
  vi.useRealTimers()
})

test('without a host in his garden the page names none', () => {
  const monarch = guide().getByText('Monarch').closest('li')
  expect(monarch).toHaveTextContent('Caterpillars feed on: milkweeds.')
  expect(monarch).not.toHaveTextContent('In your garden')
})

const SEEN: Sighting = {
  kind: 'cabbage_white',
  first_seen_at: null,
  real_count: 3,
  real_last_seen_on: '2026-06-12',
  real_photo_url: '/media/0123456789abcdef0123456789abcdef.jpg',
}

test('a kind seen only in his real garden has its plate with the seen-for-real mark, never a farm meeting', () => {
  const page = guide(NO_FARM, [...SIGHTINGS, SEEN])

  const card = page.getByText('Cabbage white').closest('li')
  if (!card) throw new Error('no cabbage white card')
  expect(card).toHaveTextContent('Seen for real')
  expect(card).toHaveTextContent('3 times, last Jun 12')
  expect(card).not.toHaveTextContent('Met')
  expect(within(card).getByRole('img', { name: 'Your photo' })).toHaveAttribute('src', `${SEEN.real_photo_url}?thumb=1`)
  expect(page.getByText('3 of 43')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Butterflies' })).getByText('6 more butterflies to find')).toBeInTheDocument()
})

test("on the laptop the seen-for-real photo and its link carry the read pass", () => {
  keepReadPass('99.abc')
  const page = guide(NO_FARM, [...SIGHTINGS, SEEN])

  const plate = page.getByText('Cabbage white').closest('li')
  if (!plate) throw new Error('no cabbage white card')
  const photo = within(plate).getByRole('img', { name: 'Your photo' })
  expect(photo).toHaveAttribute('src', `${SEEN.real_photo_url}?thumb=1&pass=99.abc`)
  expect(photo.closest('a')).toHaveAttribute('href', `${SEEN.real_photo_url}?pass=99.abc`)
})

test('a visitor met on the farm and seen for real keeps both records, the farm meeting first', () => {
  const page = guide(NO_FARM, [{ ...SIGHTINGS[0], real_count: 1, real_last_seen_on: '2026-07-01' }, SIGHTINGS[1]])

  const monarch = page.getByText('Monarch').closest('li')
  expect(monarch).toHaveTextContent('Met Jul 4')
  expect(monarch).toHaveTextContent('Once, last Jul 1')
  expect(page.getByText('Northern cardinal').closest('li')).not.toHaveTextContent('Seen for real')
})

test('he logs a real sighting with its day and a photo, and the page says it was saved', async () => {
  const sent: FormData[] = []
  server.use(
    http.post('/api/farm/sightings/:kind/real', async ({ request, params }) => {
      sent.push(await request.formData())
      return HttpResponse.json({ ...SEEN, kind: String(params.kind), real_count: 1 } satisfies Sighting)
    }),
  )
  const user = userEvent.setup()
  const page = guide()

  await user.click(page.getByRole('button', { name: 'Seen one for real?' }))
  const form = within(page.getByRole('form', { name: 'Seen for real' }))
  await user.selectOptions(form.getByRole('combobox', { name: 'What you saw' }), 'Mourning cloak')
  await user.clear(form.getByLabelText('Seen on'))
  await user.type(form.getByLabelText('Seen on'), '2026-06-11')
  await user.upload(form.getByLabelText('Add a photo of it'), new File(['x'], 'wing.jpg', { type: 'image/jpeg' }))
  await user.click(form.getByRole('button', { name: 'Save sighting' }))

  expect(await page.findByRole('status')).toHaveTextContent('Mourning cloak saved, seen for real.')
  expect(page.queryByRole('form', { name: 'Seen for real' })).not.toBeInTheDocument()
  expect(sent).toHaveLength(1)
  expect(sent[0].get('seen_on')).toBe('2026-06-11')
  expect(sent[0].get('file')).toMatchObject({ size: 1, type: 'image/jpeg' })
})

test('a sighting the server refuses keeps the form open with its reason, and cancel closes it saving nothing', async () => {
  let posts = 0
  server.use(
    http.post('/api/farm/sightings/:kind/real', () => {
      posts += 1
      return HttpResponse.json({ detail: 'Photos must be JPEG, PNG or WebP.' }, { status: 415 })
    }),
  )
  const user = userEvent.setup()
  const page = guide()

  await user.click(page.getByRole('button', { name: 'Seen one for real?' }))
  await user.click(page.getByRole('button', { name: 'Save sighting' }))
  expect(await page.findByRole('alert')).toHaveTextContent('Photos must be JPEG, PNG or WebP.')

  await user.click(page.getByRole('button', { name: 'Cancel' }))
  expect(page.queryByRole('form', { name: 'Seen for real' })).not.toBeInTheDocument()
  expect(page.queryByRole('status')).not.toBeInTheDocument()
  expect(posts).toBe(1)
})

test('a visitor page opens its sketches: each one kept with its source, day, time and weather, the rest not yet seen', async () => {
  const user = userEvent.setup()
  const page = guide(NO_FARM, SIGHTINGS, [], [
    { visitor_key: 'northern_cardinal', act: 'preen', seen_at: '2026-01-16T13:12:00Z', temp_f: 40.6, precip_in: 0.2 },
  ])
  const cardinal = within(page.getByText('Northern cardinal').closest('li') ?? document.body)

  await user.click(cardinal.getByRole('button', { name: /Sketches/ }))

  const strip = within(cardinal.getByRole('list', { name: 'Sketches' }))
  const preen = strip.getByText('Preening').closest('li')
  expect(preen).toHaveTextContent('Cardinals often preen from a high branch of a shrub.')
  expect(preen).toHaveTextContent('Jan 16, 7:12 AM, 41 °F, a rainy day')
  expect(within(preen ?? document.body).getByRole('link', { name: 'Source' })).toHaveAttribute(
    'href',
    'https://www.allaboutbirds.org/guide/Northern_Cardinal/lifehistory',
  )
  expect(strip.getByText('Perched').closest('li')).toHaveTextContent('Not yet seen')
  expect(strip.getAllByText('Not yet seen')).toHaveLength(4)
  expect(strip.getByText('Singing at dawn').closest('li')).toHaveTextContent('Not yet seen. Early mornings in spring.')
  await vi.waitFor(() => expect(preen?.querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,BB'))
})

test('a visitor met says when to look for each act that keeps a real hour or weather, with its source', () => {
  const page = guide()

  const cardinal = page.getByText('Northern cardinal').closest('li')
  if (!cardinal) throw new Error('no cardinal card')
  expect(cardinal).toHaveTextContent('Dawn song: early mornings in spring.')
  expect(within(cardinal).getByRole('link', { name: 'Dawn song' })).toHaveAttribute('href', 'https://www.nationalgeographic.com/animals/article/birds-dawn-chorus')
  expect(page.getByText('Monarch').closest('li')).toHaveTextContent('Basking: chilly, dry, sunny mornings.')
})

test('the quiet count sits in the guide, and counting in the real garden opens Seen for real', async () => {
  const user = userEvent.setup()
  const page = guide()

  const count = within(page.getByRole('region', { name: 'A quiet count' }))
  await user.click(count.getByRole('button', { name: 'Count in the real garden too' }))

  expect(page.getByRole('form', { name: 'Seen for real' })).toBeInTheDocument()
})
