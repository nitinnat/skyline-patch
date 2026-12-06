import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { Garden } from '../api/types'
import { demoGarden, fictionalTown, server } from '../test/handlers'
import { LocationSheet } from './LocationSheet'

function renderSheet(garden: Garden = demoGarden) {
  const onSaved = vi.fn()
  const patched = vi.fn()
  server.use(
    http.patch('/api/garden', async ({ request }) => {
      patched(await request.json())
      return HttpResponse.json(demoGarden)
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocationSheet garden={garden} onSaved={onSaved} onClose={vi.fn()} />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), onSaved, patched }
}

function stubLocation(answer: (ok: PositionCallback, fail: PositionErrorCallback) => void) {
  const getCurrentPosition = vi.fn(answer)
  Object.defineProperty(navigator, 'geolocation', { value: { getCurrentPosition }, configurable: true })
  return getCurrentPosition
}

const here = (ok: PositionCallback) => ok({ coords: { latitude: 40.0123, longitude: -100.0456 } } as GeolocationPosition)
const searchBox = () => screen.getByLabelText('Nearest town or city').closest('div')?.parentElement

test('idle: one way to find you, the search, and Save waits for a place', () => {
  renderSheet()

  expect(screen.getByRole('dialog', { name: 'Set your location' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeInTheDocument()
  expect(screen.getByLabelText('Nearest town or city')).toBeInTheDocument()
  expect(screen.queryByLabelText('Garden name')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})

test('the current location sits at the top, marked when it is still the placeholder', () => {
  renderSheet()

  expect(screen.getByText('Now').parentElement).toHaveTextContent('Now40.00° N, 100.00° W (placeholder)')
})

test('the current location names its town when the garden has one', () => {
  renderSheet({ ...demoGarden, latitude: 12.5, longitude: 45.5, place_name: 'Fernhollow, Lowmarsh' })

  expect(screen.getByText('Now').parentElement).toHaveTextContent('NowFernhollow, Lowmarsh 12.50° N, 45.50° E')
})

test('locating: a pin bobs while the browser looks', async () => {
  stubLocation(() => {})
  const { user } = renderSheet()

  await user.click(screen.getByRole('button', { name: 'Use my location' }))

  expect(screen.getByRole('status')).toHaveTextContent('Finding you...')
  expect(screen.queryByRole('button', { name: 'Use my location' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})

test('found: shows the town, its region and the rounded position, and saves the town as the place name', async () => {
  stubLocation(here)
  server.use(http.get('/api/town', () => HttpResponse.json(fictionalTown)))
  const { user, onSaved, patched } = renderSheet()

  await user.click(screen.getByRole('button', { name: 'Use my location' }))

  const found = await screen.findByRole('status')
  expect(within(found).getByText('Fernhollow')).toBeInTheDocument()
  expect(within(found).getByText('Lowmarsh, Fictionland')).toBeInTheDocument()
  expect(within(found).getByText('40.01° N, 100.05° W')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  expect(patched).toHaveBeenCalledWith({
    latitude: 40.01,
    longitude: -100.05,
    timezone: 'America/Chicago',
    place_name: 'Fernhollow, Lowmarsh',
  })
})

test('found with no town nearby: says so, shows the position, and saves no place name', async () => {
  stubLocation(here)
  const { user, patched } = renderSheet()

  await user.click(screen.getByRole('button', { name: 'Use my location' }))

  const found = await screen.findByRole('status')
  expect(found).toHaveTextContent('No town nearby')
  expect(found).toHaveTextContent('40.01° N, 100.05° W')
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(patched).toHaveBeenCalledWith(expect.objectContaining({ place_name: null })))
})

test('denied: explains how to allow it and highlights the town search', async () => {
  stubLocation((_, fail) => fail({ code: 1 } as GeolocationPositionError))
  const { user } = renderSheet()
  expect(searchBox()).not.toHaveAttribute('data-highlighted')

  await user.click(screen.getByRole('button', { name: 'Use my location' }))

  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Location is blocked for this site')
  expect(alert).toHaveTextContent("Allow it in your browser's site settings, or search for your town below.")
  expect(within(alert).queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  expect(searchBox()).toHaveAttribute('data-highlighted')
})

test('timed out: offers another try, which can then find the town', async () => {
  let attempt = 0
  const locate = stubLocation((ok, fail) =>
    attempt++ ? here(ok) : fail({ code: 3 } as GeolocationPositionError),
  )
  server.use(http.get('/api/town', () => HttpResponse.json(fictionalTown)))
  const { user } = renderSheet()

  await user.click(screen.getByRole('button', { name: 'Use my location' }))
  const alert = await screen.findByRole('alert')
  expect(alert).toHaveTextContent('Finding you took too long')
  expect(searchBox()).toHaveAttribute('data-highlighted')

  await user.click(within(alert).getByRole('button', { name: 'Try again' }))

  expect(await screen.findByText('Fernhollow')).toBeInTheDocument()
  expect(locate).toHaveBeenCalledTimes(2)
  expect(screen.queryByLabelText('Nearest town or city')).not.toBeInTheDocument()
})

test('search results show the region and country, and a picked town is saved as town and region', async () => {
  const { user, onSaved, patched } = renderSheet()

  await user.type(screen.getByLabelText('Nearest town or city'), 'Demo')
  const result = await screen.findByRole('button', { name: 'Demo Town, Nebraska, United States' })
  expect(result).toHaveTextContent('Demo TownNebraska, United States')
  await user.click(result)

  expect(within(screen.getByRole('status')).getByText('Demo Town')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Save' }))
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  expect(patched).toHaveBeenCalledWith({
    latitude: 40.0,
    longitude: -100.0,
    timezone: 'America/Chicago',
    place_name: 'Demo Town, Nebraska',
  })
})

test('a picked town collapses the search until it is opened again', async () => {
  const { user } = renderSheet()

  await user.type(screen.getByLabelText('Nearest town or city'), 'Demo')
  await user.click(await screen.findByRole('button', { name: 'Demo Town, Nebraska, United States' }))
  expect(screen.queryByLabelText('Nearest town or city')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Search for another town' }))
  expect(screen.getByLabelText('Nearest town or city')).toHaveValue('')
})

test('the clear button empties the town search in the game style, not the browser one', async () => {
  const { user } = renderSheet()

  await user.type(screen.getByLabelText('Nearest town or city'), 'Demo')
  await user.click(screen.getByRole('button', { name: 'Clear town search' }))

  expect(screen.getByLabelText('Nearest town or city')).toHaveValue('')
  expect(screen.queryByRole('button', { name: 'Clear town search' })).not.toBeInTheDocument()
})

test('a picked town can still be swapped for where you are', async () => {
  stubLocation(here)
  server.use(http.get('/api/town', () => HttpResponse.json(fictionalTown)))
  const { user } = renderSheet()

  await user.type(screen.getByLabelText('Nearest town or city'), 'Demo')
  await user.click(await screen.findByRole('button', { name: 'Demo Town, Nebraska, United States' }))
  await user.click(screen.getByRole('button', { name: 'Use my location' }))

  expect(await screen.findByText('Fernhollow')).toBeInTheDocument()
  expect(screen.queryByText('Demo Town')).not.toBeInTheDocument()
})

test('the location sheet reports the cover it takes to the farm, and clears it once it closes', () => {
  const onCover = vi.fn()
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LocationSheet garden={demoGarden} onSaved={vi.fn()} onClose={vi.fn()} onCover={onCover} />
    </QueryClientProvider>,
  )
  expect(onCover).toHaveBeenCalled()

  unmount()

  expect(onCover).toHaveBeenLastCalledWith({ bottom: 0, right: 0 })
})
