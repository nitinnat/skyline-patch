import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { keyBindings } from '../controls'
import { rebind } from '../controls/bindings'
import { bridge } from './bridge'
import { KeyHint } from './KeyHint'

const canvas = document.createElement('canvas')

beforeEach(() => {
  document.elementFromPoint = () => canvas
})

afterEach(() => {
  keyBindings.reset()
  Reflect.deleteProperty(document, 'elementFromPoint')
})

const reach = (label: string | null) => act(() => bridge.emit('reach-at', label === null ? null : { label, x: 300, y: 200 }))

test('the hint names the interact key and what he faces, over it, and fades when nothing is in reach', () => {
  render(<KeyHint />)
  reach('Okra')

  const hint = screen.getByText('Okra').closest('div')
  expect(hint).toHaveTextContent('EOkra')
  expect(hint).toHaveAttribute('data-shown')
  expect(hint?.style.transform).toBe('translate3d(300px, 200px, 0px) translate(-50%, -100%)')

  reach(null)
  expect(hint).not.toHaveAttribute('data-shown')
})

test('a hint that would cover a HUD control such as the Today pill drops below it', () => {
  const pill = document.createElement('button')
  pill.setAttribute('data-hint-clear', '')
  pill.getBoundingClientRect = () => DOMRect.fromRect({ x: 250, y: 180, width: 150, height: 50 })
  document.body.append(pill)
  render(<KeyHint />)
  reach('Go inside')

  expect(screen.getByText('Go inside').closest('div')?.style.transform).toBe('translate3d(300px, 242px, 0px) translate(-50%, -100%)')
  pill.remove()
})

test('a thing panned out of view takes its hint with it, and the key no longer acts on it', () => {
  const acted = vi.fn()
  const off = bridge.on('act', acted)
  render(<KeyHint />)
  reach('Kitchen bed')
  const hint = screen.getByText('Kitchen bed').closest('div')

  act(() => bridge.emit('reach-at', { label: 'Kitchen bed', x: window.innerWidth + 40, y: window.innerHeight + 30 }))
  fireEvent.keyDown(window, { key: 'e' })

  expect(hint).not.toHaveAttribute('data-shown')
  expect(acted).not.toHaveBeenCalled()
  off()
})

test('a dialog or panel over any of the hint hides it, and the key does not act under it', () => {
  const acted = vi.fn()
  const off = bridge.on('act', acted)
  const dialog = document.createElement('div')
  render(<KeyHint />)
  reach('Tomato')
  const hint = screen.getByText('Tomato').closest('div')

  document.elementFromPoint = (x) => (x > 300 ? dialog : canvas)
  reach('Tomato')
  fireEvent.keyDown(window, { key: 'e' })

  expect(hint).not.toHaveAttribute('data-shown')
  expect(acted).not.toHaveBeenCalled()

  document.elementFromPoint = () => canvas
  reach('Tomato')
  expect(hint).toHaveAttribute('data-shown')
  off()
})

test('before anything is in reach there is no empty key hint', () => {
  render(<KeyHint />)
  reach(null)

  expect(screen.queryByText('E')).toBeNull()
})

test('the interact key acts only while the hint is up', () => {
  const acted = vi.fn()
  const off = bridge.on('act', acted)
  render(<KeyHint />)

  fireEvent.keyDown(window, { key: 'e' })
  expect(acted).not.toHaveBeenCalled()

  reach('Go inside')
  fireEvent.keyDown(window, { key: 'e' })
  fireEvent.keyDown(window, { key: 'Enter' })
  expect(acted).toHaveBeenCalledTimes(2)
  off()
})

test('a key typed into a field never acts', () => {
  const acted = vi.fn()
  const off = bridge.on('act', acted)
  render(
    <>
      <KeyHint />
      <input aria-label="Name" />
    </>,
  )
  reach('Okra')

  fireEvent.keyDown(screen.getByLabelText('Name'), { key: 'e' })
  expect(acted).not.toHaveBeenCalled()
  off()
})

test('Space on a button a closing sheet left focused acts on what he faces, and focus goes back to the game', async () => {
  const acted = vi.fn()
  const pressed = vi.fn()
  const off = bridge.on('act', acted)
  render(
    <>
      <KeyHint />
      <button type="button" onClick={pressed}>
        Weather
      </button>
    </>,
  )
  reach('Go inside')
  const chip = screen.getByRole('button', { name: 'Weather' })
  const user = userEvent.setup()

  act(() => chip.focus())
  await user.keyboard(' ')

  expect(acted).toHaveBeenCalledOnce()
  expect(pressed).not.toHaveBeenCalled()
  expect(document.body).toHaveFocus()
  off()
})

test('a button reached with Tab is still pressed by Space and Enter, hint or no hint', async () => {
  const acted = vi.fn()
  const pressed = vi.fn()
  const off = bridge.on('act', acted)
  render(
    <>
      <KeyHint />
      <button type="button" onClick={pressed}>
        Weather
      </button>
    </>,
  )
  reach('Okra')
  const user = userEvent.setup()

  await user.tab()
  await user.keyboard(' {Enter}')

  expect(screen.getByRole('button', { name: 'Weather' })).toHaveFocus()
  expect(pressed).toHaveBeenCalledTimes(2)
  expect(acted).not.toHaveBeenCalled()
  off()
})

test('after a rebind the hint shows the new key, which acts, and the old one does not', () => {
  const acted = vi.fn()
  const off = bridge.on('act', acted)
  render(<KeyHint />)
  reach('Okra')
  const result = rebind(keyBindings.get(), 'interact', 0, 'f')
  if (result.kind !== 'bound') throw new Error(result.reason)

  act(() => keyBindings.set(result.bindings))
  fireEvent.keyDown(window, { key: 'e' })
  fireEvent.keyDown(window, { key: 'f' })

  expect(screen.getByText('Okra').closest('p')).toHaveTextContent('FOkra')
  expect(acted).toHaveBeenCalledOnce()
  off()
})
