import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { bridge } from './bridge'
import { HINT_MS, VisitorHint } from './VisitorHint'

const hint = () => screen.queryByText(/^Something's/)

afterEach(() => {
  act(() => bridge.emit('visitors-about', []))
  window.localStorage.clear()
  vi.useRealTimers()
})

test('a new visitor brings a hint for a few seconds, which then goes though the visitor stays', () => {
  vi.useFakeTimers()
  render(<VisitorHint />)

  act(() => bridge.emit('visitors-about', ['northern_cardinal']))
  expect(hint()).toHaveTextContent("Something's at a bird bath")
  act(() => vi.advanceTimersByTime(HINT_MS))
  expect(hint()).toBeNull()

  act(() => bridge.emit('visitors-about', ['northern_cardinal']))
  expect(hint()).toBeNull()
})

test('a second visitor arriving gets its own hint, and one that leaves and comes back is new again', () => {
  vi.useFakeTimers()
  render(<VisitorHint />)
  act(() => bridge.emit('visitors-about', ['northern_cardinal']))
  act(() => vi.advanceTimersByTime(HINT_MS))

  act(() => bridge.emit('visitors-about', ['northern_cardinal', 'great_horned_owl']))
  expect(hint()).not.toBeNull()
  act(() => vi.advanceTimersByTime(HINT_MS))
  expect(hint()).toBeNull()

  act(() => bridge.emit('visitors-about', []))
  act(() => bridge.emit('visitors-about', ['northern_cardinal']))
  expect(hint()).toHaveTextContent("Something's at a bird bath")
})

test('the first time a visitor comes to lay on one of his plants, a line names the plant, once on this device', () => {
  vi.useFakeTimers()
  render(<VisitorHint />)
  act(() => bridge.emit('visitors-about', ['cabbage_white']))

  act(() => bridge.emit('visitor-laid', { key: 'cabbage_white', plant: 'Kale' }))
  expect(screen.getByRole('status')).toHaveTextContent('A cabbage white has found your kale')
  act(() => vi.advanceTimersByTime(HINT_MS))
  expect(screen.getByRole('status')).toHaveTextContent("Something's over meadow flowers")
  act(() => vi.advanceTimersByTime(HINT_MS))

  act(() => bridge.emit('visitor-laid', { key: 'cabbage_white', plant: 'kale' }))
  expect(screen.queryByRole('status')).toBeNull()
  act(() => bridge.emit('visitor-laid', { key: 'eastern_tiger_swallowtail', plant: 'Sweet cherry' }))
  expect(screen.getByRole('status')).toHaveTextContent('An eastern tiger swallowtail has found your sweet cherry')
})
