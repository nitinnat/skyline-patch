import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { BED_ITEMS } from '../test/beds'
import { demoFarm } from '../test/handlers'
import { CONFIRM_MS, ShopPanel } from './ShopPanel'

vi.mock('../interior/pieceThumbs', () => ({ thumbOf: (kind: string, item: string) => `${kind}-${item}.png` }))

const card = (page: ReturnType<typeof shop>, name: string) => {
  const item = page.getByText(name, { selector: 'span' }).closest('li')
  if (!item) throw new Error(`no card for ${name}`)
  return item
}

test('every shop item is drawn from its own model, as the cottage pieces are', async () => {
  const page = shop(170)

  await waitFor(() => expect(card(page, 'Fence').querySelector('img')).toHaveAttribute('src', 'decoration-fence.png'))
  await waitFor(() => expect(card(page, 'Well').querySelector('img')).toHaveAttribute('src', 'decoration-well.png'))
})

test('a piece above his level is upcoming: in colour, its level as a tag, with no lock and no button', async () => {
  const page = shop(1000)

  const well = card(page, 'Well')
  await waitFor(() => expect(well.querySelector('img')).toBeInTheDocument())
  expect(within(well).getByText('Level 4')).toBeInTheDocument()
  expect(within(well).queryByRole('button')).not.toBeInTheDocument()
  expect(well.innerHTML).not.toMatch(/grayscale|opacity-40|opacity-50/)
})

test('the Shop, Home and Cottage tabs stay above the scrolling shelves, whose names stay in view', () => {
  const page = shop(170)

  expect(page.getByRole('radiogroup', { name: 'Shop view' }).closest('.overflow-y-auto')).toBeNull()
  expect(page.getByRole('region', { name: 'All year' }).closest('.overflow-y-auto')).not.toBeNull()
  expect(page.getByRole('heading', { name: 'All year' })).toHaveClass('sticky')
  expect(page.getByRole('heading', { name: 'This season' })).toHaveClass('sticky')
})

test('the Home tab shows each upgrade on the cottage, the later ones upcoming', async () => {
  const user = userEvent.setup()
  const page = shop(1000)

  await user.click(page.getByRole('radio', { name: 'Home' }))

  const loft = card(page, 'Loft with a dormer window')
  await waitFor(() => expect(loft.querySelector('img')).toHaveAttribute('src', 'home-loft.png'))
  expect(loft.innerHTML).not.toMatch(/grayscale|opacity-40/)
})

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

test('a tinted shelf keeps its name stuck over all its pieces, painted in its own tint so none show through', () => {
  const page = shop(1000, { farm: { ...demoFarm, catalogue: [...demoFarm.catalogue, ...BED_ITEMS], coins: 1000, level: 10 } })

  for (const name of ['This season', 'Vegetable beds']) {
    const shelf = page.getByRole('region', { name })
    const title = page.getByRole('heading', { name })
    const tint = [...shelf.classList].find((token) => token.startsWith('bg-'))
    expect(title.parentElement).toBe(shelf)
    expect(tint).toMatch(/^bg-/)
    expect([...title.classList]).toContain(tint)
  }
})

test('each Cottage shelf keeps its name stuck over all its pieces', async () => {
  const user = userEvent.setup()
  const page = shop(1000)

  await user.click(page.getByRole('radio', { name: 'Cottage' }))

  for (const name of ['Furniture', 'Rugs', 'For the walls', 'Curtains']) {
    expect(page.getByRole('heading', { name }).parentElement).toBe(page.getByRole('region', { name }))
  }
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

test('on a phone the tabs, a short shed chip and Close share one row, with no icons over the tab names', () => {
  const page = shop(50)

  const tabs = page.getByRole('radiogroup', { name: 'Shop view' })
  const shed = page.getByRole('button', { name: 'Shed, 2 to place' })
  expect(shed).toHaveTextContent(/^2$/)
  expect(tabs.closest('header')).toContainElement(shed)
  expect(tabs.querySelector('svg')).toBeNull()
})

test('on a laptop the shed chip says what waits there and the tabs keep their icons', () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => Object.assign(original(query), { matches: query === '(min-width: 1024px)' })

  const page = shop(50)

  expect(page.getByRole('button', { name: 'Shed, 2 to place' })).toHaveTextContent('Shed, 2 to place')
  expect(page.getByRole('radiogroup', { name: 'Shop view' }).querySelector('svg')).not.toBeNull()
  window.matchMedia = original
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
