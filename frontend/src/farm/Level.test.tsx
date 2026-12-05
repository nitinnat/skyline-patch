import { act, render, screen } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { demoGarden } from '../test/handlers'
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

test('the sheet shows the level, experience to go and what the next level brings', () => {
  render(<LevelSheet progress={PROGRESS} onClose={() => {}} />)
  const sheet = screen.getByRole('dialog', { name: 'Level 2' })

  expect(sheet).toHaveTextContent('102 experience to level 3')
  expect(sheet).toHaveTextContent('34 / 136')
  expect(sheet).toHaveTextContent('Level 3 brings')
  expect(sheet).toHaveTextContent('More coming')
  expect(sheet).not.toHaveTextContent(/streak|lose/i)
})

test('the level-up card leaves after about four seconds, or at once on a tap', () => {
  vi.useFakeTimers()
  const done = vi.fn()
  const { unmount } = render(<LevelUpCard level={3} onDone={done} />)

  expect(screen.getByRole('button', { name: 'Level 3 reached. Dismiss' })).toHaveTextContent('Level 3')
  act(() => vi.advanceTimersByTime(3900))
  expect(done).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(200))
  expect(done).toHaveBeenCalledOnce()
  unmount()

  const tapped = vi.fn()
  render(<LevelUpCard level={4} onDone={tapped} />)
  act(() => screen.getByRole('button', { name: 'Level 4 reached. Dismiss' }).click())
  act(() => vi.advanceTimersByTime(200))
  expect(tapped).toHaveBeenCalledOnce()
  vi.useRealTimers()
})
