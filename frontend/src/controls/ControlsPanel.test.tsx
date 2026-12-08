import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, test } from 'vitest'
import { keyBindings } from '.'
import { ControlsPanel } from './ControlsPanel'

afterEach(() => keyBindings.reset())

test('each action shows its keys as keycaps', () => {
  render(<ControlsPanel className="" />)

  expect(screen.getByRole('button', { name: 'Walk up: W, change' })).toHaveTextContent('W')
  expect(screen.getByRole('button', { name: 'Walk up: ↑, change' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Interact: Space, change' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Close: Esc, change' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Add a key for Close' })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Reset to defaults' })).toBeDisabled()
})

test('a click on a keycap waits for a key, which takes its place and is saved', async () => {
  render(<ControlsPanel className="" />)

  await userEvent.click(screen.getByRole('button', { name: 'Interact: E, change' }))
  expect(screen.getByRole('button', { name: 'Press a key for Interact' })).toHaveTextContent('Press a key')
  fireEvent.keyDown(window, { key: 'f' })

  expect(screen.getByRole('button', { name: 'Interact: F, change' })).toBeInTheDocument()
  expect(keyBindings.get().interact).toEqual(['f', ' ', 'Enter'])
  expect(JSON.parse(localStorage.getItem('garden-keys') ?? '{}').interact).toEqual(['f', ' ', 'Enter'])
})

test('a key another action holds is swapped, and the panel says so', async () => {
  render(<ControlsPanel className="" />)

  await userEvent.click(screen.getByRole('button', { name: 'Interact: E, change' }))
  fireEvent.keyDown(window, { key: 'w' })

  expect(screen.getByText('Swapped: Walk up now uses E.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Walk up: E, change' })).toBeInTheDocument()
})

test('Tab and a lone modifier are refused while it waits, and Esc cancels', async () => {
  render(<ControlsPanel className="" />)

  await userEvent.click(screen.getByRole('button', { name: 'Walk up: W, change' }))
  fireEvent.keyDown(window, { key: 'Tab' })
  expect(screen.getByText('Tab moves between buttons, so it stays free.')).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'Shift' })
  expect(screen.getByText("Shift on its own can't be a key.")).toBeInTheDocument()
  fireEvent.keyDown(window, { key: 'Escape' })

  expect(screen.getByRole('button', { name: 'Walk up: W, change' })).toBeInTheDocument()
  expect(keyBindings.get().up).toEqual(['w', 'ArrowUp'])
})

test('a second key for Close can be added, and Reset puts every key back', async () => {
  render(<ControlsPanel className="" />)

  await userEvent.click(screen.getByRole('button', { name: 'Add a key for Close' }))
  fireEvent.keyDown(window, { key: 'q' })
  expect(keyBindings.get().back).toEqual(['Escape', 'q'])

  await userEvent.click(screen.getByRole('button', { name: 'Reset to defaults' }))
  expect(keyBindings.get().back).toEqual(['Escape'])
  expect(screen.getByText('Keys are back to their defaults.')).toBeInTheDocument()
})
