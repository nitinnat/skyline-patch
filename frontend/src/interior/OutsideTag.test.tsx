import { act, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { bridge } from '../farm/bridge'
import { OutsideTag } from './OutsideTag'

test('with the door in view the way out is tagged on its doorstep', () => {
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })

  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null }))

  expect(tag.style.visibility).toBe('visible')
  expect(tag.style.transform).toBe('translate3d(200px, 300px, 0px) translate(-50%, -50%)')
  expect(tag.querySelector('span')?.style.rotate).toBe('90deg')
})

test('with the door out of view an arrow at the edge of the view points to it', () => {
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })

  act(() => bridge.emit('door-at', { x: 12, y: 300, angle: 180 }))

  expect(tag.style.visibility).toBe('visible')
  expect(tag.style.transform).toBe('translate3d(12px, 300px, 0px) translate(-50%, -50%)')
  expect(tag.querySelector('span')?.style.rotate).toBe('180deg')
})

test('the arrow at the edge shows only its icon, and the doorstep tag brings its words back', () => {
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })

  act(() => bridge.emit('door-at', { x: 12, y: 300, angle: 180 }))
  expect(tag).toHaveAttribute('data-away')
  expect(screen.getByText('Outside')).not.toBeVisible()

  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null }))
  expect(tag).not.toHaveAttribute('data-away')
  expect(screen.getByText('Outside')).toBeVisible()
})

test('tapping the way out walks the gardener out through the door', async () => {
  const walk = vi.fn()
  const off = bridge.on('walk-out', walk)
  render(<OutsideTag />)

  act(() => bridge.emit('door-at', { x: 12, y: 300, angle: 180 }))
  await userEvent.click(screen.getByRole('button', { name: 'Outside' }))

  expect(walk).toHaveBeenCalledOnce()
  off()
})

test('a press walks him out even when the settling camera slides the tag from under the finger before it lifts', () => {
  const walk = vi.fn()
  const off = bridge.on('walk-out', walk)
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })
  act(() => bridge.emit('door-at', { x: 340, y: 577, angle: null }))

  fireEvent.pointerDown(tag)
  act(() => bridge.emit('door-at', { x: 350, y: 643, angle: null }))
  fireEvent.pointerUp(tag)
  fireEvent.click(document.body)

  expect(walk).toHaveBeenCalledOnce()
  off()
})

test('the way out walks him out from the keyboard too', async () => {
  const walk = vi.fn()
  const off = bridge.on('walk-out', walk)
  render(<OutsideTag />)
  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null }))

  screen.getByRole('button', { name: 'Outside' }).focus()
  await userEvent.keyboard('{Enter}')

  expect(walk).toHaveBeenCalledOnce()
  off()
})

test('with no door to show, the way out hides', () => {
  render(<OutsideTag />)
  const tag = screen.getByRole('button', { name: 'Outside' })
  act(() => bridge.emit('door-at', { x: 200, y: 300, angle: null }))

  act(() => bridge.emit('door-at', null))

  expect(tag.style.visibility).toBe('hidden')
})
