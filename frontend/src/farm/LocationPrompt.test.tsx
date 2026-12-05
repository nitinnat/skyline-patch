import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { expect, test } from 'vitest'
import { LocationPrompt } from './LocationPrompt'

const PROMPT = "Set your garden's location so the weather and seasons match your balconies"

function renderPrompt(latitude: number, longitude: number) {
  function Setup() {
    const { state } = useLocation()
    return <p>Setup opened with {JSON.stringify(state)}</p>
  }
  render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route path="/" element={<LocationPrompt latitude={latitude} longitude={longitude} />} />
        <Route path="/setup" element={<Setup />} />
      </Routes>
    </MemoryRouter>,
  )
  return userEvent.setup()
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
  const user = renderPrompt(40, -100)
  await user.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(screen.queryByText(PROMPT)).not.toBeInTheDocument()
})

test('its button opens Setup with the location editor asked for', async () => {
  const user = renderPrompt(40, -100)
  await user.click(screen.getByRole('button', { name: 'Set location' }))
  expect(screen.getByText('Setup opened with {"locate":true}')).toBeInTheDocument()
})
