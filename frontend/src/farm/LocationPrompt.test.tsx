import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { LocationPrompt } from './LocationPrompt'

const PROMPT = "Set your garden's location so the weather and seasons match your balconies"

function renderPrompt(latitude: number, longitude: number) {
  const onSet = vi.fn()
  render(<LocationPrompt latitude={latitude} longitude={longitude} onSet={onSet} />)
  return { user: userEvent.setup(), onSet }
}

test('shows on the placeholder location', () => {
  renderPrompt(40, -100)
  expect(screen.getByText(PROMPT)).toBeInTheDocument()
})

test('stays hidden once the garden has a real location', () => {
  renderPrompt(12.5, 45.5)
  expect(screen.queryByText(PROMPT)).not.toBeInTheDocument()
})

test('dismissing hides it for this visit', async () => {
  const { user } = renderPrompt(40, -100)
  await user.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByText(PROMPT)).not.toBeInTheDocument()
})

test('its button asks the farm to open the location sheet', async () => {
  const { user, onSet } = renderPrompt(40, -100)
  await user.click(screen.getByRole('button', { name: 'Set location' }))
  expect(onSet).toHaveBeenCalledOnce()
})
