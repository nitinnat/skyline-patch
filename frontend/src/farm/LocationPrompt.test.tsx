import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test, vi } from 'vitest'
import { LocationPrompt, placeholderLocation, useLocationAsk } from './LocationPrompt'

afterEach(() => {
  window.sessionStorage.clear()
  window.localStorage.clear()
})

test('only the placeholder location counts as unset', () => {
  expect(placeholderLocation(40, -100)).toBe(true)
  expect(placeholderLocation(12.5, 45.5)).toBe(false)
})

test('the card asks once per session, and dismissing it stops it asking', () => {
  const first = renderHook(() => useLocationAsk())
  expect(first.result.current.asking).toBe(true)
  act(() => first.result.current.dismiss())
  expect(first.result.current.asking).toBe(false)

  expect(renderHook(() => useLocationAsk()).result.current.asking).toBe(false)
})

test('a dismissed card stays away in later sessions, and an undismissed one asks again', () => {
  renderHook(() => useLocationAsk())
  window.sessionStorage.clear()
  const later = renderHook(() => useLocationAsk())
  expect(later.result.current.asking).toBe(true)

  act(() => later.result.current.dismiss())
  window.sessionStorage.clear()

  expect(renderHook(() => useLocationAsk()).result.current.asking).toBe(false)
})

test('its buttons ask the farm to open the location sheet, or to stop asking', async () => {
  const onSet = vi.fn()
  const onDismiss = vi.fn()
  render(<LocationPrompt onSet={onSet} onDismiss={onDismiss} />)

  await userEvent.click(screen.getByRole('button', { name: 'Set location' }))
  await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))

  expect(onSet).toHaveBeenCalledOnce()
  expect(onDismiss).toHaveBeenCalledOnce()
})
