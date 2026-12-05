import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import { demoGarden, server } from '../test/handlers'
import { GardenPage } from './GardenPage'

interface SceneProps {
  area: { width_ft: number; depth_ft: number }
  pots: { id: number; plants: { name: string }[] }[]
  editing?: boolean
  onPotTap: (potId: number) => void
  onSelectCells?: (rect: { x: number; y: number; w: number; h: number }) => void
  onPotMove?: (potId: number, cell: { x: number; y: number }) => void
}

const scene = vi.hoisted(() => ({ props: undefined as SceneProps | undefined }))

vi.mock('./AreaScene', () => ({
  AreaScene: (props: SceneProps) => {
    scene.props = props
    return (
      <div data-testid="scene" data-editing={String(Boolean(props.editing))}>
        {props.pots.map((pot) => (
          <button key={pot.id} type="button" onClick={() => props.onPotTap(pot.id)}>
            {pot.plants.map(({ name }) => name).join(', ') || 'Empty pot'}
          </button>
        ))}
      </div>
    )
  },
}))

afterEach(() => {
  scene.props = undefined
})

function renderGarden() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={['/']}>
        <GardenPage timezone={demoGarden.timezone} />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

test('Edit layout puts the same area into editing, and Done takes it back to the garden view', async () => {
  const user = renderGarden()

  expect(await screen.findByTestId('scene')).toHaveAttribute('data-editing', 'false')
  await user.click(screen.getByRole('button', { name: 'Edit layout' }))
  await waitFor(() => expect(screen.getByTestId('scene')).toHaveAttribute('data-editing', 'true'))
  expect(screen.getByRole('button', { name: 'Add several' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /^Water the Basil/ })).toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Tomato, Marigold' }))
  expect(screen.getByRole('dialog', { name: 'Tomato, Marigold' })).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await user.click(screen.getByRole('button', { name: 'Done' }))

  expect(screen.getByTestId('scene')).toHaveAttribute('data-editing', 'false')
  expect(screen.queryByRole('button', { name: 'Add several' })).not.toBeInTheDocument()
})

test('a plant can be added from the garden tab while editing the layout', async () => {
  const calls: unknown[] = []
  server.use(
    http.post('/api/areas/:id/pots', async ({ request, params }) => {
      calls.push(['pot', params.id, await request.json()])
      return HttpResponse.json({ ...demoGarden.areas[0].pots[0], id: 30, plants: [] }, { status: 201 })
    }),
    http.post('/api/pots/:id/plants', async ({ request, params }) => {
      calls.push(['plant', params.id, await request.json()])
      return HttpResponse.json(demoGarden.areas[0].pots[0].plants[0], { status: 201 })
    }),
  )
  const user = renderGarden()

  await user.click(await screen.findByRole('button', { name: 'Edit layout' }))
  await waitFor(() => expect(scene.props?.editing).toBe(true))
  await act(() => scene.props?.onSelectCells?.({ x: 4, y: 0, w: 2, h: 1 }))
  await user.click(screen.getByRole('button', { name: 'Add plant here' }))
  const picker = within(screen.getByRole('dialog', { name: 'Plant at column 5, row 1, 2 by 1 feet' }))
  await user.type(picker.getByLabelText('Search plants'), 'mint')
  await user.click(await picker.findByRole('button', { name: /^Mint/ }))
  await user.click(picker.getByRole('button', { name: 'Plant it' }))

  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(calls).toEqual([
    ['pot', '1', { x: 4, y: 0, w: 2, h: 1, size: 'M' }],
    ['plant', '30', { catalogue_key: 'mint', stage: 'growing' }],
  ])
})
