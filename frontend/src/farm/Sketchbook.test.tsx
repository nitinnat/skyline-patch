import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { Sketch } from '../api/types'
import { server } from '../test/handlers'
import { bookOf, Sketchbook } from './Sketchbook'

vi.mock('../world/portraits', () => ({
  portraits: async () => new Map([['northern_cardinal', 'data:image/png;base64,AA']]),
  sketchPlate: async () => 'data:image/png;base64,BB',
}))

const cardinal: Sketch = { visitor_key: 'northern_cardinal', act: 'perched', seen_at: '2026-06-03T12:12:00Z', temp_f: 61.4, precip_in: 0.2 }
const robin: Sketch = { visitor_key: 'american_robin', act: 'ground', seen_at: '2026-05-20T13:00:00Z', temp_f: null, precip_in: 0 }
const preening: Sketch = { ...cardinal, act: 'preen', seen_at: '2026-07-01T23:40:00Z' }

const open = (sketches: Sketch[]) => {
  server.use(http.get('/api/farm/sketches', () => HttpResponse.json(sketches)))
  const onClose = vi.fn()
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Sketchbook timezone="America/Chicago" onClose={onClose} />
    </QueryClientProvider>,
  )
  return onClose
}

test('the book keeps a spread for each visitor, in the order he first sketched them', () => {
  const book = bookOf([preening, cardinal, robin])

  expect(book.map(({ key }) => key)).toEqual(['american_robin', 'northern_cardinal'])
  expect(book[1].sketches).toEqual([cardinal, preening])
})

test('a spread draws each act on the left and notes its source, day, hour and weather on the right', async () => {
  open([cardinal, preening])

  const spread = await screen.findByRole('group', { name: 'Northern cardinal' })
  expect(spread).toHaveTextContent('2 of 5 sketched, first on Jun 3')
  expect(within(within(spread).getByRole('list', { name: 'Drawings' })).getAllByRole('listitem')).toHaveLength(5)
  const notes = within(within(spread).getByRole('list', { name: 'Field notes' })).getAllByRole('listitem')
  expect(notes[0]).toHaveTextContent('Perched')
  expect(notes[0]).toHaveTextContent('Jun 3, 7:12 AM, 61 °F, a rainy day')
  expect(within(notes[0]).getByRole('link', { name: 'Source' })).toHaveAttribute('href', 'https://www.allaboutbirds.org/guide/Northern_Cardinal/lifehistory')
  expect(notes.find((note) => note.textContent?.startsWith('Feeding on the ground'))).toHaveTextContent('Not yet seen')
  expect(screen.queryByRole('navigation', { name: 'Pages' })).not.toBeInTheDocument()
})

test('the pages turn from one visitor to the next and back', async () => {
  open([cardinal, robin])
  const user = userEvent.setup()

  await screen.findByRole('group', { name: 'American robin' })
  expect(within(screen.getByRole('navigation', { name: 'Pages' })).getByText('1 of 2')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Turn back' })).toBeDisabled()
  await user.click(screen.getByRole('button', { name: 'Turn the page' }))
  expect(screen.getByRole('group', { name: 'Northern cardinal' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Turn the page' })).toBeDisabled()
  await user.keyboard('{ArrowLeft}')
  expect(screen.getByRole('group', { name: 'American robin' })).toBeInTheDocument()
})

test('an empty book says how a sketch gets into it, and closes back to the room', async () => {
  const onClose = open([])
  const user = userEvent.setup()

  expect(await screen.findByText('Nothing drawn yet')).toBeInTheDocument()
  expect(screen.getByText(/choose Watch/)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Close' }))
  await vi.waitFor(() => expect(onClose).toHaveBeenCalled())
})
