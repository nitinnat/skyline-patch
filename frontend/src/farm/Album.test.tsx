import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { demoFarm, demoGarden } from '../test/handlers'
import { AlbumButton, AlbumSheet, type AlbumTab } from './Album'

vi.mock('../world/portraits', () => ({ portraits: () => new Map() }))

const album = (open: AlbumTab) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AlbumSheet
        open={open}
        farm={demoFarm}
        sightings={[]}
        latitude={40}
        longitude={-100}
        timezone="America/Chicago"
        season="spring"
        postcards={{ canSnap: true, snapping: false, onSnap: () => {} }}
        onItem={() => {}}
        onClaimed={() => {}}
        onClose={() => {}}
      />
    </QueryClientProvider>,
  )

test('the album button carries the level and what is left to the next', () => {
  render(<AlbumButton progress={demoGarden} onOpen={() => {}} />)

  expect(screen.getByRole('button', { name: 'Album: level 2, 106 experience to level 3' })).toHaveTextContent('2')
})

test('the album button ring pulses only while a level-up is being celebrated', () => {
  const { container, rerender } = render(<AlbumButton progress={demoGarden} onOpen={() => {}} />)
  expect(container.querySelector('[data-pulse]')).toBeNull()

  rerender(<AlbumButton progress={demoGarden} celebrating onOpen={() => {}} />)
  expect(container.querySelector('[data-pulse]')).not.toBeNull()
})

test('the album opens on the tab asked for, and its tabs hold projects, the level, field guide, postcards, collection, harvests, almanac, calendar, photos and the year book', async () => {
  album('postcards')
  const sheet = within(screen.getByRole('dialog', { name: 'Album' }))

  expect(sheet.getAllByRole('tab').map((tab) => tab.getAttribute('aria-label'))).toEqual(['Projects', 'Level', 'Field guide', 'Postcards', 'Collection', 'Harvests', 'Almanac', 'Calendar', 'Photos', 'Year book'])
  expect(sheet.getByRole('tab', { name: 'Postcards' })).toHaveAttribute('aria-selected', 'true')
  expect(sheet.getByRole('button', { name: 'Take a postcard' })).toBeInTheDocument()

  await userEvent.click(sheet.getByRole('tab', { name: 'Field guide' }))
  expect(sheet.getByText('0 of 37')).toBeInTheDocument()
  expect(sheet.queryByRole('button', { name: 'Take a postcard' })).not.toBeInTheDocument()

  await userEvent.click(sheet.getByRole('tab', { name: 'Collection' }))
  expect(sheet.getByRole('listitem', { name: 'Spring, 0 of 3' })).toBeInTheDocument()

  await userEvent.click(sheet.getByRole('tab', { name: 'Harvests' }))
  expect(await sheet.findByRole('region', { name: 'Spring 2026' })).toHaveTextContent('Vegetable bed, harvested whole May 12')

  await userEvent.click(sheet.getByRole('tab', { name: 'Almanac' }))
  expect(await sheet.findByRole('region', { name: 'Frosts 2025' })).toHaveTextContent('191 frost-free days')

  await userEvent.click(sheet.getByRole('tab', { name: 'Calendar' }))
  expect(await sheet.findByRole('listitem', { name: 'First harvest: Tomato' })).toBeInTheDocument()

  await userEvent.click(sheet.getByRole('tab', { name: 'Photos' }))
  expect(await sheet.findByRole('region', { name: 'June 2026' })).toBeInTheDocument()

  await userEvent.click(sheet.getByRole('tab', { name: 'Level' }))
  expect(sheet.getByRole('region', { name: 'New in the shop at level 3' })).toBeInTheDocument()

  await userEvent.click(sheet.getByRole('tab', { name: 'Projects' }))
  expect(await sheet.findByRole('listitem', { name: 'Bird Table' })).toBeInTheDocument()
})

test('a dot on the album button says a project is ready to claim', () => {
  const { container, rerender } = render(<AlbumButton progress={demoGarden} onOpen={() => {}} />)
  expect(container.querySelector('[data-ready]')).toBeNull()

  rerender(<AlbumButton progress={demoGarden} ready onOpen={() => {}} />)
  expect(container.querySelector('[data-ready]')).not.toBeNull()
  expect(screen.getByRole('button', { name: /a project is ready to claim$/ })).toBeInTheDocument()
})

test('five tabs fit a phone by cutting the field guide to Guide, which a laptop spells out', () => {
  const { unmount } = album('level')
  expect(screen.getByRole('tab', { name: 'Field guide' })).toHaveTextContent(/^Guide$/)
  unmount()

  const narrow = window.matchMedia
  window.matchMedia = (query) => Object.assign(narrow(query), { matches: true })
  album('level')
  window.matchMedia = narrow

  expect(screen.getByRole('tab', { name: 'Field guide' })).toHaveTextContent(/^Field guide$/)
})

test('the album reports the cover it takes to the farm, and clears it once it closes', () => {
  const onCover = vi.fn()
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <AlbumSheet
        open="level"
        farm={demoFarm}
        sightings={[]}
        latitude={40}
        longitude={-100}
        timezone="America/Chicago"
        season="spring"
        postcards={{ canSnap: true, snapping: false, onSnap: () => {} }}
        onItem={() => {}}
        onClaimed={() => {}}
        onClose={() => {}}
        onCover={onCover}
      />
    </QueryClientProvider>,
  )
  expect(onCover).toHaveBeenCalled()

  unmount()

  expect(onCover).toHaveBeenLastCalledWith({ bottom: 0, right: 0 })
})
