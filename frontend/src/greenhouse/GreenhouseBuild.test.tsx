import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { ShopPanel } from '../farm/ShopPanel'
import { demoFarm, demoGreenhouseFarm, server } from '../test/handlers'

vi.mock('../interior/pieceThumbs', () => ({ thumbOf: (kind: string, item: string) => `${kind}-${item}.png` }))

function homeTab(farm: FarmOut) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ShopPanel
        farm={farm}
        season="spring"
        tab="home"
        dismissed={false}
        onBought={() => {}}
        onBuilt={() => {}}
        onShed={() => {}}
        onToday={() => {}}
        onClose={() => {}}
        openQuests={0}
      />
    </QueryClientProvider>,
  )
  return within(screen.getByRole('region', { name: 'Greenhouse' }))
}

test('the greenhouse waits in the Home tab for its level, upcoming: drawn in colour, its level as a tag, no lock', async () => {
  const page = homeTab({ ...demoFarm, level: 5, coins: 5000 })
  const card = screen.getByRole('region', { name: 'Greenhouse' })

  expect(page.getByText('Level 6')).toBeInTheDocument()
  expect(page.queryByRole('button')).not.toBeInTheDocument()
  await waitFor(() => expect(card.querySelector('img')).toHaveAttribute('src', 'greenhouse-greenhouse.png'))
  expect(card.innerHTML).not.toMatch(/grayscale|opacity-40|opacity-50/)
})

test('at its level it is built with a confirming second tap, once', async () => {
  let built = 0
  server.use(
    http.post('/api/greenhouse/build', () => {
      built += 1
      return HttpResponse.json({ coins: 100 })
    }),
  )
  const user = userEvent.setup()
  const page = homeTab({ ...demoFarm, level: 6, coins: 1000 })

  await user.click(page.getByRole('button', { name: 'Buy Glass greenhouse' }))
  await user.click(page.getByRole('button', { name: 'Confirm buying Glass greenhouse' }))

  await waitFor(() => expect(built).toBe(1))
})

test('once built it says so', () => {
  expect(homeTab({ ...demoGreenhouseFarm, level: 9 }).getByText('Built')).toBeInTheDocument()
})
