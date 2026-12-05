import { render, screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { FieldGuide } from './FieldGuide'

vi.mock('../world/portraits', () => ({ portraits: () => new Map([['monarch', 'data:image/png;base64,AA']]) }))

const SIGHTINGS = [
  { kind: 'monarch', first_seen_at: '2026-07-04T15:00:00Z' },
  { kind: 'northern_cardinal', first_seen_at: '2026-01-16T03:30:00Z' },
]

const guide = () => {
  render(<FieldGuide sightings={SIGHTINGS} timezone="America/Chicago" onClose={() => {}} />)
  return within(screen.getByRole('dialog', { name: 'Field guide' }))
}

test('the guide counts the visitors met out of every kind, shelf by shelf', () => {
  const page = guide()

  expect(page.getByText('2 of 24')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Birds' })).getByText('1 of 9')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Butterflies' })).getByText('1 of 8')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Moths' })).getByText('0 of 3')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Bees and dragonflies' })).getByText('0 of 4')).toBeInTheDocument()
})

test('a visitor met shows its name, the garden day it was first seen and what drew it', () => {
  const page = guide()

  const cardinal = page.getByText('Northern cardinal').closest('li')
  if (!cardinal) throw new Error('no cardinal card')
  expect(cardinal).toHaveTextContent('Met Jan 15')
  expect(cardinal).toHaveTextContent('Came to bathe in your bird bath.')
  expect(page.getByText('Monarch').closest('li')).toHaveTextContent('Came for your flowers in bloom.')
})

test('a visitor not met yet shows a silhouette and a hint, never its name, and nothing says it was missed', async () => {
  const page = guide()

  expect(page.getAllByText('Summer nights, near a light')).toHaveLength(2)
  expect(page.queryByText('Luna moth')).not.toBeInTheDocument()
  expect(page.getAllByRole('listitem')).toHaveLength(24)
  expect(screen.getByRole('dialog').textContent).not.toMatch(/miss|streak|lost|late|again tomorrow/i)
  await vi.waitFor(() => expect(page.getByText('Monarch').closest('li')?.querySelector('img')).toHaveAttribute('src'))
})
