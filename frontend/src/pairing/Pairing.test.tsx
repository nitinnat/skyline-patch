import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router'
import { afterEach, expect, test, vi } from 'vitest'
import type { Access } from '../api/types'
import App from '../App'
import { demoCode, demoGarden, server } from '../test/handlers'

vi.mock('../farm/FarmScene3D', () => ({ startFarm: () => () => {} }))
vi.mock('../world/stage', () => ({ createTheatre: () => ({ dispose() {} }) }))
vi.mock('../setup/HeroPreview', () => ({ HeroPreview: () => null }))

afterEach(() => window.localStorage.clear())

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

async function openSetup(user: ReturnType<typeof userEvent.setup>) {
  const phones = await screen.findByRole('region', { name: 'Phones' })
  await user.click(await within(phones).findByRole('button', { name: 'Set up a new phone' }))
  return screen.findByRole('dialog', { name: 'Set up a new phone' })
}

async function openPairStep() {
  const user = renderApp('/setup')
  const sheet = await openSetup(user)
  await user.click(within(sheet).getByRole('button', { name: 'Pair' }))
  return { user, sheet }
}

const iphone = {
  id: 1,
  name: 'Safari on iPhone',
  created_at: '2026-06-10T18:00:00Z',
  last_seen: '2026-06-15T08:30:00Z',
  expired: false,
}

test('Setup on the laptop lists paired devices with Remove and offers to set up a new phone', async () => {
  const devices = [iphone]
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
  expect(await within(phones).findByRole('button', { name: 'Set up a new phone' })).toBeInTheDocument()
  expect(within(phones).queryByRole('img')).not.toBeInTheDocument()
  expect(within(phones).queryByRole('link')).not.toBeInTheDocument()
  const list = await within(phones).findByRole('list', { name: 'Paired devices' })
  await user.click(within(list).getByRole('button', { name: 'Remove Safari on iPhone' }))

  await waitFor(() => expect(within(phones).queryByRole('list', { name: 'Paired devices' })).not.toBeInTheDocument())
  expect(removed).toEqual(['1'])
})

test('a device unseen too long shows as expired on the laptop and can still be removed', async () => {
  const devices = [iphone, { ...iphone, id: 2, name: 'Chrome on Android', expired: true }]
  server.use(
    http.get('/api/pairing/devices', () => HttpResponse.json(devices)),
    http.delete('/api/pairing/devices/2', () => {
      devices.splice(1, 1)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = renderApp('/setup')

  const list = await screen.findByRole('list', { name: 'Paired devices' })
  const [live, expired] = within(list).getAllByRole('listitem')
  expect(within(live).queryByText('Expired')).not.toBeInTheDocument()
  expect(within(expired).getByText('Expired')).toBeInTheDocument()
  await user.click(within(expired).getByRole('button', { name: 'Remove Chrome on Android' }))

  await waitFor(() => expect(within(list).queryByText('Chrome on Android')).not.toBeInTheDocument())
  expect(within(list).getByText('Safari on iPhone')).toBeInTheDocument()
})

test('the laptop walks a new phone through the certificate, the fingerprint and the QR code, a step at a time', async () => {
  const user = renderApp('/setup')
  const sheet = await openSetup(user)
  const current = () => within(sheet).getByRole('button', { current: 'step' })
  const android = () => within(sheet).getByRole('link', { name: /Android certificate/ })

  expect(current()).toHaveTextContent('Certificate')
  expect(within(sheet).getByRole('link', { name: /iPhone or iPad profile/ })).toHaveAttribute(
    'href',
    '/api/pairing/ca.mobileconfig',
  )
  expect(android()).toHaveAttribute('href', '/api/pairing/ca.crt')
  expect(within(sheet).queryByRole('img')).not.toBeInTheDocument()
  await user.click(android())
  expect(within(sheet).getByText(/^Android: open Settings/)).toBeInTheDocument()
  expect(within(sheet).queryByText(/^iPhone: open Settings/)).not.toBeInTheDocument()
  await user.click(within(sheet).getByRole('button', { name: "It's installed" }))

  expect(current()).toHaveTextContent('Check')
  const groups = within(within(sheet).getByRole('list', { name: 'Fingerprint' })).getAllByRole('listitem')
  expect(groups).toHaveLength(16)
  expect(groups[0]).toHaveTextContent('AB CD')
  expect(groups[15]).toHaveTextContent('1C 1D')
  await user.click(within(sheet).getByRole('button', { name: 'They differ' }))
  expect(within(sheet).getByRole('alert')).toHaveTextContent('Stop here and do not trust it')
  await user.click(within(sheet).getByRole('button', { name: 'They match' }))

  expect(current()).toHaveTextContent('Pair')
  expect(await within(sheet).findByLabelText(`Code ${demoCode.code.split('').join(' ')}`)).toHaveTextContent(
    demoCode.code,
  )
  expect(within(sheet).getByText(/^Works for \d+:\d\d/)).toBeInTheDocument()
  expect(within(sheet).getByRole('img', { name: 'QR code for https://garden-laptop.local:5181' })).toHaveAttribute(
    'src',
    '/api/pairing/phone.svg?challenge=1',
  )
  expect(within(sheet).getByText('garden-laptop.local:5181')).toHaveClass('whitespace-nowrap')
  expect(document.querySelector('details, summary')).toBeNull()
})

test('the setup ends by naming the phone that just paired', async () => {
  const devices: (typeof iphone)[] = []
  let used = false
  server.use(
    http.get('/api/pairing/devices', () => HttpResponse.json(devices)),
    http.get('/api/pairing/codes/:id', () =>
      HttpResponse.json(used ? { expires_in: null, code_works: false } : { expires_in: 300, code_works: true }),
    ),
  )
  const { sheet } = await openPairStep()
  await within(sheet).findByText(demoCode.code)

  devices.push({ ...iphone, id: 7, name: 'Chrome on Android' })
  used = true

  expect(await within(sheet).findByText('Chrome on Android is paired', {}, { timeout: 4000 })).toBeInTheDocument()
  expect(within(sheet).getByRole('button', { name: 'Done' })).toBeInTheDocument()
})

test('a paired phone shows only that it is paired and the paired devices', async () => {
  serveAccess('paired')
  server.use(http.get('/api/pairing/devices', () => HttpResponse.json([iphone])))
  renderApp('/setup')

  const phones = await screen.findByRole('region', { name: 'Phones' })
  expect(within(phones).getByText('This phone is paired')).toBeInTheDocument()
  const list = await within(phones).findByRole('list', { name: 'Paired devices' })
  expect(within(list).getByText('Safari on iPhone')).toBeInTheDocument()
  expect(within(phones).queryByRole('button')).not.toBeInTheDocument()
  expect(within(phones).queryByRole('link')).not.toBeInTheDocument()
  expect(within(phones).queryByRole('img')).not.toBeInTheDocument()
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
  const { user, sheet } = await openPairStep()
  expect(await within(sheet).findByText('111111')).toBeInTheDocument()

  await user.click(within(sheet).getByRole('button', { name: 'New code' }))
  expect(await within(sheet).findByText('222222')).toBeInTheDocument()

  left.set('2', null)
  expect(await within(sheet).findByRole('button', { name: 'Show a pairing code' }, { timeout: 4000 })).toBeInTheDocument()
  expect(within(sheet).queryByText('222222')).not.toBeInTheDocument()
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
  const { user, sheet } = await openPairStep()
  await within(sheet).findByText('111111')
  await user.click(within(sheet).getByRole('button', { name: 'New code' }))
  await within(sheet).findByText('222222')

  release()
  await new Promise((resolve) => setTimeout(resolve, 2500))

  expect(within(sheet).getByText('222222')).toBeInTheDocument()
})

test('a code burned by wrong guesses says so while the QR code still pairs', async () => {
  server.use(http.get('/api/pairing/codes/:id', () => HttpResponse.json({ expires_in: 250, code_works: false })))
  const { sheet } = await openPairStep()

  expect(await within(sheet).findByRole('status')).toHaveTextContent('Too many wrong tries for this code')
  expect(within(sheet).getByText(demoCode.code)).toBeInTheDocument()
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

function serveLaptop(initial: Access) {
  const state = { access: initial }
  server.use(
    http.get('/api/pairing', () => HttpResponse.json({ access: state.access, on_laptop: true })),
    http.get('/api/garden', () => (state.access === 'none' ? unpaired() : HttpResponse.json(demoGarden))),
  )
  return state
}

test("the laptop's address alone says how to open the game, and asks for no code", async () => {
  serveLaptop('none')
  renderApp()

  const opening = await screen.findByRole('region', { name: 'Open the game on this laptop' })
  expect(within(opening).getByText('bin/open-game')).toBeInTheDocument()
  expect(within(opening).queryByRole('alert')).not.toBeInTheDocument()
  expect(screen.queryByRole('form', { name: 'Pair this device' })).not.toBeInTheDocument()
  expect(screen.queryByRole('heading', { level: 1, name: demoGarden.name })).not.toBeInTheDocument()
})

test('a link from bin/open-game opens the garden, without the other screen passing by, and leaves no token in the address', async () => {
  const state = serveLaptop('none')
  const sent: unknown[] = []
  const shown: boolean[] = []
  const keys: (string | null)[] = []
  const key = 'k'.repeat(43)
  server.use(
    http.post('/api/pairing/laptop', async ({ request }) => {
      sent.push(await request.json())
      keys.push(request.headers.get('X-Garden-Laptop'))
      state.access = 'local'
      return HttpResponse.json({ access: 'local', key }, { status: 201 })
    }),
    http.get('/api/garden', ({ request }) => {
      keys.push(request.headers.get('X-Garden-Laptop'))
      return HttpResponse.json(demoGarden)
    }),
  )
  const token = 'b'.repeat(43)
  window.history.replaceState(null, '', `/#laptop=${token}`)
  const watching = new MutationObserver(() =>
    shown.push(screen.queryByRole('region', { name: 'Open the game on this laptop' }) !== null),
  )
  watching.observe(document.body, { childList: true, subtree: true })
  renderApp()

  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  watching.disconnect()
  expect(sent).toEqual([{ token }])
  expect(window.location.hash).toBe('')
  expect(shown).not.toContain(true)
  expect(keys[0]).toBeNull()
  expect(new Set(keys.slice(1))).toEqual(new Set([key]))
  expect(window.localStorage.getItem('garden.laptop-key')).toBe(key)
})

test('a link pasted into a tab already showing the game opens the garden and leaves no token', async () => {
  const state = serveLaptop('none')
  const sent: unknown[] = []
  server.use(
    http.post('/api/pairing/laptop', async ({ request }) => {
      sent.push(await request.json())
      state.access = 'local'
      return HttpResponse.json({ access: 'local', key: 'k'.repeat(43) }, { status: 201 })
    }),
  )
  renderApp()
  await screen.findByRole('region', { name: 'Open the game on this laptop' })

  const token = 'd'.repeat(43)
  window.location.hash = `#laptop=${token}`

  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  expect(sent).toEqual([{ token }])
  expect(window.location.hash).toBe('')
})

test('a browser that already has the laptop\'s rights keeps its key when it opens another link', async () => {
  serveLaptop('local')
  window.localStorage.setItem('garden.laptop-key', 'kept')
  server.use(http.post('/api/pairing/laptop', () => HttpResponse.json({ access: 'local' }, { status: 201 })))
  window.history.replaceState(null, '', `/#laptop=${'b'.repeat(43)}`)
  renderApp()

  expect(await screen.findByRole('heading', { level: 1, name: demoGarden.name })).toBeInTheDocument()
  expect(window.localStorage.getItem('garden.laptop-key')).toBe('kept')
})

test("on the laptop the QR code and the certificate downloads carry the page's pass, which no header-less fetch could replace", async () => {
  server.use(http.get('/api/pairing', () => HttpResponse.json({ access: 'local', on_laptop: true, read_pass: '99.abc' })))
  const user = renderApp('/setup')
  const sheet = await openSetup(user)

  expect(within(sheet).getByRole('link', { name: /iPhone or iPad profile/ })).toHaveAttribute(
    'href',
    '/api/pairing/ca.mobileconfig?pass=99.abc',
  )
  await user.click(within(sheet).getByRole('link', { name: /Android certificate/ }))
  expect(within(sheet).getByRole('link', { name: /Android certificate/ })).toHaveAttribute('href', '/api/pairing/ca.crt?pass=99.abc')
})

test('a link that was used or has expired says so, and the address is wiped all the same', async () => {
  serveLaptop('none')
  server.use(
    http.post('/api/pairing/laptop', () =>
      HttpResponse.json({ detail: 'That link has been used or has expired. Run bin/open-game again.' }, { status: 403 }),
    ),
  )
  window.history.replaceState(null, '', `/#laptop=${'c'.repeat(43)}`)
  renderApp()

  const opening = await screen.findByRole('region', { name: 'Open the game on this laptop' })
  expect(within(opening).getByRole('alert')).toHaveTextContent('That link has been used or has expired.')
  expect(window.location.hash).toBe('')
})

test('a fragment that is not a link token is never posted', async () => {
  serveLaptop('none')
  const sent: unknown[] = []
  server.use(http.post('/api/pairing/laptop', () => (sent.push(1), HttpResponse.json({ access: 'local' }, { status: 201 }))))
  window.history.replaceState(null, '', '/#laptop=short')
  renderApp()

  await screen.findByRole('region', { name: 'Open the game on this laptop' })
  expect(sent).toEqual([])
  window.history.replaceState(null, '', '/')
})

test("Setup on the laptop lists the laptop's browsers with Remove", async () => {
  const browsers = [{ ...iphone, name: 'Chrome on Mac' }]
  const removed: string[] = []
  server.use(
    http.get('/api/pairing/browsers', () => HttpResponse.json(browsers)),
    http.delete('/api/pairing/browsers/:id', ({ params }) => {
      removed.push(String(params.id))
      browsers.splice(0)
      return new HttpResponse(null, { status: 204 })
    }),
  )
  const user = renderApp('/setup')

  const list = await screen.findByRole('list', { name: 'Laptop browsers' })
  expect(within(list).getByText(/^Opened /)).toBeInTheDocument()
  await user.click(within(list).getByRole('button', { name: 'Remove Chrome on Mac' }))

  await waitFor(() => expect(screen.queryByRole('list', { name: 'Laptop browsers' })).not.toBeInTheDocument())
  expect(removed).toEqual(['1'])
})
