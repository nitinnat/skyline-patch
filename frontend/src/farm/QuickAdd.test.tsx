import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { demoGarden, server } from '../test/handlers'
import { anchorAt, QuickAdd } from './QuickAdd'

vi.mock('../components/plantThumbs', () => ({ plantThumb: vi.fn(() => null) }))

const [demoPot] = demoGarden.areas[0].pots
const SPOT = { tile: { x: 12, y: 20 }, x: 300, y: 200 }

function renderQuickAdd() {
  const props = { onClose: vi.fn(), onPlanted: vi.fn(), onFail: vi.fn() }
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <QuickAdd at={SPOT} {...props} />
    </QueryClientProvider>,
  )
  return { ...props, user: userEvent.setup() }
}

test('one pick plants a recent plant on the spot at the stage and size set inline, and Undo takes the pot out', async () => {
  const planted = vi.fn()
  const removed = vi.fn()
  server.use(
    http.post('/api/farm/plant', async ({ request }) => {
      planted(await request.json())
      return HttpResponse.json({ ...demoPot, id: 41 }, { status: 201 })
    }),
    http.delete('/api/pots/:id', ({ params }) => {
      removed(params.id)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const { user, onPlanted, onClose } = renderQuickAdd()

  await user.selectOptions(screen.getByRole('combobox', { name: 'Stage' }), 'Seedling')
  await user.selectOptions(screen.getByRole('combobox', { name: 'Pot size' }), 'Large pot')
  await user.click(await screen.findByRole('button', { name: 'Basil' }))

  await waitFor(() => expect(onPlanted).toHaveBeenCalledOnce())
  expect(planted).toHaveBeenCalledExactlyOnceWith({
    x: 12,
    y: 20,
    size: 'L',
    plant: { catalogue_key: 'basil', stage: 'seedling' },
  })
  expect(onPlanted.mock.calls[0][0]).toBe('Basil planted.')
  expect(onClose).toHaveBeenCalled()
  await onPlanted.mock.calls[0][1]()
  expect(removed).toHaveBeenCalledExactlyOnceWith('41')
})

test('a search plants its first match on Enter', async () => {
  const planted = vi.fn()
  server.use(
    http.post('/api/farm/plant', async ({ request }) => {
      planted(await request.json())
      return HttpResponse.json(demoPot, { status: 201 })
    }),
  )
  const { user, onPlanted } = renderQuickAdd()

  await user.type(screen.getByRole('searchbox', { name: 'Search plants' }), 'tulsi')
  await screen.findByRole('button', { name: 'Tulsi' })
  await user.keyboard('{Enter}')

  await waitFor(() => expect(onPlanted).toHaveBeenCalledWith('Tulsi planted.', expect.any(Function)))
  expect(planted.mock.calls[0][0]).toMatchObject({ plant: { catalogue_key: 'tulsi', stage: 'growing' }, size: 'M' })
})

test('a spot taken meanwhile says so and keeps the picker open', async () => {
  server.use(http.post('/api/farm/plant', () => HttpResponse.json({ detail: 'Nothing can be planted there.' }, { status: 409 })))
  const { user, onPlanted, onClose } = renderQuickAdd()

  await user.click(await screen.findByRole('button', { name: 'Basil' }))

  expect(await screen.findByText('That spot was just taken. Pick another.')).toBeInTheDocument()
  expect(onPlanted).not.toHaveBeenCalled()
  expect(onClose).not.toHaveBeenCalled()
})

test('Escape or a press outside closes it, a press inside does not', async () => {
  const { onClose } = renderQuickAdd()

  fireEvent.pointerDown(screen.getByRole('combobox', { name: 'Stage' }))
  expect(onClose).not.toHaveBeenCalled()
  fireEvent.keyDown(document, { key: 'Escape' })
  fireEvent.pointerDown(document.body)
  expect(onClose).toHaveBeenCalledTimes(2)
})

test('the card stands beside the pointer, below it high on the screen and above it low, inside the screen', () => {
  const laptop = { width: 1280, height: 800 }
  expect(anchorAt({ x: 300, y: 200 }, laptop)).toEqual({
    width: 288,
    left: 276,
    maxHeight: 480,
    top: 210,
    transformOrigin: '24px top',
  })
  expect(anchorAt({ x: 1270, y: 700 }, laptop)).toEqual({
    width: 288,
    left: 984,
    maxHeight: 480,
    bottom: 110,
    transformOrigin: '286px bottom',
  })
  expect(anchorAt({ x: 4, y: 100 }, { width: 300, height: 844 })).toMatchObject({ width: 284, left: 8 })
})

test('just below the middle of a laptop window the card opens above, its top kept on screen', () => {
  expect(anchorAt({ x: 640, y: 420 }, { width: 1280, height: 800 })).toMatchObject({ bottom: 390, maxHeight: 402 })
})

test.each([
  ['laptop', { width: 1280, height: 800 }],
  ['phone', { width: 390, height: 844 }],
  ['short phone', { width: 375, height: 560 }],
])('on a %s the whole card fits inside the screen wherever he presses', (_, view) => {
  for (const x of [0, 1, view.width / 2, view.width - 1, view.width])
    for (const y of [0, 1, 200, view.height / 2 - 20, view.height / 2 + 20, view.height - 200, view.height - 1, view.height]) {
      const card = anchorAt({ x, y }, view)
      const top = 'top' in card ? card.top : view.height - card.bottom - card.maxHeight
      expect(top).toBeGreaterThanOrEqual(8)
      expect(top + card.maxHeight).toBeLessThanOrEqual(view.height - 8)
      expect(card.left).toBeGreaterThanOrEqual(8)
      expect(card.left + card.width).toBeLessThanOrEqual(view.width - 8)
    }
})
