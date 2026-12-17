import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HttpResponse, http } from 'msw'
import { expect, test, vi } from 'vitest'
import type { Animals } from '../api/types'
import { demoAnimals, demoFarm, server } from '../test/handlers'
import { AnimalsTab } from './AnimalsTab'

vi.mock('../interior/pieceThumbs', () => ({ thumbOf: (kind: string, item: string) => `${kind}-${item}.png` }))

const withCats = (owned: number): Animals => ({
  animals: [{ ...demoAnimals.animals[0], owned }],
  mice: { ...demoAnimals.mice, cats: owned },
})

const tab = (coins: number, level = 10) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AnimalsTab farm={{ ...demoFarm, coins, level }} />
    </QueryClientProvider>,
  )
}

const catCard = async () => (await screen.findByText(/Keeps watch over the shed/)).closest('li') as HTMLElement

test('the farm cat is counted, its job told, and a second one drawn in its own coat', async () => {
  tab(1000)

  const card = await catCard()
  expect(card).toHaveTextContent('1 of 2')
  await waitFor(() => expect(card.querySelector('img')).toHaveAttribute('src', 'animal-cat:1.png'))
  expect(within(card).getByRole('button', { name: 'Buy Cat' })).toBeEnabled()
})

test('a second cat is adopted with two taps and fills the farm', async () => {
  const user = userEvent.setup()
  const adopted = vi.fn()
  server.use(
    http.post('/api/farm/animals/adopt', async ({ request }) => {
      adopted(await request.json())
      return HttpResponse.json(withCats(2))
    }),
  )
  tab(1000)

  const card = await catCard()
  await user.click(within(card).getByRole('button', { name: 'Buy Cat' }))
  await user.click(within(card).getByRole('button', { name: 'Confirm buying Cat' }))

  await waitFor(() => expect(card).toHaveTextContent('2 of 2'))
  expect(adopted).toHaveBeenCalledWith(expect.objectContaining({ species: 'cat' }))
  expect(card).toHaveTextContent('Two cats have the farm covered.')
  expect(within(card).queryByRole('button')).not.toBeInTheDocument()
})

test('at the cap there is nothing to buy, however many coins he has', async () => {
  server.use(http.get('/api/farm/animals', () => HttpResponse.json(withCats(2))))
  tab(100_000)

  const card = await catCard()
  expect(card).toHaveTextContent('Two cats have the farm covered.')
  expect(within(card).queryByRole('button')).not.toBeInTheDocument()
})

test('before its level the cat is upcoming, with no button', async () => {
  tab(1000, 3)

  const card = await catCard()
  expect(within(card).getByText('Level 8')).toBeInTheDocument()
  expect(within(card).queryByRole('button')).not.toBeInTheDocument()
})

test('the mouse watch tells the week at the shed, oldest night first', async () => {
  tab(0)

  const watch = await screen.findByRole('region', { name: 'Mouse watch' })
  expect(watch).toHaveTextContent('The cat caught 2 mice by the shed this week.')
  expect(watch).toHaveTextContent('With 1 cat on watch, 60% of mice are caught.')
  const nights = within(watch).getAllByRole('listitem').map((night) => night.getAttribute('aria-label')?.split(': ')[1])
  expect(nights).toEqual(['quiet', 'quiet', 'quiet', 'quiet', 'a mouse got away', 'mouse caught', 'mouse caught'])
})
