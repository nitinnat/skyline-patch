import { render, screen, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { ErrorBoundary } from './ErrorBoundary'

function Broken(): never {
  throw new Error('Unknown plant stage')
}

afterEach(() => vi.restoreAllMocks())

test('a throwing child renders the fallback, and its siblings still render', () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(
    <>
      <ErrorBoundary label="The shop">
        <Broken />
      </ErrorBoundary>
      <ErrorBoundary label="The shed">
        <p>Shed is fine</p>
      </ErrorBoundary>
    </>,
  )

  const fallback = within(screen.getByRole('alert'))
  expect(fallback.getByText('The shop could not load.')).toBeInTheDocument()
  expect(fallback.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
  expect(screen.getByText('Shed is fine')).toBeInTheDocument()
})

test('the caught error is logged with the ERROR_BOUNDARY prefix', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  render(
    <ErrorBoundary label="The shop">
      <Broken />
    </ErrorBoundary>,
  )

  expect(log).toHaveBeenCalledWith('[ERROR_BOUNDARY]', 'The shop', expect.objectContaining({ message: 'Unknown plant stage' }))
})
