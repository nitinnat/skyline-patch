import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { Toast } from './Toast'

const HUD_BOTTOM = 72
const TALL = 52

afterEach(() => {
  vi.restoreAllMocks()
  document.documentElement.style.removeProperty('--hud-bottom')
})

const toast = (cover?: { bottom: number; right: number }) => {
  document.documentElement.style.setProperty('--hud-bottom', `${HUD_BOTTOM}px`)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(TALL)
  render(<Toast message="6 tomato seedlings planted out in the Kitchen bed." coins={0} cover={cover} onDone={() => {}} />)
  return screen.getByRole('status')
}

test('a toast drops in below the HUD while nothing reaches up to it', () => {
  const shown = toast({ bottom: window.innerHeight * 0.62, right: 0 })

  expect(shown).not.toHaveAttribute('data-low')
})

test('a phone sheet raised up into the toast’s place sends the toast to the foot of the screen, clear of its title and Close', () => {
  const shown = toast({ bottom: window.innerHeight - 75, right: 0 })

  expect(shown).toHaveAttribute('data-low')
})

test('beside a sheet open at the side, the toast is centred over the farm left uncovered', () => {
  const shown = toast({ bottom: 0, right: 444 })

  expect(shown).not.toHaveAttribute('data-low')
  expect(shown.style.right).toBe('calc(444px + 1rem)')
})

test('the toast is a live region before its words arrive, so a screen reader announces them', async () => {
  const shown = toast()
  const spoken = () =>
    [...shown.childNodes]
      .filter((node) => !(node instanceof Element && node.matches('[aria-hidden]')))
      .map((node) => node.textContent)
      .join('')

  expect(shown).toHaveTextContent('6 tomato seedlings planted out in the Kitchen bed.')
  expect(spoken()).toBe('')
  await waitFor(() => expect(spoken()).toBe('6 tomato seedlings planted out in the Kitchen bed.'))
})

test('a failure shows its own mark, not the success check', () => {
  render(<Toast message="Couldn't take the picture, try again in a moment." coins={0} failed onDone={() => {}} />)
  const failed = screen.getByRole('status')

  expect(failed).toHaveAttribute('data-failed')
  expect(failed.querySelector('path')).not.toHaveAttribute('d', 'M5 12.5l4.5 4.5L19 7.5')
})

test('a done toast keeps the success check', () => {
  const done = toast()

  expect(done).not.toHaveAttribute('data-failed')
  expect(done.querySelector('path')).toHaveAttribute('d', 'M5 12.5l4.5 4.5L19 7.5')
})
