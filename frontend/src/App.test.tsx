import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter, useLocation } from 'react-router'
import { expect, test, vi } from 'vitest'
import App from './App'
import { useGarden } from './api/queries'
import { demoFarm, demoGarden, demoToday, server } from './test/handlers'

vi.mock('./farm/FarmScene3D', () => ({ startFarm: () => () => {} }))
vi.mock('./world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))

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

test('the farm is home, its dock links to Setup, and Setup links back to the garden', async () => {
  renderApp()

  expect(await screen.findByRole('link', { name: 'Setup' })).toHaveAttribute('href', '/setup')
  await userEvent.click(screen.getByRole('link', { name: 'Setup' }))

  expect(await screen.findByRole('link', { name: 'Garden' })).toHaveAttribute('href', '/')
  expect(screen.getByTestId('path')).toHaveTextContent('/setup')
})

test.each(['/farm', '/garden'])('the old %s route goes to the farm', async (path) => {
  renderApp(path)

  await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent(/^\/$/))
})

test('shows Loading, then the garden name', async () => {
  renderApp()

  expect(screen.getByText('Loading...')).toBeInTheDocument()
  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  await waitFor(() => expect(screen.queryByText('Loading...')).not.toBeInTheDocument())
  expect(screen.getByTestId('path')).toHaveTextContent('/')
})

test('shows the coin count from the farm', async () => {
  server.use(http.get('/api/farm', () => HttpResponse.json({ ...demoFarm, coins: 77 })))
  renderApp()

  expect(await screen.findByText('77 coins')).toBeInTheDocument()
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
  renderApp('/setup')

  expect(await screen.findByText('The garden is napping.')).toBeInTheDocument()
  expect(screen.getByTestId('path')).toHaveTextContent('/setup')

  server.resetHandlers()
  await userEvent.click(screen.getByRole('button', { name: 'Try again' }))

  expect(await screen.findByRole('heading', { level: 2, name: demoGarden.name })).toBeInTheDocument()
  expect(screen.getByTestId('path')).toHaveTextContent('/setup')
})

test('says the garden could not be reached when the request never arrives', async () => {
  server.use(http.get('/api/garden', () => HttpResponse.error()))
  renderApp('/farm')

  expect(await screen.findByText('Could not reach the garden. Check your connection.')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  expect(screen.getByTestId('path')).toHaveTextContent('/farm')
})

test('a garden refetch that fails keeps the farm on screen', async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()

  server.use(http.get('/api/garden', () => HttpResponse.json({ detail: 'Asleep.' }, { status: 500 })))
  await act(() => client.refetchQueries({ queryKey: ['garden'] }))

  expect(screen.getByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  expect(screen.queryByText('Asleep.')).not.toBeInTheDocument()
})
