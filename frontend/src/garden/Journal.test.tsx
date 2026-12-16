import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { StrictMode } from 'react'
import { expect, test, vi } from 'vitest'
import type { Journal } from '../api/types'
import { demoToday, server } from '../test/handlers'
import { JournalSheet } from './Journal'

vi.mock('../components/plantThumbs', () => ({ plantThumb: () => null }))

const pot = demoToday.areas[0].pots[0]
const [plant] = pot.plants

const journal: Journal = {
  plant: { id: plant.id, pot_id: pot.id, name: plant.name, variety: null, species: 'Basil', stage: 'blooming', yard: 'Balcony', since: '2025-03-04' },
  photos: [
    { id: 11, url: '/media/a.png', day: '2025-03-10', stage: 'seedling' },
    { id: 12, url: '/media/b.png', day: '2025-04-02', stage: 'growing' },
    { id: 13, url: '/media/c.png', day: '2025-04-20', stage: 'growing' },
    { id: 14, url: '/media/d.png', day: '2025-06-01', stage: 'blooming' },
  ],
  milestones: [
    { kind: 'first_watered', day: '2025-03-04', stage: null },
    { kind: 'first_flower', day: '2025-05-28', stage: 'blooming' },
    { kind: 'frost', day: '2025-12-21', stage: null },
  ],
  totals: { watered: 23, sheltered: 2, photos: 4, harvests: 0, picked: null, fed: 0 },
  threads: [],
  waterings: [],
}

function serveJournal(first: Journal) {
  let current = first
  const seen = vi.fn()
  server.use(
    http.get(`/api/plants/${plant.id}/journal`, () => HttpResponse.json(current)),
    http.post(`/api/plants/${plant.id}/journal/seen`, () => {
      seen()
      return new HttpResponse(null, { status: 204 })
    }),
    http.get(`/api/pots/${pot.id}/history`, () => HttpResponse.json([])),
  )
  return { seen, replace: (next: Journal) => (current = next) }
}

function renderJournal(strict = false) {
  const page = (
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <JournalSheet pot={pot} plant={plant} onClose={() => {}} />
    </QueryClientProvider>
  )
  render(strict ? <StrictMode>{page}</StrictMode> : page)
  return userEvent.setup({ pointerEventsCheck: 0 })
}

const sheet = async () => within(await screen.findByRole('dialog', { name: "Basil's journal" }))

test('the journal reads as a keepsake: its story, milestones and care in one line', async () => {
  const { seen } = serveJournal(journal)
  renderJournal()
  const page = await sheet()

  expect(await page.findByText('With you since March 2025')).toBeInTheDocument()
  expect(page.getByText('Basil · Balcony')).toBeInTheDocument()
  expect(page.getAllByRole('listitem').filter((item) => item.closest('ol'))).toHaveLength(3)
  expect(page.getByText('First watering')).toBeInTheDocument()
  expect(page.getByText('Came through a frost')).toBeInTheDocument()
  expect(page.getByText('23 waterings · Sheltered 2 times · 4 photos')).toBeInTheDocument()
  await waitFor(() => expect(seen).toHaveBeenCalledTimes(1))
})

test('the photo strip groups photos by the stage they were taken in, in date order', async () => {
  serveJournal(journal)
  renderJournal()
  const page = await sheet()
  const strip = await page.findByRole('region', { name: 'Photos' })

  const groups = within(strip)
    .getAllByRole('region')
    .map((group) => [group.getAttribute('aria-label'), within(group).getAllByRole('button').map((b) => b.getAttribute('aria-label'))])
  expect(groups).toEqual([
    ['Seedling', ['Photo from Mar 10, 2025']],
    ['Growing', ['Photo from Apr 2, 2025', 'Photo from Apr 20, 2025']],
    ['Flowering or fruiting', ['Photo from Jun 1, 2025']],
  ])
})

test('a plant without photos invites the first one, and milestones not reached are left out', async () => {
  serveJournal({ ...journal, photos: [], milestones: [], totals: { watered: 0, sheltered: 0, photos: 0, harvests: 0, picked: null, fed: 0 } })
  renderJournal()
  const page = await sheet()

  expect(await page.findByText('No photos yet, add the first one')).toBeInTheDocument()
  expect(page.queryByText('Milestones')).not.toBeInTheDocument()
  expect(page.queryByText(/days?\b/)).not.toBeInTheDocument()
})

test('tapping a photo opens the viewer on that photo', async () => {
  serveJournal(journal)
  const user = renderJournal()
  const page = await sheet()

  await user.click(await page.findByRole('button', { name: 'Photo from Apr 20, 2025' }))

  const viewer = within(await screen.findByRole('dialog', { name: 'Photos of Basil' }))
  expect(viewer.getByText('3 of 4')).toBeInTheDocument()
  expect(viewer.getByText('Apr 20, 2025')).toBeInTheDocument()
  expect(viewer.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 3 of 4')
  await user.click(viewer.getByRole('button', { name: 'Close photos' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Photos of Basil' })).not.toBeInTheDocument())
})

test('a pot with three or more photos plays them as a time-lapse', async () => {
  serveJournal(journal)
  const user = renderJournal()
  const page = await sheet()

  await user.click(await page.findByRole('button', { name: 'Play time-lapse' }))
  const lapse = within(await screen.findByRole('dialog', { name: 'Time-lapse of Basil' }))
  expect(lapse.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 1 of 4')
  expect(lapse.getByRole('status')).toHaveTextContent('SeedlingMar 10, 2025')
  await user.click(lapse.getByRole('button', { name: 'Close time-lapse' }))
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Time-lapse of Basil' })).not.toBeInTheDocument())
})

test('two photos are not enough for a time-lapse', async () => {
  serveJournal({ ...journal, photos: journal.photos.slice(0, 2) })
  renderJournal()
  const page = await sheet()

  expect(await page.findByRole('button', { name: 'Photo from Apr 2, 2025' })).toBeInTheDocument()
  expect(page.queryByRole('button', { name: 'Play time-lapse' })).not.toBeInTheDocument()
})

test('a photo added from the journal names the plant and shows in the strip straight away', async () => {
  const { replace } = serveJournal({ ...journal, photos: [], totals: { ...journal.totals, photos: 0 } })
  const sent = vi.fn()
  server.use(
    http.post(`/api/plants/${plant.id}/photo`, () => {
      sent()
      replace({ ...journal, photos: [{ id: 15, url: '/media/new.png', day: '2026-06-15', stage: 'blooming' }] })
      return HttpResponse.json({ log_id: 9, photo_url: '/media/new.png' }, { status: 201 })
    }),
  )
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:preview' }))
  const user = renderJournal()
  const page = await sheet()
  await page.findByText('No photos yet, add the first one')

  await user.upload(page.getByLabelText('Add photo'), new File(['x'], 'leaf.png', { type: 'image/png' }))

  expect(await page.findByRole('button', { name: 'Photo from Jun 15, 2026' })).toBeInTheDocument()
  expect(sent).toHaveBeenCalledTimes(1)
  expect(page.getByText('Saved to this journal. Add another any time.')).toBeInTheDocument()
})

test('opening the journal marks it seen once, even when React runs the effect twice in development', async () => {
  const { seen } = serveJournal(journal)
  renderJournal(true)
  const page = await sheet()
  await page.findByText('With you since March 2025')

  await waitFor(() => expect(seen).toHaveBeenCalled())
  expect(seen).toHaveBeenCalledTimes(1)
})

test('each look closer reads as a gentle thread: noticed, tip, and how it went', async () => {
  serveJournal({
    ...journal,
    threads: [
      { noticed_on: '2026-01-02', symptom: 'pests', tip: 'A firm spray of water.', check_back_on: '2026-01-05', outcome: 'better', outcome_on: '2026-01-05', photo: null },
      { noticed_on: '2026-01-14', symptom: 'crispy_edges', tip: 'Water deeply.', check_back_on: '2026-01-17', outcome: null, outcome_on: null, photo: null },
    ],
  })
  renderJournal()

  const section = (await sheet()).getByRole('region', { name: 'Looking closer' })

  expect(within(section).getAllByRole('listitem').map((thread) => thread.textContent)).toEqual([
    'Noticed crispy edgesJan 14, 2026Water deeply.Checking back on Saturday, Jan 17',
    'Noticed pestsJan 2, 2026A firm spray of water.Perking upJan 5, 2026',
  ])
})

test('a journal with no look closer shows no thread section', async () => {
  serveJournal(journal)
  renderJournal()

  expect(await (await sheet()).findByText('Milestones')).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Looking closer' })).not.toBeInTheDocument()
})

test('a fruiting plant names its first fruit and counts what was picked', async () => {
  serveJournal({
    ...journal,
    milestones: [{ kind: 'first_fruit', day: '2025-07-02', stage: null }],
    totals: { watered: 23, sheltered: 2, photos: 4, harvests: 7, picked: 30, fed: 0 },
  })
  renderJournal()
  const page = await sheet()

  expect(await page.findByText('First fruit')).toBeInTheDocument()
  expect(page.getByText('23 waterings · Sheltered 2 times · 4 photos · 30 picked, 7 harvests')).toBeInTheDocument()
})

test('feeds count in the journal like other care', async () => {
  serveJournal({ ...journal, totals: { ...journal.totals, fed: 3 } })
  renderJournal()
  const page = await sheet()

  expect(await page.findByText('23 waterings · Sheltered 2 times · 4 photos · Fed 3 times')).toBeInTheDocument()
})

test('the journal shows individual waterings on their garden dates', async () => {
  serveJournal({ ...journal, waterings: ['2026-06-14', '2026-06-10'] })
  renderJournal()
  const page = await sheet()
  const recent = within(await page.findByRole('region', { name: 'Recent waterings' }))
  expect(recent.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
    'WateredSunday, Jun 14',
    'WateredWednesday, Jun 10',
  ])
})

test('the family tree names the parent and the day it was taken, then this plant and what grew from it', async () => {
  serveJournal({
    ...journal,
    parent: { plant_id: 1, name: 'Old basil', method: 'cutting', on: '2025-03-01', growing: false },
    children: [
      { plant_id: 8, name: 'Basil', method: 'division', on: '2025-06-02', growing: true },
      { plant_id: 9, name: 'Basil', method: 'seed', on: '2025-09-10', growing: true },
    ],
  })
  renderJournal()
  const family = within(await (await sheet()).findByRole('region', { name: 'Family' }))

  const parent = family.getByText('Old basil').closest('li')!
  expect(within(parent).getByText('Cutting taken Mar 1, 2025 · no longer growing')).toBeInTheDocument()
  const self = within(parent).getByText('This plant').closest('li')!
  expect(within(self).getByText('Divided Jun 2, 2025')).toBeInTheDocument()
  expect(within(self).getByText('Seed saved Sep 10, 2025')).toBeInTheDocument()
})

test('a plant with no linked family has no family tree', async () => {
  serveJournal({ ...journal, parent: null, children: [] })
  renderJournal()
  await (await sheet()).findByText('First watering')

  expect(screen.queryByRole('region', { name: 'Family' })).not.toBeInTheDocument()
})
