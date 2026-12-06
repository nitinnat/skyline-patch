import { act, render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { demoLand } from '../test/handlers'
import { bridge } from './bridge'
import { LandTags } from './LandTags'

test('a price tag names its plot and sits where the scene puts it, hidden while it is off the canvas', () => {
  render(<LandTags land={demoLand} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 120, y: 80 } }))

  expect(tag.style.transform).toBe('translate3d(120px, 80px, 0px) translate(-50%, -100%)')
  expect(tag.style.visibility).toBe('visible')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: null }))
  expect(tag.style.visibility).toBe('hidden')
})

test('a tag ignores the scene talking about another plot', () => {
  render(<LandTags land={demoLand} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('land-at', { key: 'south_orchard', at: { x: 10, y: 10 } }))

  expect(tag.style.visibility).toBe('')
})

test('a tag that would run off the left or right edge is held inside the screen', () => {
  render(<LandTags land={demoLand} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement
  Object.defineProperty(tag, 'offsetWidth', { value: 200 })

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 10, y: 80 } }))
  expect(tag.style.transform).toBe('translate3d(108px, 80px, 0px) translate(-50%, -100%)')

  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 5000, y: 80 } }))
  expect(tag.style.transform).toBe(`translate3d(${window.innerWidth - 108}px, 80px, 0px) translate(-50%, -100%)`)
})

test('a price tag shows the price with a coin', () => {
  render(<LandTags land={demoLand} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement

  expect(tag?.querySelector('svg')).not.toBeNull()
})

test("a price tag is kept off the HUD, the dock and the sheets, the cover the page reports", () => {
  render(<LandTags land={demoLand} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('set-view-inset', { left: 0, right: 0, top: 100, bottom: 200 }))
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 120, y: 90 } }))
  expect(tag.style.visibility).toBe('hidden')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 120, y: 300 } }))
  expect(tag.style.visibility).toBe('visible')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 120, y: window.innerHeight - 150 } }))
  expect(tag.style.visibility).toBe('hidden')
})

test("a price tag is kept off a building's door", () => {
  render(<LandTags land={demoLand} />)
  const tag = screen.getByText('East Meadow · Level 5').parentElement as HTMLElement

  act(() => bridge.emit('doors-at', [{ x: 400, y: 300 }]))
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 430, y: 320 } }))
  expect(tag.style.visibility).toBe('hidden')
  act(() => bridge.emit('land-at', { key: 'east_meadow', at: { x: 700, y: 320 } }))
  expect(tag.style.visibility).toBe('visible')
})
