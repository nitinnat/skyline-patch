import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { demoGarden, server } from '../test/handlers'
import { PlantPicker } from './PlantPicker'

vi.mock('../components/plantThumbs', () => ({ plantThumb: () => null }))

const OKRA = { key: 'okra', name: 'Okra', model: null, form: 'upright_veg', look: null }

test('a plant chosen before the picker opens goes straight to planting it, and Back still offers the search', async () => {
  const sent: unknown[] = []
  server.use(http.post('/api/pots/:id/plants', async ({ request }) => (sent.push(await request.json()), HttpResponse.json(demoGarden.areas[0].pots[0].plants[0], { status: 201 }))))
  const onAdded = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlantPicker areaId={1} target={{ kind: 'pot', potId: 7 }} chosen={OKRA} onClose={vi.fn()} onAdded={onAdded} />
    </QueryClientProvider>,
  )
  const user = userEvent.setup()

  expect(screen.getByText('Okra')).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Plant it' }))
  await vi.waitFor(() => expect(onAdded).toHaveBeenCalled())
  expect(sent).toEqual([{ catalogue_key: 'okra', stage: 'growing' }])

  await user.click(screen.getByRole('button', { name: 'Back' }))
  expect(screen.getByRole('searchbox', { name: 'Search plants' })).toBeInTheDocument()
})
