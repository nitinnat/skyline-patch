import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { expect, test, vi } from 'vitest'
import type { Access } from '../api/types'
import App from '../App'
import { demoCode, demoGarden, server } from '../test/handlers'

vi.mock('../farm/FarmScene3D', () => ({ startFarm: () => () => {} }))
vi.mock('../setup/HeroPreview', () => ({ HeroPreview: () => null }))

const client = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

function renderApp(path = '/', queries = client()) {
  render(
    <QueryClientProvider client={queries}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return userEvent.setup()
}

function serveAccess(initial: Access) {
  const state = { access: initial }
  server.use(http.get('/api/pairing', () => HttpResponse.json({ access: state.access })))
  return state
}

function held() {
  let release = () => {}
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  return { gate, release }
}

const unpaired = () => HttpResponse.json({ detail: 'Pair this device first.' }, { status: 401 })

test('an unpaired phone gets the pairing screen and, once the code is right, the garden', async () => {
  const state = serveAccess('none')
  const sent: unknown[] = []
  server.use(
    http.get('/api/garden', () => (state.access === 'none' ? unpaired() : HttpResponse.json(demoGarden))),
    http.post('/api/pairing', async ({ request }) => {
      sent.push(await request.json())
      state.access = 'paired'
      return HttpResponse.json({ access: 'paired' }, { status: 201 })
    }),
  )
  const user = renderApp()

  const form = await screen.findByRole('form', { name: 'Pair this device' })
  const pair = within(form).getByRole('button', { name: 'Pair' })
  await user.type(within(form).getByLabelText('Code'), '48 29a13')
  expect(within(form).getByLabelText('Code')).toHaveValue('482913')
  await user.click(pair)

  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  expect(sent).toEqual([{ code: '482913' }])
})

test('a wrong code says so and the screen stays', async () => {
  serveAccess('none')
  server.use(
    http.post('/api/pairing', () =>
      HttpResponse.json({ detail: 'That code is not right, or it has expired.' }, { status: 403 }),
    ),
  )
  const user = renderApp()

  const form = await screen.findByRole('form', { name: 'Pair this device' })
  expect(within(form).getByRole('button', { name: 'Pair' })).toBeDisabled()
  await user.type(within(form).getByLabelText('Code'), '000000')
  await user.click(within(form).getByRole('button', { name: 'Pair' }))

  expect(await within(form).findByRole('alert')).toHaveTextContent('That code is not right, or it has expired.')
  expect(screen.getByRole('form', { name: 'Pair this device' })).toBeInTheDocument()
})

test('a phone removed in Setup goes back to the pairing screen on its next request', async () => {
  const state = serveAccess('paired')
  const queries = client()
  renderApp('/', queries)
  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()

  state.access = 'none'
  server.use(http.get('/api/garden', unpaired), http.get('/api/farm', unpaired), http.get('/api/today', unpaired))
  await queries.refetchQueries({ queryKey: ['farm'] })

  expect(await screen.findByRole('form', { name: 'Pair this device' })).toBeInTheDocument()
})

test('Setup on the laptop pairs a phone with a short-lived code and lists paired devices with Remove', async () => {
  const devices = [{ id: 1, name: 'Safari on iPhone', created_at: '2026-06-10T18:00:00Z', last_seen: '2026-06-15T08:30:00Z' }]
  const removed: string[] = []
  server.use(
    http.get('/api/pairing/devices', () => HttpResponse.json(devices)),
    http.delete('/api/pairing/devices/:id', ({ params }) => {
      removed.push(String(params.id))
      devices.splice(0)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = renderApp('/setup')

  const phones = await screen.findByRole('region', { name: 'Phones' })
  expect(await within(phones).findByRole('img', { name: 'QR code for https://garden-laptop.local:5181' })).toHaveAttribute(
    'src',
    '/api/pairing/phone.svg?challenge=0',
  )
  expect(within(phones).getByRole('link', { name: 'iPhone or iPad profile', hidden: true })).toHaveAttribute(
    'href',
    '/api/pairing/ca.mobileconfig',
  )
  expect(within(phones).getByRole('link', { name: 'Android certificate', hidden: true })).toHaveAttribute(
    'href',
    '/api/pairing/ca.crt',
  )
  const steps = within(phones).getAllByRole('listitem', { hidden: true }).map((item) => item.textContent ?? '')
  const check = steps.findIndex((step) => step.includes('AB:CD'))
  expect(check).toBeGreaterThan(steps.findIndex((step) => step.startsWith('Install')))
  expect(check).toBeLessThan(steps.findIndex((step) => step.includes('Certificate Trust Settings')))
  await user.click(within(phones).getByRole('button', { name: 'Pair a phone' }))
  expect(await within(phones).findByLabelText(`Code ${demoCode.code.split('').join(' ')}`)).toHaveTextContent(
    demoCode.code,
  )
  expect(within(phones).getByText(/^Works for \d+:\d\d$/)).toBeInTheDocument()
  expect(within(phones).getByRole('img', { name: /^QR code/ })).toHaveAttribute('src', '/api/pairing/phone.svg?challenge=1')

  const list = within(phones).getByRole('list', { name: 'Paired devices' })
  expect(within(list).getByText('Safari on iPhone')).toBeInTheDocument()
  await user.click(within(list).getByRole('button', { name: 'Remove Safari on iPhone' }))

  await waitFor(() => expect(within(phones).queryByRole('list', { name: 'Paired devices' })).not.toBeInTheDocument())
  expect(removed).toEqual(['1'])
})

test('a paired phone does not see the pairing controls in Setup', async () => {
  serveAccess('paired')
  renderApp('/setup')

  expect(await screen.findByRole('heading', { name: 'Setup' })).toBeInTheDocument()
  expect(screen.queryByRole('region', { name: 'Phones' })).not.toBeInTheDocument()
})

test('a code goes away when the server says its challenge stopped working, and New code replaces it at once', async () => {
  const left = new Map<string, number | null>()
  let issued = 0
  server.use(
    http.get('/api/pairing/codes/:id', ({ params }) =>
      HttpResponse.json({ expires_in: left.get(String(params.id)) ?? null, code_works: true }),
    ),
    http.post('/api/pairing/codes', () => {
      issued += 1
      left.set(String(issued), 300)
      return HttpResponse.json({ id: issued, code: issued === 1 ? '111111' : '222222', expires_in: 300 }, { status: 201 })
    }),
  )
  const user = renderApp('/setup')
  const phones = await screen.findByRole('region', { name: 'Phones' })
  await user.click(within(phones).getByRole('button', { name: 'Pair a phone' }))
  expect(await within(phones).findByText('111111')).toBeInTheDocument()

  await user.click(within(phones).getByRole('button', { name: 'New code' }))
  expect(await within(phones).findByText('222222')).toBeInTheDocument()

  left.set('2', null)
  expect(await within(phones).findByRole('button', { name: 'Pair a phone' }, { timeout: 4000 })).toBeInTheDocument()
  expect(within(phones).queryByText('222222')).not.toBeInTheDocument()
})

test('a late answer about a replaced challenge never hides the new code', async () => {
  let issued = 0
  const { gate, release } = held()
  server.use(
    http.get('/api/pairing/codes/:id', async ({ params }) => {
      if (params.id === '1') {
        await gate
        return HttpResponse.json({ expires_in: null, code_works: false })
      }
      return HttpResponse.json({ expires_in: 300, code_works: true })
    }),
    http.post('/api/pairing/codes', () => {
      issued += 1
      return HttpResponse.json({ id: issued, code: issued === 1 ? '111111' : '222222', expires_in: 300 }, { status: 201 })
    }),
  )
  const user = renderApp('/setup')
  const phones = await screen.findByRole('region', { name: 'Phones' })
  await user.click(within(phones).getByRole('button', { name: 'Pair a phone' }))
  await within(phones).findByText('111111')
  await user.click(within(phones).getByRole('button', { name: 'New code' }))
  await within(phones).findByText('222222')

  release()
  await new Promise((resolve) => setTimeout(resolve, 2500))

  expect(within(phones).getByText('222222')).toBeInTheDocument()
})

test('a code burned by wrong guesses says so while the QR code still pairs', async () => {
  server.use(http.get('/api/pairing/codes/:id', () => HttpResponse.json({ expires_in: 250, code_works: false })))
  const user = renderApp('/setup')
  const phones = await screen.findByRole('region', { name: 'Phones' })
  await user.click(within(phones).getByRole('button', { name: 'Pair a phone' }))

  expect(await within(phones).findByRole('status')).toHaveTextContent('Too many wrong tries for this code')
  expect(within(phones).getByText(demoCode.code)).toBeInTheDocument()
})

test('the phone never offers the certificate itself, and points to the laptop', async () => {
  serveAccess('none')
  renderApp()

  const form = await screen.findByRole('form', { name: 'Pair this device' })
  expect(within(form).queryByRole('link', { hidden: true })).not.toBeInTheDocument()
  expect(within(form).getByText(/the certificate comes from the laptop/)).toBeInTheDocument()
})

test('a QR code with a pairing token pairs the phone at once and leaves no token in the address', async () => {
  const state = serveAccess('none')
  const sent: unknown[] = []
  server.use(
    http.get('/api/garden', () => (state.access === 'none' ? unpaired() : HttpResponse.json(demoGarden))),
    http.post('/api/pairing', async ({ request }) => {
      sent.push(await request.json())
      state.access = 'paired'
      return HttpResponse.json({ access: 'paired' }, { status: 201 })
    }),
  )
  const token = 'a'.repeat(43)
  window.history.replaceState(null, '', `/#pair=${token}`)
  renderApp()

  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  expect(sent).toEqual([{ token }])
  expect(window.location.hash).toBe('')
})

test('losing access clears everything the device had loaded', async () => {
  const state = serveAccess('paired')
  const queries = client()
  renderApp('/', queries)
  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  expect(queries.getQueryData(['garden'])).toBeDefined()

  state.access = 'none'
  await queries.refetchQueries({ queryKey: ['access'] })

  expect(await screen.findByRole('form', { name: 'Pair this device' })).toBeInTheDocument()
  expect(queries.getQueryCache().getAll().map(({ queryKey }) => queryKey[0])).toEqual(['access'])
})
