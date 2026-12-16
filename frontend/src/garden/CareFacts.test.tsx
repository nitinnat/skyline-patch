import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import type { TodayPlant } from '../api/types'
import { demoToday } from '../test/handlers'
import { sourceNames } from './CareFacts'
import { PotSheet } from './PotSheet'

vi.mock('../components/plantThumbs', () => ({ plantThumb: () => null, modelThumb: () => null }))

const [basilPot] = demoToday.areas[0].pots
const [stock] = basilPot.plants

const basil: TodayPlant = {
  ...stock,
  name: 'Basil',
  scientific_name: 'Ocimum basilicum',
  water_interval_days: 2,
  min_temp_f: 50,
  max_temp_f: 100,
  max_wind_mph: 25,
  light: 'full_sun',
  notes: 'Pinch the tips to keep it bushy.',
  sources: ['https://www.example.org/basil', 'https://extension.example.edu/herbs.pdf', 'https://www.example.org/chart.pdf'],
}
const mystery: TodayPlant = {
  ...stock,
  id: 99,
  name: 'Mystery fern',
  catalogue_key: null,
  scientific_name: null,
  water_interval_days: 1,
  min_temp_f: 45,
  max_temp_f: 85,
  max_wind_mph: 20,
  light: null,
  notes: null,
  sources: [],
  estimated: true,
}

function sheet() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PotSheet
        pot={{ ...basilPot, plants: [basil, mystery] }}
        quests={[]}
        day="2026-06-15"
        timezone="America/Chicago"
        onToast={vi.fn()}
        onPaid={vi.fn()}
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  )
  return within(screen.getByRole('dialog', { name: 'Basil, Mystery fern' }))
}

async function opened(view: ReturnType<typeof sheet>, name: string) {
  const row = view.getByRole('button', { name })
  expect(row).toHaveAttribute('aria-expanded', 'false')
  await userEvent.click(row)
  expect(row).toHaveAttribute('aria-expanded', 'true')
  return view.getByRole('list', { name })
}

test('each plant opens its own care facts from its profile, and leaves out a note or sources it does not have', async () => {
  const view = sheet()
  const about = await opened(view, 'About Basil')
  expect(view.getByRole('button', { name: 'About Mystery fern' })).toHaveAttribute('aria-expanded', 'false')

  expect(within(about).getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Ocimum basilicum',
    'Water about every 2 days in mild weather',
    'Shelter below 50°F, above 100°F, in gusts over 25 mph',
    'Full sun',
    'Pinch the tips to keep it bushy.',
    'Sources: example.org, extension.example.edu, example.org 2',
  ])

  const fern = await opened(view, 'About Mystery fern')
  expect(within(fern).getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    'Water about every day in mild weather',
    'Shelter below 45°F, above 85°F, in gusts over 20 mph',
  ])
  expect(view.getByText('Estimated')).toBeInTheDocument()
})

test('sources open in a new tab without handing the page over, and a plant without sources has no links', async () => {
  const view = sheet()
  const links = within(await opened(view, 'About Basil')).getAllByRole('link')
  expect(links.map((link) => link.getAttribute('href'))).toEqual(basil.sources)
  for (const link of links) {
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener noreferrer')
  }
  expect(within(await opened(view, 'About Mystery fern')).queryAllByRole('link')).toEqual([])
})

test('a lone plant reads About this plant, folded until it is opened', async () => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PotSheet
        pot={{ ...basilPot, plants: [basil] }}
        quests={[]}
        day="2026-06-15"
        timezone="America/Chicago"
        onToast={vi.fn()}
        onPaid={vi.fn()}
        onClose={vi.fn()}
      />
    </QueryClientProvider>,
  )
  const row = screen.getByRole('button', { name: 'About this plant' })
  expect(row).toHaveAttribute('aria-expanded', 'false')
  expect(document.getElementById(row.getAttribute('aria-controls') ?? '')).toHaveAttribute('inert')
})

test('source names are their hosts, numbered where a host repeats', () => {
  expect(sourceNames(['https://www.a.org/1', 'https://b.edu/x', 'https://a.org/2'])).toEqual(['a.org', 'b.edu', 'a.org 2'])
})
