import { http, HttpResponse } from 'msw'
import { afterEach, expect, test } from 'vitest'
import { server } from '../test/handlers'
import { api } from './client'
import { privateUrl } from './laptop'

afterEach(() => window.localStorage.clear())

const asked = (answer: object) => server.use(http.get('/api/pairing', () => HttpResponse.json(answer)))

test('a private URL is left alone until the laptop is handed a pass, and then carries it', async () => {
  asked({ access: 'paired', on_laptop: false })
  await api.getAccess()
  expect(privateUrl('/media/a.jpg')).toBe('/media/a.jpg')

  asked({ access: 'local', on_laptop: true, read_pass: '99.abc' })
  await api.getAccess()
  expect(privateUrl('/media/a.jpg')).toBe('/media/a.jpg?pass=99.abc')
  expect(privateUrl('/media/a.jpg?thumb=1')).toBe('/media/a.jpg?thumb=1&pass=99.abc')

  asked({ access: 'none', on_laptop: true })
  await api.getAccess()
  expect(privateUrl('/media/a.jpg')).toBe('/media/a.jpg')
})

test("the laptop's key is sent with every request once the link gave it, and never before", async () => {
  const keys: (string | null)[] = []
  server.use(
    http.all('/api/*', ({ request }) => {
      keys.push(request.headers.get('X-Garden-Laptop'))
      return HttpResponse.json({ access: 'local', key: 'the-key' }, { status: 201 })
    }),
  )

  await api.getAccess()
  await api.openOnLaptop('t'.repeat(43))
  await api.getAccess()
  await api.newPairingCode()

  expect(keys).toEqual([null, null, 'the-key', 'the-key'])
  expect(window.localStorage.getItem('garden.laptop-key')).toBe('the-key')
})
