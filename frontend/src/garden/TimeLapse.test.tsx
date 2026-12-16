import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { JournalPhoto } from '../api/types'
import { HOLD_MS, TimeLapse } from './TimeLapse'

// Out of order on purpose: the player sorts by day.
const photos: JournalPhoto[] = [
  { id: 14, url: '/media/d.png', day: '2025-06-01', stage: 'blooming' },
  { id: 11, url: '/media/a.png', day: '2025-03-10', stage: 'seedling' },
  { id: 13, url: '/media/c.png', day: '2025-04-20', stage: 'growing' },
]

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function play() {
  render(<TimeLapse title="Time-lapse of Basil" photos={photos} onClose={() => {}} />)
  return within(screen.getByRole('dialog', { name: 'Time-lapse of Basil' }))
}

const caption = (lapse: ReturnType<typeof play>) => lapse.getByRole('status').textContent

test('the time-lapse plays his photos oldest first, captioned with stage and date', () => {
  vi.useFakeTimers()
  const lapse = play()

  expect(lapse.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 1 of 3')
  expect(caption(lapse)).toBe('SeedlingMar 10, 2025')
  act(() => vi.advanceTimersByTime(HOLD_MS))
  expect(caption(lapse)).toBe('GrowingApr 20, 2025')
  act(() => vi.advanceTimersByTime(HOLD_MS))
  expect(caption(lapse)).toBe('Flowering or fruitingJun 1, 2025')
  act(() => vi.advanceTimersByTime(HOLD_MS * 3))
  expect(lapse.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 3 of 3')
  expect(lapse.getByRole('button', { name: 'Play again' })).toBeInTheDocument()
})

test('pausing holds the frame, and play again starts from the first photo', () => {
  vi.useFakeTimers()
  const lapse = play()

  fireEvent.click(lapse.getByRole('button', { name: 'Pause' }))
  act(() => vi.advanceTimersByTime(HOLD_MS * 2))
  expect(lapse.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 1 of 3')
  fireEvent.click(lapse.getByRole('button', { name: 'Next photo' }))
  fireEvent.click(lapse.getByRole('button', { name: 'Next photo' }))
  fireEvent.click(lapse.getByRole('button', { name: 'Play again' }))
  expect(lapse.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 1 of 3')
  act(() => vi.advanceTimersByTime(HOLD_MS))
  expect(lapse.getByRole('listitem', { current: true })).toHaveAccessibleName('Photo 2 of 3')
})

test('with reduced motion it is a stepped slideshow: no autoplay and no crossfade', () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
  vi.useFakeTimers()
  const lapse = play()

  act(() => vi.advanceTimersByTime(HOLD_MS * 3))
  const shown = lapse.getByRole('listitem', { current: true })
  expect(shown).toHaveAccessibleName('Photo 1 of 3')
  expect(shown.className).not.toContain('transition-opacity')
  expect(lapse.queryByRole('button', { name: /^Play|^Pause/ })).not.toBeInTheDocument()
  fireEvent.click(lapse.getByRole('button', { name: 'Next photo' }))
  expect(caption(lapse)).toBe('GrowingApr 20, 2025')
})
