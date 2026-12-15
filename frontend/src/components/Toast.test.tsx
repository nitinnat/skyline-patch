import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

test('a toast that can be undone carries Undo, the one thing in it that takes a press', async () => {
  const onUndo = vi.fn()
  const onDone = vi.fn()
  render(<Toast message="Nice work. +10 coins." coins={10} onUndo={onUndo} onDone={onDone} />)
  const shown = screen.getByRole('status')
  expect(shown.className).toContain('pointer-events-none')

  const undo = within(shown).getByRole('button', { name: 'Undo' })
  expect(undo.className).toContain('pointer-events-auto')
  await userEvent.click(undo)

  expect(onUndo).toHaveBeenCalledOnce()
  expect(onDone).toHaveBeenCalledOnce()
})

test('a toast with nothing to undo has no button', () => {
  toast()

  expect(screen.queryByRole('button')).not.toBeInTheDocument()
})

test('a toast stays 4 seconds, and 6 when it can be undone', () => {
  vi.useFakeTimers()
  const plain = vi.fn()
  const undoable = vi.fn()
  render(<Toast message="Note saved." coins={0} onDone={plain} />)
  render(<Toast message="Nice work. +10 coins." coins={10} onUndo={() => {}} onDone={undoable} />)

  vi.advanceTimersByTime(4000)
  expect(plain).toHaveBeenCalledOnce()
  expect(undoable).not.toHaveBeenCalled()
  vi.advanceTimersByTime(2000)
  expect(undoable).toHaveBeenCalledOnce()
  vi.useRealTimers()
})

test('a done toast keeps the success check', () => {
  const done = toast()

  expect(done).not.toHaveAttribute('data-failed')
  expect(done.querySelector('path')).toHaveAttribute('d', 'M5 12.5l4.5 4.5L19 7.5')
})

test('Undo is the first stop of a Tab pressed after the answer’s button went, and the toast waits while it is focused or hovered', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'], shouldAdvanceTime: true })
  const onDone = vi.fn()
  render(
    <>
      <button type="button">Watered</button>
      <Toast message="Nice work. +10 coins." coins={10} onUndo={() => {}} onDone={onDone} />
    </>,
  )
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
  const undo = screen.getByRole('button', { name: 'Undo' })
  expect(document.activeElement).toBe(document.body)

  await user.tab()
  expect(undo).toHaveFocus()
  act(() => vi.advanceTimersByTime(10_000))
  expect(onDone).not.toHaveBeenCalled()

  await user.hover(undo)
  act(() => undo.blur())
  act(() => vi.advanceTimersByTime(10_000))
  expect(onDone).not.toHaveBeenCalled()

  await user.unhover(undo)
  act(() => vi.advanceTimersByTime(6000))
  expect(onDone).toHaveBeenCalledOnce()
  vi.useRealTimers()
})

test('a Tab from a control that is still there moves on as usual', async () => {
  render(
    <>
      <button type="button">Watered</button>
      <button type="button">Soil still wet</button>
      <Toast message="Nice work. +10 coins." coins={10} onUndo={() => {}} onDone={() => {}} />
    </>,
  )
  screen.getByRole('button', { name: 'Watered' }).focus()

  await userEvent.tab()

  expect(screen.getByRole('button', { name: 'Soil still wet' })).toHaveFocus()
})
