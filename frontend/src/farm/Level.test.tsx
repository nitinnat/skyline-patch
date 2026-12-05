import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { demoFarm, demoGarden } from '../test/handlers'
import { LevelBadge, LevelSheet, LevelUpCard, levelRing, progressValue } from './Level'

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

test('the badge names the level and what is left to the next', () => {
  render(<LevelBadge progress={demoGarden} onOpen={() => {}} />)

  expect(screen.getByRole('button', { name: 'Level 2, 106 experience to level 3' })).toHaveTextContent('2')
})

test('the sheet shows the level, experience to go, what the next level brings and the levels after', () => {
  render(<LevelSheet progress={PROGRESS} catalogue={demoFarm.catalogue} onItem={() => {}} onPostcards={() => {}} onClose={() => {}} />)
  const sheet = screen.getByRole('dialog', { name: 'Level 2' })
  const chips = (name: string) =>
    within(within(sheet).getByRole('region', { name }))
      .getAllByRole('button')
      .map((chip) => chip.textContent)

  expect(sheet).toHaveTextContent('102 experience to level 3')
  expect(sheet).toHaveTextContent('34 / 136')
  expect(sheet).toHaveTextContent('Level 3 brings')
  expect(chips('New in the shop at level 3')).toEqual(['Lantern', 'Bench'])
  expect(chips('Further along')).toEqual(['Well', 'Wind chime', 'Bird bath'])
  expect(sheet).not.toHaveTextContent(/streak|lose|more coming/i)
})

test('an item chip in the level sheet opens the shop on that item', async () => {
  const onItem = vi.fn()
  render(<LevelSheet progress={PROGRESS} catalogue={demoFarm.catalogue} onItem={onItem} onPostcards={() => {}} onClose={() => {}} />)

  await userEvent.click(screen.getByRole('button', { name: 'See Bench in the shop' }))

  expect(onItem).toHaveBeenCalledExactlyOnceWith('bench')
})

test('with nothing new at the next level the sheet says more is coming', () => {
  const catalogue = demoFarm.catalogue.filter((item) => item.level !== 3)
  render(<LevelSheet progress={PROGRESS} catalogue={catalogue} onItem={() => {}} onPostcards={() => {}} onClose={() => {}} />)

  expect(screen.getByRole('region', { name: 'New in the shop at level 3' })).toHaveTextContent('Level 3 bringsMore coming')
})

const unlocks = demoFarm.catalogue.filter((item) => item.level === 3)

test('the level-up card names what is new in the shop and opens the shop on it', async () => {
  const onShop = vi.fn()
  const done = vi.fn()
  render(<LevelUpCard level={3} unlocked={unlocks} onShop={onShop} onDone={done} />)
  const card = screen.getByRole('dialog', { name: 'Level 3' })

  expect(card).toHaveTextContent('Level upLevel 3New in the shopLanternBench')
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

test('the badge ring pulses only while a level-up is being celebrated', () => {
  const { container, rerender } = render(<LevelBadge progress={demoGarden} onOpen={() => {}} />)
  expect(container.querySelector('[data-pulse]')).toBeNull()

  rerender(<LevelBadge progress={demoGarden} celebrating onOpen={() => {}} />)
  expect(container.querySelector('[data-pulse]')).not.toBeNull()
})
