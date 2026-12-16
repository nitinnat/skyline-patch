import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { demoFarm } from '../test/handlers'
import { LevelPage, LevelUpCard, levelRing, progressValue } from './Level'

const PROGRESS = { xp: 120, level: 2, level_xp: 34, next_level_xp: 136 }

test('progress is the level plus the share of the way to the next one', () => {
  expect(progressValue(PROGRESS)).toBe(2.25)
  expect(levelRing(2.25)).toEqual({ level: 2, fraction: 0.25 })
})

test('a fill that crosses a level runs to the top, then restarts the ring at the new level', () => {
  const from = progressValue({ ...PROGRESS, level_xp: 122 })
  const to = progressValue({ ...PROGRESS, level: 3, level_xp: 15, next_level_xp: 150 })
  const at = (t: number) => levelRing(from + (to - from) * t)

  expect(at(0.5).level).toBe(2)
  expect(at(0.5).fraction).toBeGreaterThan(0.9)
  expect(at(0.75)).toEqual({ level: 3, fraction: expect.closeTo(0.05) })
  expect(at(1)).toEqual({ level: 3, fraction: expect.closeTo(0.1) })
})

test('the level page shows the level, experience to go, what the next level brings and the levels after', () => {
  const { container: sheet } = render(<LevelPage progress={PROGRESS} catalogue={demoFarm.catalogue} pieces={demoFarm.pieces} onItem={() => {}} />)
  const chips = (name: string) =>
    within(within(sheet).getByRole('region', { name }))
      .getAllByRole('button')
      .map((chip) => chip.textContent)

  expect(sheet).toHaveTextContent('102 experience to level 3')
  expect(sheet).toHaveTextContent('34 / 136')
  expect(sheet).toHaveTextContent('Level 3 brings')
  expect(chips('New in the shop at level 3')).toEqual(['Lantern', 'Bench', 'Garden table', 'Picnic blanket', 'Log pile', 'Floor lamp'])
  expect(chips('Further along')).toEqual([
    'Well',
    'Raised bed',
    'Watering-can stand',
    'Nest box',
    'Dining chair',
    'Linen curtains',
    'Adirondack chair',
    'Bee hotel',
    'Bookshelf',
    'Wind chime',
    'Large planter',
    'Winter feeder',
    'Coffee table',
  ])
  expect(sheet).not.toHaveTextContent(/streak|lose|more coming/i)
})

test('an item chip on the level page opens the shop on that item', async () => {
  const onItem = vi.fn()
  render(<LevelPage progress={PROGRESS} catalogue={demoFarm.catalogue} pieces={demoFarm.pieces} onItem={onItem} />)

  await userEvent.click(screen.getByRole('button', { name: 'See Bench in the shop' }))
  await userEvent.click(screen.getByRole('button', { name: 'See Floor lamp in the shop' }))

  expect(onItem.mock.calls).toEqual([['bench'], ['floor_lamp']])
})

test('with nothing new at the next level the page says more is coming', () => {
  const catalogue = demoFarm.catalogue.filter((item) => item.level !== 3)
  const pieces = demoFarm.pieces.filter((piece) => piece.level !== 3)
  render(<LevelPage progress={PROGRESS} catalogue={catalogue} pieces={pieces} onItem={() => {}} />)

  expect(screen.getByRole('region', { name: 'New in the shop at level 3' })).toHaveTextContent('Level 3 bringsMore coming')
})

const unlocks = [...demoFarm.catalogue, ...demoFarm.pieces].filter((item) => item.level === 3)

test('the level-up card names what is new in the shop and opens the shop on it', async () => {
  const onShop = vi.fn()
  const done = vi.fn()
  render(<LevelUpCard level={3} unlocked={unlocks} onShop={onShop} onDone={done} />)
  const card = screen.getByRole('dialog', { name: 'Level 3' })

  expect(card).toHaveTextContent('Level upLevel 3New in the shopLanternBench')
  expect(within(card).getByRole('list')).toHaveTextContent(/Picnic blanketLog pileFloor lamp$/)
  await userEvent.click(within(card).getByRole('button', { name: 'See it in the shop' }))

  expect(onShop).toHaveBeenCalledOnce()
  await waitFor(() => expect(done).toHaveBeenCalledOnce())
})

test('the level-up card leaves after about five seconds, or at once on a tap anywhere', () => {
  vi.useFakeTimers()
  const done = vi.fn()
  const { unmount } = render(<LevelUpCard level={3} unlocked={[]} onShop={() => {}} onDone={done} />)

  expect(screen.getByRole('dialog', { name: 'Level 3' })).not.toHaveTextContent('See it in the shop')
  act(() => vi.advanceTimersByTime(4900))
  expect(done).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(200))
  expect(done).toHaveBeenCalledOnce()
  unmount()

  const tapped = vi.fn()
  render(<LevelUpCard level={4} unlocked={[]} onShop={() => {}} onDone={tapped} />)
  act(() => screen.getByRole('dialog', { name: 'Level 4' }).click())
  act(() => vi.advanceTimersByTime(200))
  expect(tapped).toHaveBeenCalledOnce()
  vi.useRealTimers()
})

test('the level-up card keeps Tab on its own buttons and stays up while one of them holds focus', async () => {
  vi.useFakeTimers()
  const done = vi.fn()
  render(<LevelUpCard level={3} unlocked={unlocks} onShop={() => {}} onDone={done} />)
  const card = screen.getByRole('dialog', { name: 'Level 3' })
  const shop = within(card).getByRole('button', { name: 'See it in the shop' })
  await act(async () => {})
  expect(card).toHaveFocus()

  act(() => shop.focus())
  expect(fireEvent.keyDown(shop, { key: 'Tab' })).toBe(false)
  expect(card).toContainElement(document.activeElement as HTMLElement)
  act(() => vi.advanceTimersByTime(8000))
  expect(done).not.toHaveBeenCalled()

  act(() => card.focus())
  act(() => vi.advanceTimersByTime(4900))
  act(() => vi.advanceTimersByTime(200))
  expect(done).toHaveBeenCalledOnce()
  vi.useRealTimers()
})

test('the level-up card hands focus back to where it was when it goes', async () => {
  render(<button type="button">Today</button>)
  screen.getByRole('button', { name: 'Today' }).focus()
  const { unmount } = render(<LevelUpCard level={3} unlocked={[]} onShop={() => {}} onDone={() => {}} />)
  await waitFor(() => expect(screen.getByRole('dialog', { name: 'Level 3' })).toHaveFocus())

  unmount()

  expect(screen.getByRole('button', { name: 'Today' })).toHaveFocus()
})
