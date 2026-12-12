import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { keys } from '../api/queries'
import type { Stage, TodayPlant, TodayPot } from '../api/types'
import { looks } from '../components/ui'
import { demoGarden, demoToday, server } from '../test/handlers'
import { only, type Season } from '../world/season'
import { PotSheet } from './PotSheet'

vi.mock('../components/plantThumbs', () => ({ plantThumb: () => null, modelThumb: () => null }))

const [basilPot] = demoToday.areas[0].pots
const [basil] = basilPot.plants

const cherry = (stage: Stage = 'growing'): TodayPlant => ({
  ...basil,
  id: 41,
  name: 'Sweet cherry',
  stage,
  category: 'fruiting',
  catalogue_key: 'sweet-cherry',
  harvest: 'pick',
  harvest_months: [5, 6, 7, 8],
  deciduous: true,
})
const lemon: TodayPlant = {
  ...cherry(),
  id: 42,
  name: 'Lemon',
  catalogue_key: 'lemon',
  harvest_months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
  deciduous: false,
}

const potOf = (plant: TodayPlant): TodayPot => ({ ...basilPot, plants: [plant] })

function sheet(plant: TodayPlant, season: Season, day: string, latitude = 40) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(keys.garden, { ...demoGarden, latitude })
  render(
    <QueryClientProvider client={client}>
      <PotSheet
        pot={potOf(plant)}
        quests={[]}
        day={day}
        timezone="America/Chicago"
        season={{ season, progress: 0.3, mix: only(season) }}
        onToast={vi.fn()}
        onPaid={vi.fn()}
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  )
  return within(screen.getByRole('dialog', { name: plant.name }))
}

function servePatches() {
  const patched = vi.fn()
  server.use(
    http.patch('/api/plants/:id', async ({ params, request }) => {
      patched(params.id, await request.json())
      return HttpResponse.json({ ...demoGarden.areas[0].pots[0].plants[0], id: 41, milestone: null })
    }),
  )
  return patched
}

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

test('a deciduous plant growing in winter is offered Dormant, and taking it sends what the Dormant segment does', async () => {
  const patched = servePatches()
  const user = userEvent.setup()
  const pot = sheet(cherry(), 'winter', '2026-12-12')

  expect(pot.getByText('The Sweet cherry rests bare through winter. Mark it Dormant?')).toBeVisible()
  await user.click(pot.getByRole('button', { name: 'Mark Dormant' }))
  await waitFor(() => expect(patched).toHaveBeenCalledTimes(1))
  await waitFor(() => expect(pot.getByRole('radio', { name: 'Dormant' })).toBeEnabled())
  await user.click(pot.getByRole('radio', { name: 'Dormant' }))

  await waitFor(() => expect(patched).toHaveBeenCalledTimes(2))
  expect(patched.mock.calls[0]).toEqual(['41', { stage: 'dormant' }])
  expect(patched.mock.calls[1]).toEqual(patched.mock.calls[0])
})

test('a dismissed offer stays away for the rest of that winter and comes back the next', async () => {
  const user = userEvent.setup()
  const pot = sheet(cherry(), 'winter', '2026-12-12')

  await user.click(pot.getByRole('button', { name: 'Not now' }))
  expect(pot.queryByRole('button', { name: 'Mark Dormant' })).toBeNull()

  cleanup()
  expect(sheet(cherry(), 'winter', '2027-02-20').queryByRole('button', { name: 'Mark Dormant' })).toBeNull()
  cleanup()
  expect(sheet(cherry(), 'winter', '2027-12-05').getByRole('button', { name: 'Mark Dormant' })).toBeVisible()
})

test('a lemon in winter, or a deciduous plant already Dormant, is offered nothing', () => {
  expect(sheet(lemon, 'winter', '2026-12-12').queryByRole('button', { name: /^Mark/ })).toBeNull()
  cleanup()
  expect(sheet(cherry('dormant'), 'winter', '2026-12-12').queryByRole('button', { name: /^Mark/ })).toBeNull()
})

test('a deciduous plant still Dormant in spring is offered Growing', async () => {
  const patched = servePatches()
  const user = userEvent.setup()
  const pot = sheet(cherry('dormant'), 'spring', '2027-03-20')

  expect(pot.getByText('Leafing out? Mark it Growing.')).toBeVisible()
  await user.click(pot.getByRole('button', { name: 'Mark Growing' }))

  await waitFor(() => expect(patched).toHaveBeenCalledExactlyOnceWith('41', { stage: 'growing' }))
})

test.each([
  ['2026-10-12T18:00:00Z', 40, 'autumn', 'quiet'],
  ['2026-06-12T18:00:00Z', 40, 'summer', 'primary'],
  ['2026-12-12T18:00:00Z', -33, 'summer', 'primary'],
] as const)('on %s at latitude %d in %s the cherry harvest button is %s, and still picks', async (now, latitude, season, look) => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(now))
  const picked = vi.fn()
  server.use(http.post('/api/plants/:id/picked', ({ params }) => {
    picked(params.id)
    return HttpResponse.json({ log_id: 30, picked: 1, milestone: null, finished: false, message: 'Sweet cherry: 1 picked.' })
  }))
  const user = userEvent.setup()
  const harvest = within(sheet(cherry(), season, now.slice(0, 10), latitude).getByRole('region', { name: 'Sweet cherry harvest' }))
  const button = harvest.getByRole('button', { name: 'Picked' })

  expect(button).toHaveClass(...looks[look].split(' '))
  await user.click(button)
  await waitFor(() => expect(picked).toHaveBeenCalledExactlyOnceWith('41'))
})

const okra = (stage: Stage): TodayPlant => ({
  ...cherry(stage),
  id: 43,
  name: 'Okra',
  catalogue_key: 'okra',
  harvest_months: null,
  harvest_ends: true,
  deciduous: false,
})
const coriander = (stage: Stage): TodayPlant => ({
  ...okra(stage),
  id: 44,
  name: 'Coriander',
  catalogue_key: 'coriander',
  category: 'leafy_herb',
  harvest: 'cut',
})

test.each([
  ['an okra seedling', false, okra('seedling')],
  ['an okra growing towards its first flowers', false, okra('growing')],
  ['a flowering okra', true, okra('blooming')],
  ['a coriander seedling', false, coriander('seedling')],
  ['a growing coriander', true, coriander('growing')],
])('%s is offered a harvest: %s', (_name, offered, plant) => {
  const pot = sheet(plant, 'winter', '2026-12-12')

  expect(pot.queryByRole('button', { name: /^(Picked|Harvested)$/ }) !== null).toBe(offered)
  expect(pot.queryByRole('button', { name: 'Harvested the lot' }) !== null).toBe(offered)
})

test('a cherry standing bare in winter is offered no harvest', () => {
  expect(sheet(cherry(), 'winter', '2026-12-12').queryByRole('region', { name: 'Sweet cherry harvest' })).toBeNull()
  cleanup()
  expect(sheet(lemon, 'winter', '2026-12-12').getByRole('button', { name: 'Picked' })).toBeVisible()
})

// Whether `pot`'s Save note sits in a box that has been scrolled into view.
function saveShown(pot: ReturnType<typeof within>) {
  const save = pot.getByRole('button', { name: 'Save note' })
  return vi.mocked(Element.prototype.scrollIntoView).mock.contexts.some((box) => box instanceof Element && box.contains(save))
}

test('the note box is brought into view with its Save note once it has opened', async () => {
  vi.spyOn(Element.prototype, 'scrollIntoView')
  const user = userEvent.setup()
  const pot = sheet(okra('growing'), 'winter', '2026-12-12')

  await user.click(pot.getByRole('button', { name: 'Add a note' }))
  expect(saveShown(pot)).toBe(false)
  fireEvent.transitionEnd(pot.getByLabelText('Note (optional)'), { propertyName: 'grid-template-rows' })

  expect(saveShown(pot)).toBe(true)
})

test('where motion is reduced the note box opens at once and is brought into view at once', async () => {
  vi.spyOn(Element.prototype, 'scrollIntoView')
  const media = window.matchMedia
  vi.spyOn(window, 'matchMedia').mockImplementation((query) => Object.assign(media(query), { matches: query.includes('reduce') }))
  const user = userEvent.setup()
  const pot = sheet(okra('growing'), 'winter', '2026-12-12')

  await user.click(pot.getByRole('button', { name: 'Add a note' }))

  expect(saveShown(pot)).toBe(true)
})
