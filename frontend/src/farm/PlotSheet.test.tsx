import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { PlotFuture } from '../api/types'
import { demoLand, demoRestoration, server } from '../test/handlers'
import { opensIn, PlotSheet } from './PlotSheet'

const owned = { ...demoLand[0], owned: true, gap: null, stake: null }

function sheet(plot: PlotFuture, sowNow = true, onMow = () => {}) {
  server.use(http.get('/api/restoration', () => HttpResponse.json({ ...demoRestoration, sow_now: sowNow, plots: [plot] })))
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <PlotSheet land={owned} onMow={onMow} onClose={() => {}} />
    </QueryClientProvider>,
  )
}

test('a plot left as grass offers its futures and shows no mix', async () => {
  sheet({ plot_key: 'east_meadow', future: null, sown_on: null })

  expect(await screen.findByRole('radio', { name: /Open grass/ })).toHaveAttribute('aria-checked', 'true')
  expect(screen.getByRole('radio', { name: /Native meadow/ })).toHaveAttribute('aria-checked', 'false')
  expect(screen.queryByRole('region', { name: 'The mix' })).not.toBeInTheDocument()
})

test('choosing a meadow sends it and shows the region mix, each flower sourced with its bloom months', async () => {
  let sent: unknown
  server.use(
    http.put('/api/restoration/east_meadow', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ plot_key: 'east_meadow', future: 'meadow', sown_on: null })
    }),
  )
  sheet({ plot_key: 'east_meadow', future: null, sown_on: null })

  await userEvent.click(await screen.findByRole('radio', { name: /Native meadow/ }))

  expect(sent).toEqual({ future: 'meadow' })
  const mix = await screen.findByRole('region', { name: 'The mix' })
  const [first] = demoRestoration.natives
  expect(within(mix).getByText(first.name)).toBeInTheDocument()
  expect(within(mix).getAllByRole('link', { name: 'Source' })[0]).toHaveAttribute('href', first.source)
  expect(within(mix).getAllByRole('img', { name: /^Blooms / })).toHaveLength(demoRestoration.natives.length)
})

test('in the sowing window he can sow it, and then it says when it was sown', async () => {
  server.use(
    http.post('/api/restoration/east_meadow/sow', () =>
      HttpResponse.json({ plot_key: 'east_meadow', future: 'meadow', sown_on: '2026-11-02' }),
    ),
  )
  sheet({ plot_key: 'east_meadow', future: 'meadow', sown_on: null })

  await userEvent.click(await screen.findByRole('button', { name: 'Sow the meadow' }))

  expect(await screen.findByText('Sown November 2, 2026')).toBeInTheDocument()
})

test('a sown meadow offers to mow a trail through it', async () => {
  const onMow = vi.fn()
  sheet({ plot_key: 'east_meadow', future: 'meadow', sown_on: '2026-04-20' }, true, onMow)

  await userEvent.click(await screen.findByRole('button', { name: 'Mow a trail to a lookout bench' }))
  expect(onMow).toHaveBeenCalledOnce()
})

test('an unsown meadow has no trail to mow yet', async () => {
  sheet({ plot_key: 'east_meadow', future: 'meadow', sown_on: null })

  expect(await screen.findByRole('button', { name: 'Sow the meadow' })).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /Mow a/ })).not.toBeInTheDocument()
})

test('outside the window the sowing button waits, saying when it opens', async () => {
  sheet({ plot_key: 'east_meadow', future: 'meadow', sown_on: null }, false)

  expect(await screen.findByRole('button', { name: /^Sowing opens in / })).toBeDisabled()
})

test('the window opens at the next sowing month round the year', () => {
  expect(opensIn([10, 11, 3], 5)).toBe(10)
  expect(opensIn([10, 11, 3], 12)).toBe(3)
  expect(opensIn([4], 4)).toBe(4)
})

const brook = { ...demoLand[2], owned: true, gap: null, stake: null }

test('only Brook Clearing offers a dug pond', async () => {
  sheet({ plot_key: 'east_meadow', future: null, sown_on: null })
  expect(await screen.findByRole('radio', { name: /Open grass/ })).toBeInTheDocument()
  expect(screen.queryByRole('radio', { name: /Dug pond/ })).not.toBeInTheDocument()
})

test('digging a pond on Brook Clearing sends it and shows its sourced pond-edge natives', async () => {
  let sent: unknown
  server.use(
    http.get('/api/restoration', () =>
      HttpResponse.json({ ...demoRestoration, plots: [{ plot_key: 'brook_clearing', future: null, sown_on: null }] }),
    ),
    http.put('/api/restoration/brook_clearing', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ plot_key: 'brook_clearing', future: 'pond', sown_on: null })
    }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PlotSheet land={brook} onMow={() => {}} onClose={() => {}} />
    </QueryClientProvider>,
  )

  await userEvent.click(await screen.findByRole('radio', { name: /Dug pond/ }))

  expect(sent).toEqual({ future: 'pond' })
  const edge = await screen.findByRole('region', { name: 'The pond edge' })
  for (const native of demoRestoration.pond_edge) {
    expect(within(edge).getByText(native.name)).toBeInTheDocument()
  }
  expect(within(edge).getAllByRole('link', { name: 'Source' }).map((link) => link.getAttribute('href'))).toEqual(
    demoRestoration.pond_edge.map(({ source }) => source),
  )
  expect(screen.queryByRole('region', { name: 'The mix' })).not.toBeInTheDocument()
})

test('every plot offers a woodland edge, which lists the region natives with their flowering and fruiting months and sources', async () => {
  let sent: unknown
  server.use(
    http.put('/api/restoration/east_meadow', async ({ request }) => {
      sent = await request.json()
      return HttpResponse.json({ plot_key: 'east_meadow', future: 'woodland', sown_on: null })
    }),
  )
  sheet({ plot_key: 'east_meadow', future: null, sown_on: null })

  await userEvent.click(await screen.findByRole('radio', { name: /Woodland edge/ }))

  expect(sent).toEqual({ future: 'woodland' })
  const edge = await screen.findByRole('region', { name: 'The woodland edge' })
  const [dogwood, elder] = demoRestoration.shrubs
  expect(within(edge).getByText(dogwood.name)).toBeInTheDocument()
  expect(within(edge).getByRole('img', { name: 'Flowers February, March, April, May, June; fruit August, September, October' })).toBeInTheDocument()
  expect(within(edge).getByText('Turns yellow in autumn')).toBeInTheDocument()
  expect(within(edge).getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([...dogwood.sources, ...elder.sources])
  expect(within(edge).getAllByRole('link', { name: 'wildflower.org' })).toHaveLength(2)
})
