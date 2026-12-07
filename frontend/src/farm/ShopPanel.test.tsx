import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { BED_ITEMS } from '../test/beds'
import { demoFarm } from '../test/handlers'
import { CONFIRM_MS, ShopPanel } from './ShopPanel'

const shop = (coins: number, props: Partial<Parameters<typeof ShopPanel>[0]> = {}) => {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ShopPanel
        farm={{ ...demoFarm, coins, level: 3 }}
        season="spring"
        dismissed={false}
        onBought={() => {}}
        onBuilt={() => {}}
        onShed={() => {}}
        onToday={() => {}}
        onClose={() => {}}
        openQuests={2}
        {...props}
      />
    </QueryClientProvider>,
  )
  return within(screen.getByRole('dialog', { name: 'Shop' }))
}

const buyLabels = (section: string, page: ReturnType<typeof shop>) =>
  within(page.getByRole('region', { name: section }))
    .getAllByRole('button', { name: /^Buy / })
    .map((button) => button.getAttribute('aria-label'))

test('each section lists the items it can afford first, then the rest', () => {
  const page = shop(170)

  expect(buyLabels('This season', page)).toEqual(['Buy Basket of bulbs', 'Buy Blossom planter', 'Buy Birdhouse'])
})

test('vegetable beds have their own section, told apart from the decorative raised bed', () => {
  const page = shop(1000, { farm: { ...demoFarm, catalogue: [...demoFarm.catalogue, ...BED_ITEMS], coins: 1000, level: 10 } })

  const beds = page.getByRole('region', { name: 'Vegetable beds' })
  expect(within(beds).getAllByRole('button', { name: /^Buy / }).map((button) => button.getAttribute('aria-label'))).toEqual([
    'Buy Vegetable bed, 4 x 4 ft',
    'Buy Vegetable bed, 4 x 8 ft',
  ])
  expect(beds).toHaveTextContent('The Raised bed under All year is a decoration.')
  expect(buyLabels('All year', page)).toContain('Buy Raised bed')
  expect(buyLabels('All year', page)).not.toContain('Buy Vegetable bed, 4 x 4 ft')
})

test('the shop opens at the top, not at an item it was focused on', () => {
  const scroll = vi.fn()
  const original = Element.prototype.scrollIntoView
  Element.prototype.scrollIntoView = scroll
  try {
    shop(50, { focus: ['bench'] })

    expect(scroll).not.toHaveBeenCalled()
  } finally {
    Element.prototype.scrollIntoView = original
  }
})

test('the coins tip goes once every quest is done', () => {
  const page = shop(50, { openQuests: 0 })

  expect(page.queryByText("Coins come from today's quests.")).not.toBeInTheDocument()
})

test('the coins tip stays while a quest is open and something is out of reach', () => {
  const page = shop(50, { openQuests: 1 })

  expect(page.getByText("Coins come from today's quests.")).toBeInTheDocument()
})

test('the shed chip is a touch-sized target', () => {
  const page = shop(50)

  expect(page.getByRole('button', { name: /^Shed/ })).toHaveClass('min-h-11')
})

test('a finger asks for a tap to confirm, even on a device that also hovers', async () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => Object.assign(original(query), { matches: query === '(hover: hover)' })
  const user = userEvent.setup()
  const page = shop(170)

  await user.pointer({ keys: '[TouchA]', target: page.getByRole('button', { name: 'Buy Fence' }) })

  expect(page.getByRole('button', { name: 'Confirm buying Fence' })).toHaveTextContent('Tap again to buy')
  window.matchMedia = original
})

test('the shed chip counts waiting cottage furniture with the garden items', () => {
  const page = shop(50)

  expect(page.getByRole('button', { name: 'Shed, 2 to place' })).toBeInTheDocument()
})

test('a first tap on Buy shows a bar for the confirm window, which goes with it', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
  const user = userEvent.setup()
  const page = shop(170)

  await user.click(page.getByRole('button', { name: 'Buy Fence' }))
  expect(page.getByRole('button', { name: 'Confirm buying Fence' }).querySelector('[data-countdown]')).toBeInTheDocument()

  act(() => vi.advanceTimersByTime(CONFIRM_MS))
  expect(page.getByRole('button', { name: 'Buy Fence' })).toBeInTheDocument()
  vi.useRealTimers()
})

test('the shop reports the cover it takes to the farm, and clears it once it closes', () => {
  const onCover = vi.fn()
  const { unmount } = render(
    <QueryClientProvider client={new QueryClient()}>
      <ShopPanel
        farm={demoFarm}
        season="spring"
        dismissed={false}
        onBought={() => {}}
        onBuilt={() => {}}
        onShed={() => {}}
        onToday={() => {}}
        onClose={() => {}}
        openQuests={0}
        onCover={onCover}
      />
    </QueryClientProvider>,
  )
  expect(onCover).toHaveBeenCalled()

  unmount()

  expect(onCover).toHaveBeenLastCalledWith({ bottom: 0, right: 0 })
})
