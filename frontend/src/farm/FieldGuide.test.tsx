import { act, render, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { bridge } from './bridge'
import { FieldGuidePage } from './FieldGuide'

vi.mock('../world/portraits', () => ({ portraits: () => new Map([['monarch', 'data:image/png;base64,AA']]) }))

const SIGHTINGS = [
  { kind: 'monarch', first_seen_at: '2026-07-04T15:00:00Z' },
  { kind: 'northern_cardinal', first_seen_at: '2026-01-16T03:30:00Z' },
]

const guide = () => {
  const { container } = render(<FieldGuidePage sightings={SIGHTINGS} timezone="America/Chicago" />)
  return within(container)
}

test('the guide counts the visitors met out of every kind, shelf by shelf', () => {
  const page = guide()

  expect(page.getByText('2 of 27')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Birds' })).getByText('1 of 11')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Butterflies' })).getByText('1 of 8')).toBeInTheDocument()
  expect(within(page.getByRole('region', { name: 'Moths' })).getByText('0 of 4')).toBeInTheDocument()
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
  expect(page.getAllByRole('listitem')).toHaveLength(27)
  expect(document.body.textContent).not.toMatch(/miss|streak|lost|late|again tomorrow/i)
  await vi.waitFor(() => expect(page.getByText('Monarch').closest('li')?.querySelector('img')).toHaveAttribute('src'))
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
