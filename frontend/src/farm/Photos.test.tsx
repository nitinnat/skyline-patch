import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import { albumPhoto, demoPhotos, server } from '../test/handlers'
import { PhotosPage } from './Photos'

vi.mock('../components/plantThumbs', () => ({ plantThumb: async () => null }))

const page = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PhotosPage />
    </QueryClientProvider>,
  )

test('photos are kept by month, newest first, each with its plant and day', async () => {
  page()

  const june = within(await screen.findByRole('region', { name: 'June 2026' }))
  expect(screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)).toEqual(['June 2026', 'May 2026'])
  expect(june.getAllByRole('button').map((print) => print.getAttribute('aria-label'))).toEqual([
    'Tomato, Jun 12, 2026',
    'Photo, Jun 3, 2026',
  ])
  expect(june.getAllByRole('button')[0].querySelector('img')).toHaveAttribute('src', demoPhotos.photos[0].thumb_url)
  expect(within(screen.getByRole('region', { name: 'May 2026' })).getAllByRole('listitem').map((print) => print.textContent)).toEqual([
    'TomatoMay 30',
    'Sweet basilMay 2',
  ])
})

test('the filter narrows the photos to one plant', async () => {
  const asked: (string | null)[] = []
  server.use(
    http.get('/api/photos', ({ request }) => {
      const plant = new URL(request.url).searchParams.get('plant')
      asked.push(plant)
      const photos = demoPhotos.photos.filter((photo) => !plant || String(photo.plant?.id) === plant)
      return HttpResponse.json({ ...demoPhotos, photos })
    }),
  )
  page()

  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Show' }), 'Sweet basil')

  expect(await screen.findByRole('button', { name: 'Sweet basil, May 2, 2026' })).toBeInTheDocument()
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(asked).toEqual([null, '9'])
})

test('a photo of a pot that held two plants is filed and filtered under that pot', async () => {
  const shared = { id: 4, name: 'Tomato, Marigold' }
  const asked: (string | null)[] = []
  server.use(
    http.get('/api/photos', ({ request }) => {
      const pot = new URL(request.url).searchParams.get('pot')
      asked.push(pot)
      const photos = [...demoPhotos.photos, albumPhoto(13, '2026-06-08', null, shared)]
      return HttpResponse.json({ ...demoPhotos, photos: photos.filter((photo) => !pot || String(photo.pot?.id) === pot), pots: [shared] })
    }),
  )
  page()

  await userEvent.selectOptions(await screen.findByRole('combobox', { name: 'Show' }), 'Tomato, Marigold')

  expect(await screen.findByRole('button', { name: 'Tomato, Marigold, Jun 8, 2026' })).toHaveTextContent('Tomato, Marigold')
  expect(screen.getAllByRole('listitem')).toHaveLength(1)
  expect(asked).toEqual([null, '4'])
})

test('with no photos the page says how to add one', async () => {
  server.use(http.get('/api/photos', () => HttpResponse.json({ photos: [], next_offset: null, plants: [], pots: [], areas: [] })))
  page()

  expect(await screen.findByText('No photos yet')).toBeInTheDocument()
  expect(screen.getByText("Add one from any plant's sheet or when you look in on it.")).toBeInTheDocument()
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
})

test('a tapped photo opens the viewer on it, and a plant still growing leads on to its journal', async () => {
  page()

  await userEvent.click(await screen.findByRole('button', { name: 'Tomato, May 30, 2026' }))

  const viewer = within(await screen.findByRole('dialog', { name: 'Photos of the garden' }))
  expect(viewer.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 3 of 4')
  await userEvent.click(viewer.getByRole('button', { name: "Open the Tomato's journal" }))
  expect(await screen.findByRole('dialog', { name: "Tomato's journal" })).toBeInTheDocument()
})

test('a cleared plant keeps its photos but has no journal to open', async () => {
  page()

  await userEvent.click(await screen.findByRole('button', { name: 'Sweet basil, May 2, 2026' }))

  const viewer = within(await screen.findByRole('dialog', { name: 'Photos of the garden' }))
  expect(viewer.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 4 of 4')
  expect(viewer.queryByRole('button', { name: /journal/ })).not.toBeInTheDocument()
})

test('more photos load a page at a time', async () => {
  const [newest, ...rest] = demoPhotos.photos
  server.use(
    http.get('/api/photos', ({ request }) => {
      const offset = new URL(request.url).searchParams.get('offset')
      return HttpResponse.json(offset === '0' ? { ...demoPhotos, photos: [newest], next_offset: 1 } : { ...demoPhotos, photos: rest })
    }),
  )
  page()

  await userEvent.click(await screen.findByRole('button', { name: 'More photos' }))

  expect(await screen.findByRole('button', { name: 'Sweet basil, May 2, 2026' })).toBeInTheDocument()
  expect(screen.getAllByRole('listitem')).toHaveLength(4)
  expect(screen.queryByRole('button', { name: 'More photos' })).not.toBeInTheDocument()
})

test('a photo of a batch made for real is labelled as the batch', async () => {
  server.use(
    http.get('/api/photos', () =>
      HttpResponse.json({ ...demoPhotos, photos: [{ ...albumPhoto(21, '2026-06-20', null), area: null, batch: 'Dried herbs' }] }),
    ),
  )
  page()

  const june = within(await screen.findByRole('region', { name: 'June 2026' }))
  expect(june.getByRole('button', { name: 'Dried herbs, made for real, Jun 20, 2026' })).toHaveTextContent('Dried herbs, made for real')
})
