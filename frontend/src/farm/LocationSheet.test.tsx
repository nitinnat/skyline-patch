import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { demoGarden, server } from '../test/handlers'
import { LocationSheet } from './LocationSheet'

function renderSheet() {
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
      <LocationSheet garden={demoGarden} onSaved={onSaved} onClose={vi.fn()} />
    </QueryClientProvider>,
  )
  return { user: userEvent.setup(), onSaved, patched }
}

test('offers only the location controls, and Save waits for a town', () => {
  renderSheet()

  expect(screen.getByRole('dialog', { name: 'Set your location' })).toBeInTheDocument()
  expect(screen.getByLabelText('Nearest town or city')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Use my location' })).toBeInTheDocument()
  expect(screen.queryByLabelText('Garden name')).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
})

test('saving a picked town sends its place and reports the save', async () => {
  const { user, onSaved, patched } = renderSheet()

  await user.type(screen.getByLabelText('Nearest town or city'), 'Demo')
  await user.click(await screen.findByRole('button', { name: 'Demo Springs' }))
  await user.click(screen.getByRole('button', { name: 'Save' }))

  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce())
  expect(patched).toHaveBeenCalledWith({
    latitude: 40.0,
    longitude: -100.0,
    timezone: 'America/Chicago',
    place_name: 'Demo Springs',
  })
})
