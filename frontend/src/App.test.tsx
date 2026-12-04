import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, useLocation } from 'react-router'
import { expect, test, vi } from 'vitest'
import App from './App'
import { useGarden } from './api/queries'
import { demoGarden, demoToday, server } from './test/handlers'

vi.mock('./farm/game', () => ({ startGame: () => () => {} }))

function Path() {
  return <output data-testid="path">{useLocation().pathname}</output>
}

function renderApp(path = '/') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Path />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const noGarden = http.get('/api/garden', () => HttpResponse.json({ detail: 'No garden yet.' }, { status: 404 }))

test('shows the Garden, Farm and Setup nav links', async () => {
  renderApp()

  expect(await screen.findByRole('link', { name: 'Garden' })).toHaveAttribute('href', '/')
  expect(screen.getByRole('link', { name: 'Farm' })).toHaveAttribute('href', '/farm')
  expect(screen.getByRole('link', { name: 'Setup' })).toHaveAttribute('href', '/setup')
})

test('shows Loading, then the garden name', async () => {
  renderApp('/farm')

  expect(screen.getByText('Loading...')).toBeInTheDocument()
  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByText('Loading...')).not.toBeInTheDocument())
  expect(screen.getByTestId('path')).toHaveTextContent('/farm')
})

test('shows the coin count from today', async () => {
  server.use(
    http.get('/api/today', () => HttpResponse.json({ ...demoToday, garden: { ...demoToday.garden, coins: 77 } })),
  )
  renderApp()

  expect(await screen.findByText('77')).toBeInTheDocument()
  expect(screen.queryByText(String(demoGarden.coins))).not.toBeInTheDocument()
})

test.each(['/', '/farm', '/nowhere'])('redirects %s to setup when there is no garden', async (path) => {
  const today = vi.fn(() => HttpResponse.json(demoToday))
  server.use(noGarden, http.get('/api/today', today))
  renderApp(path)

  expect(await screen.findByRole('heading', { level: 1, name: 'Garden Game' })).toBeInTheDocument()
  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/setup'))
  expect(screen.queryByText(String(demoToday.garden.coins))).not.toBeInTheDocument()
  expect(today).not.toHaveBeenCalled()
})

test('a screen that reads the garden itself still loads when there is no garden', async () => {
  server.use(noGarden)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  function Reader() {
    return <p>{useGarden().data === null ? 'no garden' : 'waiting'}</p>
  }
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  await screen.findByRole('heading', { level: 1, name: 'Garden Game' })
  render(
    <QueryClientProvider client={client}>
      <Reader />
    </QueryClientProvider>,
  )

  expect(await screen.findByText('no garden')).toBeInTheDocument()
  expect(screen.getByRole('heading', { level: 1, name: 'Garden Game' })).toBeInTheDocument()
})

test('shows the error with Try again instead of redirecting when the garden request fails', async () => {
  server.use(http.get('/api/garden', () => HttpResponse.json({ detail: 'The garden is napping.' }, { status: 500 })))
  renderApp('/farm')

  expect(await screen.findByText('The garden is napping.')).toBeInTheDocument()
  expect(screen.getByTestId('path')).toHaveTextContent('/farm')

  server.resetHandlers()
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  expect(screen.getByTestId('path')).toHaveTextContent('/farm')
})

test('says the garden could not be reached when the request never arrives', async () => {
  server.use(http.get('/api/garden', () => HttpResponse.error()))
  renderApp('/farm')

  expect(await screen.findByText('Could not reach the garden. Check your connection.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  expect(screen.getByTestId('path')).toHaveTextContent('/farm')
})
