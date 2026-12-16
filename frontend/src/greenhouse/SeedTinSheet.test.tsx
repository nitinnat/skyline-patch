import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import type { SeedPacket } from '../api/types'
import { demoToday, server } from '../test/handlers'
import { SeedTinSheet } from './SeedTinSheet'

const [basil] = demoToday.areas[0].pots[0].plants
const packet: SeedPacket = {
  log_id: 12,
  saved_on: '2025-09-20',
  parent: { ...basil, name: 'Basil', variety: 'Genovese', growing: true },
  viability: { low: 3, high: 5, sources: ['https://my.ucanr.edu/sites/ucmgnevada/files/403269.pdf'] },
  sown: 0,
}

const sheet = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SeedTinSheet onClose={() => {}} />
    </QueryClientProvider>,
  )

test('the tin opened on the bookshelf lists every saved packet with how long such seed keeps', async () => {
  server.use(http.get('/api/seed-tin', () => HttpResponse.json([packet, { ...packet, log_id: 13, saved_on: '2026-08-02' }])))
  sheet()

  const [first, second] = await screen.findAllByRole('listitem')
  expect(within(first).getByText('Basil Genovese')).toBeInTheDocument()
  expect(within(first).getByText(/Typically keeps 3 to 5 years/)).toBeInTheDocument()
  expect(within(second).getByText('Saved 2026')).toBeInTheDocument()
  expect(screen.getByText(/Sow from the tin at the greenhouse/)).toBeInTheDocument()
})

test('an empty tin says how saved seed gets into it', async () => {
  sheet()

  expect(await screen.findByText('Saved seed is kept here')).toBeInTheDocument()
  expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
})
