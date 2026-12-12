import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { bridge } from '../farm/bridge'
import { OutsideTag } from './OutsideTag'

const VIEW = { left: 0, top: 0, right: 1024, bottom: 768 }

const sized = (tag: HTMLElement) => {
  Object.defineProperty(tag, 'offsetWidth', { value: 110 })
  Object.defineProperty(tag, 'offsetHeight', { value: 44 })
  return tag
}

test('with the door in view the way out is tagged on its doorstep', () => {
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })

  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null, clear: VIEW }))

  expect(tag.style.visibility).toBe('visible')
  expect(tag.style.transform).toBe('translate3d(200px, 300px, 0px) translate(-50%, -50%)')
  expect(tag.querySelector('span')?.style.rotate).toBe('90deg')
})

test('with the door out of view an arrow at the edge of the view points to it', () => {
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })

  act(() => bridge.emit('door-at', { x: 12, y: 300, angle: 180, clear: VIEW }))

  expect(tag.style.visibility).toBe('visible')
  expect(tag.style.transform).toBe('translate3d(12px, 300px, 0px) translate(-50%, -50%)')
  expect(tag.querySelector('span')?.style.rotate).toBe('180deg')
})

test('the way out is the same labelled tag in every room, the door in view or not', () => {
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })

  act(() => bridge.emit('door-at', { x: 12, y: 300, angle: 180, clear: VIEW }))
  expect(tag).toHaveTextContent('Outside')
  expect(screen.getByText('Outside')).toBeVisible()

  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null, clear: VIEW }))
  expect(screen.getByText('Outside')).toBeVisible()
})

test('tapping the way out walks the gardener out through the door', async () => {
  const walk = vi.fn()
  const off = bridge.on('walk-out', walk)
  render(<OutsideTag />)

  act(() => bridge.emit('door-at', { x: 12, y: 300, angle: 180, clear: VIEW }))
  await userEvent.click(screen.getByRole('button', { name: 'Outside' }))

  expect(walk).toHaveBeenCalledOnce()
  off()
})

test('a press walks him out even when the settling camera slides the tag from under the finger before it lifts', () => {
  const walk = vi.fn()
  const off = bridge.on('walk-out', walk)
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })
  act(() => bridge.emit('door-at', { x: 340, y: 577, angle: null, clear: VIEW }))

  fireEvent.pointerDown(tag)
  act(() => bridge.emit('door-at', { x: 350, y: 643, angle: null, clear: VIEW }))
  fireEvent.pointerUp(tag)
  fireEvent.click(document.body)

  expect(walk).toHaveBeenCalledOnce()
  off()
})

test('the way out walks him out from the keyboard too', async () => {
  const walk = vi.fn()
  const off = bridge.on('walk-out', walk)
  render(<OutsideTag />)
  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null, clear: VIEW }))

  screen.getByRole('button', { name: 'Outside' }).focus()
  await userEvent.keyboard('{Enter}')

  expect(walk).toHaveBeenCalledOnce()
  off()
})

test('with no door to show, the way out hides', () => {
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })
  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null, clear: VIEW }))

  act(() => bridge.emit('door-at', null))

  expect(tag.style.visibility).toBe('hidden')
})

test('with a tall sheet leaving only a strip under the header, the way out hides rather than cover the sheet', () => {
  render(<OutsideTag />)
  const tag = sized(screen.getByRole('button', { name: 'Outside' }))
  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null, clear: { left: 0, top: 0, right: 390, bottom: 600 } }))

  act(() => bridge.emit('door-at', { x: 12, y: 59, angle: -90, clear: { left: 0, top: 58, right: 390, bottom: 70 } }))

  expect(tag.style.visibility).toBe('hidden')
})

test('the way out stays wholly clear of a sheet beside or below it', () => {
  render(<OutsideTag />)
  const tag = sized(screen.getByRole('button', { name: 'Outside' }))

  act(() => bridge.emit('door-at', { x: 790, y: 560, angle: null, clear: { left: 0, top: 72, right: 800, bottom: 580 } }))

  expect(tag.style.visibility).toBe('visible')
  expect(tag.style.transform).toBe('translate3d(733px, 546px, 0px) translate(-50%, -50%)')
})
