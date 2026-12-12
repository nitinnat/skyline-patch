import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { Postcard } from '../api/types'
import App from '../App'
import { keyBindings } from '../controls'
import { DEFAULT_BINDINGS } from '../controls/bindings'
import { demoGarden, demoPostcards, demoWrapUp, server } from '../test/handlers'
import { gardenDay, seasonNow } from '../world/season'
import { bridge } from './bridge'
import { startFarm } from './FarmScene3D'
import { seasonName } from './postcard'
import { useSavePostcard } from './Postcards'
import { seasonKey } from './seasonChange'

vi.mock('./FarmScene3D', () => ({ startFarm: vi.fn(() => () => {}) }))
vi.mock('../world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))
vi.mock('./postcard', async (original) => ({
  ...(await original<typeof import('./postcard')>()),
  composePostcard: vi.fn(async () => new Blob(['postcard'], { type: 'image/webp' })),
}))

const SEASON = seasonNow(demoGarden.latitude, demoGarden.timezone).season
const KEY = seasonKey(gardenDay(demoGarden.timezone, new Date()), SEASON)
const TITLE = `${seasonName(SEASON)} has come to Demo garden`
const SETTLED = { timeout: 5000 }
const SLOW = 15_000

const offs: (() => void)[] = []
afterEach(() => {
  offs.splice(0).forEach((off) => off())
  keyBindings.reset()
  vi.clearAllMocks()
})

function heard(event: 'season-tour' | 'skip-tour') {
  const listener = vi.fn()
  offs.push(bridge.on(event, listener))
  return listener
}

function serve(seen: string | null) {
  const marked = vi.fn()
  const posted = vi.fn()
  const cards: Postcard[] = [...demoPostcards]
  server.use(
    http.get('/api/garden', () => HttpResponse.json({ ...demoGarden, season_seen: seen })),
    http.post('/api/season/seen', async ({ request }) => {
      marked(await request.json())
      return new HttpResponse(null, { status: 204 })
    }),
    http.get('/api/postcards', () => HttpResponse.json(cards)),
    http.post('/api/postcards', async ({ request }) => {
      const form = await request.formData()
      const card: Postcard = {
        id: cards.length + 1,
        season: SEASON,
        year: Number(form.get('year')),
        kind: form.get('kind') === 'season' ? 'season' : 'manual',
        caption: null,
        created_at: new Date().toISOString(),
        photo_url: `/media/${cards.length + 1}.webp`,
      }
      posted(Object.fromEntries([...form].map(([field, value]) => [field, typeof value === 'string' ? value : value.type])))
      cards.push(card)
      return HttpResponse.json(card, { status: 201 })
    }),
  )
  return { marked, posted }
}

async function renderFarm() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await waitFor(() => expect(startFarm).toHaveBeenCalled())
  await screen.findByRole('navigation', { name: 'Game' })
  return userEvent.setup()
}

function held() {
  let release = () => {}
  const gate = new Promise<void>((resolve) => (release = resolve))
  offs.push(release)
  return { gate, release }
}

function slowAnswer() {
  const answer = held()
  server.use(
    http.post('/api/season/seen', async () => {
      await answer.gate
      return new HttpResponse(null, { status: 204 })
    }),
  )
  return answer.release
}

const moment = () => screen.queryByRole('dialog', { name: `${seasonName(SEASON)} has come` })
const playing = () => waitFor(() => expect(moment()).toHaveFocus())
const reveal = () => within(screen.getByRole('dialog', { name: `${seasonName(SEASON)} has come` }))

test('a new season plays its moment once, then reveals the postcard of the closing view and keeps it', async () => {
  const { marked, posted } = serve('2001-spring')
  const tour = heard('season-tour')
  await renderFarm()

  await playing()
  expect(tour).toHaveBeenCalledOnce()
  await waitFor(() => expect(marked).toHaveBeenCalledExactlyOnceWith({ season: KEY }))
  expect(await screen.findByRole('heading', { name: TITLE }, SETTLED)).toBeInTheDocument()
  expect(screen.getByRole('navigation', { name: 'Game' }).closest('.opacity-0')).not.toBeNull()
  expect(document.querySelector('header')).toHaveClass('opacity-0')

  act(() => bridge.emit('tour-ended', document.createElement('canvas')))

  await waitFor(() =>
    expect(posted).toHaveBeenCalledExactlyOnceWith({
      file: 'image/webp',
      season: SEASON,
      year: gardenDay(demoGarden.timezone, new Date()).slice(0, 4),
      kind: 'season',
    }),
  )
  const year = gardenDay(demoGarden.timezone, new Date()).slice(0, 4)
  expect(reveal().getByRole('img', { name: `The farm, ${seasonName(SEASON)} ${year}` }).querySelector('canvas')).not.toBeNull()
  await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
  expect(moment()).toBeInTheDocument()

  fireEvent.pointerDown(document.body)
  await waitFor(() => expect(moment()).not.toBeInTheDocument(), SETTLED)
  expect(screen.queryByRole('dialog', { name: 'Album' })).not.toBeInTheDocument()
  expect(tour).toHaveBeenCalledOnce()
}, SLOW)

test('the postcard reveal leads to the album', async () => {
  serve('2001-spring')
  const user = await renderFarm()
  await playing()
  act(() => bridge.emit('tour-ended', document.createElement('canvas')))

  await user.click(reveal().getByRole('button', { name: 'See the album' }))

  await waitFor(() => expect(moment()).not.toBeInTheDocument(), SETTLED)
  const album = await screen.findByRole('dialog', { name: 'Album' })
  expect(within(album).getByRole('tab', { name: 'Postcards' })).toHaveAttribute('aria-selected', 'true')
  await act(() => new Promise((resolve) => setTimeout(resolve, 300)))
  expect(screen.getByRole('dialog', { name: 'Album' })).toBeInTheDocument()
}, SLOW)

test('the album button takes focus on the postcard, Tab stays on it and Enter opens the album', async () => {
  serve('2001-spring')
  const user = await renderFarm()
  await playing()
  act(() => bridge.emit('tour-ended', document.createElement('canvas')))

  const album = reveal().getByRole('button', { name: 'See the album' })
  expect(album).toHaveFocus()
  await user.tab()
  await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
  expect(moment()).toBeInTheDocument()
  expect(album).toHaveFocus()

  await user.keyboard('{Enter}')
  expect(await screen.findByRole('dialog', { name: 'Album' })).toBeInTheDocument()
}, SLOW)

test('only Escape, Enter, Space and the Close key skip the pan, and no browser shortcut is taken', async () => {
  serve('2001-spring')
  const skip = heard('skip-tour')
  await renderFarm()
  await playing()
  const card = screen.getByRole('dialog', { name: `${seasonName(SEASON)} has come` })
  expect(card).toHaveFocus()

  expect(fireEvent.keyDown(card, { key: 'r', metaKey: true })).toBe(true)
  expect(fireEvent.keyDown(card, { key: 'Enter', ctrlKey: true })).toBe(true)
  expect(fireEvent.keyDown(card, { key: 'F5' })).toBe(true)
  expect(fireEvent.keyDown(card, { key: 'x' })).toBe(true)
  expect(skip).not.toHaveBeenCalled()

  expect(fireEvent.keyDown(card, { key: ' ' })).toBe(false)
  expect(skip).toHaveBeenCalledOnce()
}, SLOW)

test('a key bound to Close carries on from the postcard, and other keys leave it up', async () => {
  serve('2001-spring')
  act(() => keyBindings.set({ ...DEFAULT_BINDINGS, back: ['q'] }))
  await renderFarm()
  await playing()
  act(() => bridge.emit('tour-ended', document.createElement('canvas')))
  const album = reveal().getByRole('button', { name: 'See the album' })

  fireEvent.keyDown(album, { key: 'x' })
  fireEvent.keyDown(album, { key: 'ArrowDown' })
  await act(() => new Promise((resolve) => setTimeout(resolve, 600)))
  expect(moment()).toBeInTheDocument()

  fireEvent.keyDown(album, { key: 'q' })
  await waitFor(() => expect(moment()).not.toBeInTheDocument(), SETTLED)
  expect(screen.queryByRole('dialog', { name: 'Album' })).not.toBeInTheDocument()
}, SLOW)

test('a tap or Escape skips the pan, and the postcard still comes from the closing view', async () => {
  const { posted } = serve('2001-spring')
  const skip = heard('skip-tour')
  await renderFarm()
  await playing()

  fireEvent.pointerDown(document.body)
  fireEvent.keyDown(window, { key: 'Escape' })

  expect(skip).toHaveBeenCalledOnce()
  act(() => bridge.emit('tour-ended', document.createElement('canvas')))
  await waitFor(() => expect(posted).toHaveBeenCalledOnce())
  expect(reveal().getByRole('button', { name: 'See the album' })).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'Escape' })
  await waitFor(() => expect(moment()).not.toBeInTheDocument(), { timeout: 1000 })
}, SLOW)

test('on a slow link the season turns on its one answer, before the day’s wrap-up', async () => {
  serve('2001-spring')
  const answer = slowAnswer()
  const refetch = held()
  let looks = 0
  server.use(
    http.get('/api/garden', async () => {
      if (looks++) await refetch.gate
      return HttpResponse.json({ ...demoGarden, season_seen: '2001-spring' })
    }),
    http.get('/api/wrap-up', () => HttpResponse.json({ ...demoWrapUp, show: true })),
  )
  await renderFarm()
  await act(() => new Promise((resolve) => setTimeout(resolve, 1500)))

  expect(screen.queryByRole('dialog', { name: /day in the garden/ })).not.toBeInTheDocument()
  answer()
  await playing()
  expect(screen.queryByRole('dialog', { name: /day in the garden/ })).not.toBeInTheDocument()

  act(() => bridge.emit('tour-ended', null))
  expect(await screen.findByRole('dialog', { name: 'A good day in the garden' }, SETTLED)).toBeInTheDocument()
}, SLOW)

test('a season answered while a sheet is open waits for the sheet to close', async () => {
  serve('2001-spring')
  const answer = slowAnswer()
  const tour = heard('season-tour')
  const user = await renderFarm()
  await user.click(screen.getByRole('button', { name: /^Album/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Album' })

  answer()
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  expect(moment()).not.toBeInTheDocument()
  expect(tour).not.toHaveBeenCalled()

  await user.click(within(sheet).getByRole('button', { name: 'Close' }))
  await waitFor(() => expect(moment()).toBeInTheDocument(), SETTLED)
  expect(tour).toHaveBeenCalledOnce()
}, SLOW)

test('a season answered during the morning round waits for the round to end', async () => {
  serve('2001-spring')
  const answer = slowAnswer()
  const tour = heard('season-tour')
  const user = await renderFarm()
  await user.click(await screen.findByRole('button', { name: /^Today/ }))
  await user.click(await screen.findByRole('button', { name: /Start my round/ }))
  expect(await screen.findByRole('region', { name: 'Morning round' })).toBeInTheDocument()

  answer()
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  expect(moment()).not.toBeInTheDocument()
  expect(tour).not.toHaveBeenCalled()

  await user.click(screen.getByRole('button', { name: 'End round' }))
  await waitFor(() => expect(moment()).toBeInTheDocument(), SETTLED)
  expect(tour).toHaveBeenCalledOnce()
}, SLOW)

test('the first visit ever only records the season', async () => {
  const { marked } = serve(null)
  const tour = heard('season-tour')
  await renderFarm()

  await waitFor(() => expect(marked).toHaveBeenCalledExactlyOnceWith({ season: KEY }))
  expect(moment()).not.toBeInTheDocument()
  expect(tour).not.toHaveBeenCalled()
})

test('a season already seen plays nothing and sends nothing', async () => {
  const { marked } = serve(KEY)
  const tour = heard('season-tour')
  await renderFarm()
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))

  expect(marked).not.toHaveBeenCalled()
  expect(moment()).not.toBeInTheDocument()
  expect(tour).not.toHaveBeenCalled()
})

test.each([
  ['refuses the mark', () => HttpResponse.json({ detail: 'Not that season' }, { status: 409 })],
  ['cannot be reached', () => HttpResponse.error()],
])('when the server %s, nothing plays, the log says why and the day’s wrap-up still shows', async (_, answer) => {
  serve('2001-spring')
  server.use(
    http.post('/api/season/seen', answer),
    http.get('/api/wrap-up', () => HttpResponse.json({ ...demoWrapUp, show: true })),
  )
  const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
  const tour = heard('season-tour')
  await renderFarm()

  await waitFor(() => expect(logged).toHaveBeenCalledWith(`[season] ${KEY} was not marked seen`, expect.anything()))
  expect(await screen.findByRole('dialog', { name: 'A good day in the garden' }, SETTLED)).toBeInTheDocument()
  expect(moment()).not.toBeInTheDocument()
  expect(tour).not.toHaveBeenCalled()
  logged.mockRestore()
}, SLOW)

test('the album’s Postcards tab shows every postcard by year, takes one by hand and confirms a save', async () => {
  const { posted } = serve(KEY)
  server.use(http.get('/media/b.webp', () => new HttpResponse(new Blob(['b'], { type: 'image/webp' }))))
  URL.createObjectURL = vi.fn(() => 'blob:postcard')
  URL.revokeObjectURL = vi.fn()
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  offs.push(bridge.on('snap-postcard', (take) => take(document.createElement('canvas'))))
  const user = await renderFarm()

  await user.click(screen.getByRole('button', { name: /^Album/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Album' })
  await user.click(within(sheet).getByRole('tab', { name: 'Postcards' }))

  const wall = within(within(sheet).getByRole('region', { name: '2026' })).getAllByRole('button')
  expect(wall.map((card) => card.getAttribute('aria-label'))).toEqual(['Summer 2026, July 4', 'Autumn 2026, September 1'])
  expect(sheet).not.toHaveTextContent(/Nebraska|Demo Town|40\.0|-100/)

  await user.click(within(sheet).getByRole('button', { name: 'Take a postcard' }))

  await waitFor(() => expect(posted).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ kind: 'manual' })))
  await waitFor(() => expect(within(sheet).getByText('3 pictures of your farm')).toBeInTheDocument())

  await user.click(wall[1])
  const large = await screen.findByRole('dialog', { name: 'Autumn 2026' })
  expect(within(large).getByRole('img')).toHaveAttribute('src', '/media/b.webp')
  await user.click(within(large).getByRole('button', { name: 'Save to device' }))
  expect(await within(large).findByRole('status')).toHaveTextContent('Saved')
  expect(URL.createObjectURL).toHaveBeenCalledOnce()
  await waitFor(() => expect(within(large).getByRole('status')).toBeEmptyDOMElement(), SETTLED)
}, SLOW)

test('a pan that ends with no picture, its context lost, closes the moment and keeps no postcard', async () => {
  const { posted } = serve('2001-spring')
  await renderFarm()
  await playing()

  act(() => bridge.emit('tour-ended', null))

  await waitFor(() => expect(moment()).not.toBeInTheDocument(), SETTLED)
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  expect(posted).not.toHaveBeenCalled()
}, SLOW)

test('a postcard taken by hand with no picture to take says so gently and keeps nothing', async () => {
  const { posted } = serve(KEY)
  offs.push(bridge.on('snap-postcard', (take) => take(null)))
  const user = await renderFarm()

  await user.click(screen.getByRole('button', { name: /^Album/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Album' })
  await user.click(within(sheet).getByRole('tab', { name: 'Postcards' }))
  await user.click(within(sheet).getByRole('button', { name: 'Take a postcard' }))

  expect(await screen.findByText("Couldn't take the picture, try again in a moment.")).toBeInTheDocument()
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  expect(posted).not.toHaveBeenCalled()
  expect(within(sheet).getByText('2 pictures of your farm')).toBeInTheDocument()
}, SLOW)

function preview(season: string) {
  window.history.replaceState(null, '', `/?season=${season}`)
  offs.push(() => window.history.replaceState(null, '', '/'))
}

test.each([null, '2001-spring'])('a previewed season plays nothing and records nothing (season seen %s)', async (seen) => {
  preview(SEASON === 'autumn' ? 'spring' : 'autumn')
  const { marked } = serve(seen)
  const tour = heard('season-tour')
  await renderFarm()
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))

  expect(marked).not.toHaveBeenCalled()
  expect(moment()).not.toBeInTheDocument()
  expect(tour).not.toHaveBeenCalled()
})

test('a previewed season keeps no postcard, and the album cannot take one', async () => {
  preview('summer')
  const { posted } = serve(KEY)
  const user = await renderFarm()
  const { result, rerender } = renderHook(() => useSavePostcard(), {
    wrapper: ({ children }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>,
  })

  const first = result.current.mutate
  act(() => result.current.mutate({ shot: document.createElement('canvas'), season: 'summer', year: 2026, kind: 'moment' }))
  rerender()
  expect(result.current.mutate).toBe(first)
  expect(result.current).not.toHaveProperty('mutateAsync')
  await user.click(screen.getByRole('button', { name: /^Album/ }))
  const sheet = await screen.findByRole('dialog', { name: 'Album' })
  await user.click(within(sheet).getByRole('tab', { name: 'Postcards' }))
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))

  expect(within(sheet).getByRole('button', { name: 'Take a postcard' })).toBeDisabled()
  expect(posted).not.toHaveBeenCalled()
}, SLOW)

test('a skip the scene never answers still closes the moment, without a postcard, and gives focus back', async () => {
  const { posted } = serve('2001-spring')
  const skip = heard('skip-tour')
  const user = await renderFarm()
  await playing()

  fireEvent.keyDown(window, { key: 'Escape' })
  expect(skip).toHaveBeenCalledOnce()

  await waitFor(() => expect(moment()).not.toBeInTheDocument(), { timeout: 3000 })
  expect(document.activeElement).toBe(document.body)
  act(() => bridge.emit('tour-ended', document.createElement('canvas')))
  await act(() => new Promise((resolve) => setTimeout(resolve, 200)))
  expect(posted).not.toHaveBeenCalled()
  await user.click(screen.getByRole('button', { name: /^Album/ }))
  expect(await screen.findByRole('dialog', { name: 'Album' })).toBeInTheDocument()
}, SLOW)

test('a pan the scene never ends counts as skipped once it has run well past its length', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  offs.push(() => vi.useRealTimers())
  const { posted } = serve('2001-spring')
  const skip = heard('skip-tour')
  await renderFarm()
  await playing()

  act(() => vi.advanceTimersByTime(9000))
  expect(skip).not.toHaveBeenCalled()
  expect(moment()).toBeInTheDocument()

  act(() => vi.advanceTimersByTime(3000))
  expect(skip).toHaveBeenCalledOnce()
  act(() => bridge.emit('tour-ended', document.createElement('canvas')))
  expect(reveal().getByRole('button', { name: 'See the album' })).toHaveFocus()
  await waitFor(() => expect(posted).toHaveBeenCalledOnce())
}, SLOW)
