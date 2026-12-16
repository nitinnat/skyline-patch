import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { keys } from '../api/queries'
import type { Brood, FarmOut } from '../api/types'
import { demoFarm } from '../test/handlers'
import { bridge } from './bridge'
import { FieldGuidePage } from './FieldGuide'

vi.mock('../world/portraits', () => ({ portraits: () => new Map([['monarch', 'data:image/png;base64,AA']]) }))

const SIGHTINGS = [
  { kind: 'monarch', first_seen_at: '2026-07-04T15:00:00Z' },
  { kind: 'northern_cardinal', first_seen_at: '2026-01-16T03:30:00Z' },
]

const NO_FARM = { pots: [], layout: demoFarm.layout }

const guide = (farm: Pick<FarmOut, 'pots' | 'layout'> = NO_FARM, broods: Brood[] = []) => {
  const client = new QueryClient()
  client.setQueryData(keys.broods, broods)
  const { container } = render(
    <QueryClientProvider client={client}>
      <FieldGuidePage sightings={SIGHTINGS} timezone="America/Chicago" farm={farm} />
    </QueryClientProvider>,
  )
  return within(container)
}

test('a butterfly raised on his plants is marked raised here, on the day the first one came out', () => {
  const brood = { kind: 'monarch', plant_id: 1, pot_id: 1, laid_on: '2026-07-01' } as const
  const page = guide(NO_FARM, [
    { ...brood, id: 1, phase: 'emerged', emerged_on: '2026-08-09' },
    { ...brood, id: 2, phase: 'emerged', emerged_on: '2026-08-02' },
    { ...brood, id: 3, kind: 'cabbage_white', phase: 'caterpillar', emerged_on: null },
  ])

  expect(page.getByText('Monarch').closest('li')).toHaveTextContent('Raised here Aug 2')
  expect(page.queryAllByText(/Raised here/)).toHaveLength(1)
})

test('the guide counts the visitors met out of every kind, shelf by shelf', () => {
  const page = guide()

  expect(page.getByText('2 of 36')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Birds' })).getByText('1 of 14')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Butterflies' })).getByText('1 of 8')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Moths' })).getByText('0 of 4')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Bees and dragonflies' })).getByText('0 of 5')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Mammals' })).getByText('0 of 3')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Frogs and toads' })).getByText('0 of 2')).toBeInTheDocument()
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
  expect(moths.getByText('4 more moths to find')).toBeInTheDocument()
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
  const page = guide({ layout: demoFarm.layout, pots: [{ ...pot, plants: [milkweed, basil] }] })

  const monarch = page.getByText('Monarch').closest('li')
  if (!monarch) throw new Error('no monarch card')
  expect(monarch).toHaveTextContent('Caterpillars feed on: milkweeds.')
  expect(within(monarch).getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://www.canr.msu.edu/uploads/resources/pdfs/Milkweeds_Monarchs.pdf')
  expect(monarch).toHaveTextContent(`In your garden: Swamp milkweed (${yard?.name})`)
  expect(page.getByText('Northern cardinal').closest('li')).not.toHaveTextContent('Caterpillars')
})

test('without a host in his garden the page names none', () => {
  const monarch = guide().getByText('Monarch').closest('li')
  expect(monarch).toHaveTextContent('Caterpillars feed on: milkweeds.')
  expect(monarch).not.toHaveTextContent('In your garden')
})
