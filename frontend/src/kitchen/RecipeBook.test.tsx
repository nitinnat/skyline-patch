import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { demoLarder, server } from '../test/handlers'
import { RecipeBook } from './RecipeBook'

vi.mock('../components/sound', () => ({ play: vi.fn() }))

const lines = demoLarder.shelves.flatMap((shelf) => shelf.lines)

const book = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RecipeBook lines={lines} />
    </QueryClientProvider>,
  )

const card = async (name: string) => {
  const page = (await screen.findByText(name)).closest('li')
  if (!page) throw new Error(`No card for ${name}`)
  return within(page)
}

test('the book shows each method made or not yet, with its produce, amount and source', async () => {
  book()

  expect(await screen.findByRole('heading', { name: /^Recipe book\s*1 of 3 made$/ })).toBeInTheDocument()
  const herbs = await card('Dried herbs')
  expect(herbs.getByText('First made Jun 3, 2026, 2 batches in all')).toBeInTheDocument()
  expect(herbs.getByText('Rosemary, basil or mint, 1 to a bunch')).toBeInTheDocument()
  expect(herbs.getByRole('link', { name: 'Home preserving: Dried herbs' })).toHaveAttribute('href', 'https://example.org/dried-herbs')
  expect((await card('Frozen pesto')).getByText('Not made yet')).toBeInTheDocument()
})

test('a batch is offered only from produce the larder has enough of', async () => {
  book()

  expect((await card('Frozen pesto')).getByRole('button', { name: 'Make from Basil' })).toBeEnabled()
  const sauce = await card('Tomato sauce')
  expect(sauce.queryByRole('button')).not.toBeInTheDocument()
  expect(sauce.getByText('Not enough in the larder yet.')).toBeInTheDocument()
})

test('making a batch posts the method and produce, and a refusal is shown', async () => {
  const posted: unknown[] = []
  server.use(
    http.post('/api/kitchen/batches', async ({ request }) => {
      posted.push(await request.json())
      return HttpResponse.json({ detail: 'Frozen pesto takes 2 from the larder, and there is not enough yet.' }, { status: 409 })
    }),
  )
  book()

  await userEvent.click((await card('Frozen pesto')).getByRole('button', { name: 'Make from Basil' }))

  expect(await screen.findByText(/there is not enough yet/)).toBeInTheDocument()
  expect(posted).toEqual([{ method: 'pesto', plant_key: 'basil' }])
})

test('a page with a batch made for real has a gold edge, and its batches say which', async () => {
  book()

  const herbs = await screen.findByRole('listitem', { name: 'Dried herbs' })
  expect(herbs).toHaveClass('ring-coin')
  expect(within(herbs).getByText('Made for real')).toBeInTheDocument()
  await userEvent.click(within(herbs).getByText('Batches, 1 made for real'))
  expect(within(herbs).getByText('Made for real, logged Jun 4')).toBeInTheDocument()
  expect(within(herbs).getAllByRole('button', { name: 'I made this for real' })).toHaveLength(1)
  expect(await screen.findByRole('listitem', { name: 'Frozen pesto' })).not.toHaveClass('ring-coin')
})

test('a batch is logged as made for real with a photo, or with none', async () => {
  const posted: { id: string; file: FormDataEntryValue | null }[] = []
  server.use(
    http.post('/api/kitchen/batches/:id/real', async ({ params, request }) => {
      posted.push({ id: String(params.id), file: (await request.formData()).get('file') })
      return HttpResponse.json({ id: 6, produce: 'Basil', made_on: '2026-06-10', made_real_on: '2026-06-12', photo_url: null }, { status: 201 })
    }),
  )
  book()
  const herbs = within(await screen.findByRole('listitem', { name: 'Dried herbs' }))
  await userEvent.click(herbs.getByText('Batches, 1 made for real'))

  await userEvent.click(herbs.getByRole('button', { name: 'I made this for real' }))
  await userEvent.click(herbs.getByRole('button', { name: 'No photo' }))
  await vi.waitFor(() => expect(posted).toEqual([{ id: '6', file: null }]))

  const photo = new File(['jar'], 'jar.png', { type: 'image/png' })
  await userEvent.upload(herbs.getByLabelText('Photo of the Basil batch'), photo)
  await vi.waitFor(() => expect(posted).toHaveLength(2))
  expect(posted[1]).toEqual({ id: '6', file: expect.objectContaining({ type: 'image/png', size: 3 }) })
})
