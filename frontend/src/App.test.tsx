import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { expect, test } from 'vitest'
import App from './App'

test('shows the Garden, Farm and Setup nav links', () => {
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )

  expect(screen.getByRole('link', { name: 'Garden' })).toHaveAttribute('href', '/')
  expect(screen.getByRole('link', { name: 'Farm' })).toHaveAttribute('href', '/farm')
  expect(screen.getByRole('link', { name: 'Setup' })).toHaveAttribute('href', '/setup')
})
