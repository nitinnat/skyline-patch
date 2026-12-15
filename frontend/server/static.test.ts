import { mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs'
import { createServer, request, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { brotliCompressSync, brotliDecompressSync, gunzipSync } from 'node:zlib'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { INGRESS_HEADER } from './ingress'
import { precompress } from './precompress.mjs'
import { serve } from './static'

const SECRET = 'test-ingress-secret'
const KEY = 'test-private-key'
const SOURCE = 'test-source-file'
const SHELL = '<!doctype html><title>Garden</title>'
const WORLD = 'export const world = "a garden"\n'.repeat(200)
const quiet = { info: () => {}, warn: () => {} }
const seen: { url?: string; headers: IncomingHttpHeaders; body: string }[] = []
const backend = createServer((incoming, response) => {
  let body = ''
  incoming.on('data', (chunk) => (body += chunk))
  incoming.on('end', () => {
    seen.push({ url: incoming.url, headers: incoming.headers, body })
    response.writeHead(incoming.url === '/api/missing' ? 404 : 200, {
      'set-cookie': ['a=1', 'b=2'],
      'cache-control': 'private, no-store',
      ...(incoming.url === '/media/own-headers.jpg' && {
        'X-Content-Type-Options': 'nosniff',
        'Cross-Origin-Resource-Policy': 'same-site',
      }),
    })
    response.end('{"from":"backend"}')
  })
})
let server: ReturnType<typeof serve>
let laptopPort: number
let networkPort: number

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })

// The container's layout: the build in one folder, with the secrets and a source tree beside it.
beforeAll(async () => {
  const home = mkdtempSync(`${tmpdir()}/static-`)
  for (const dir of ['dist/assets', 'dist/models', 'dist/.hidden', 'secrets', 'src']) {
    mkdirSync(`${home}/${dir}`, { recursive: true })
  }
  writeFileSync(`${home}/dist/index.html`, SHELL)
  writeFileSync(`${home}/dist/assets/app-abc123.js`, 'console.log("app")')
  writeFileSync(`${home}/dist/assets/world-def456.js`, WORLD)
  // Listed before its file where a folder lists in the order of creation, and after it where it lists in reverse.
  writeFileSync(`${home}/dist/assets/early-0f1e2d.js.br`, '')
  writeFileSync(`${home}/dist/assets/early-0f1e2d.js`, WORLD)
  writeFileSync(`${home}/dist/assets/edited-a9b8c7.js`, WORLD)
  writeFileSync(`${home}/dist/models/hero.bin`, WORLD)
  writeFileSync(`${home}/dist/assets/serif-0a1b2c.woff2`, WORLD)
  writeFileSync(`${home}/dist/models/a fern.glb`, 'glb')
  writeFileSync(`${home}/dist/.env`, SECRET)
  writeFileSync(`${home}/dist/.hidden/notes.txt`, SECRET)
  writeFileSync(`${home}/dist/assets/._app-abc123.js`, SECRET)
  writeFileSync(`${home}/secrets/ingress-secret`, `${SECRET}\n`)
  writeFileSync(`${home}/secrets/server.key`, KEY)
  writeFileSync(`${home}/src/main.tsx`, SOURCE)
  symlinkSync(`${home}/secrets/server.key`, `${home}/dist/linked.key`)
  symlinkSync(`${home}/secrets`, `${home}/dist/linked`)
  precompress(`${home}/dist`)
  // A copy left from before its file was last written: made from other bytes, and older than the file.
  writeFileSync(`${home}/dist/assets/edited-a9b8c7.js.br`, brotliCompressSync('export const world = "before"'))
  utimesSync(`${home}/dist/assets/edited-a9b8c7.js.br`, 1, 1)
  await new Promise<void>((resolve) => backend.listen(0, '127.0.0.1', resolve))
  laptopPort = await freePort()
  networkPort = await freePort()
  server = serve({
    root: `${home}/dist`,
    dir: `${home}/secrets`,
    backend: `http://127.0.0.1:${(backend.address() as AddressInfo).port}`,
    laptopPort,
    networkPort,
    host: '127.0.0.1',
    plainNetwork: true,
    log: quiet,
  })
  await server.listening
})

afterAll(async () => {
  await server.close()
  backend.close()
})

interface Sent {
  method?: string
  headers?: Record<string, string>
  body?: string
}

// node:http sends the path as written, so dot segments and encodings reach the server untouched.
function send(port: number, path: string, { method = 'GET', headers, body }: Sent = {}) {
  return new Promise<{ status: number; headers: IncomingHttpHeaders; bytes: Buffer; body: string }>((resolve, reject) => {
    const outgoing = request({ port, host: '127.0.0.1', path, method, headers })
    outgoing.on('response', (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk) => chunks.push(chunk))
      response.on('end', () => {
        const bytes = Buffer.concat(chunks)
        resolve({ status: response.statusCode ?? 0, headers: response.headers, bytes, body: bytes.toString() })
      })
    })
    outgoing.on('error', reject)
    outgoing.end(body)
  })
}

test('serves the build with its type, and hashed assets as immutable', async () => {
  const shell = await send(networkPort, '/')
  const script = await send(networkPort, '/assets/app-abc123.js?v=1')
  const model = await send(networkPort, '/models/a%20fern.glb')

  expect(shell).toMatchObject({ status: 200, body: SHELL })
  expect(shell.headers).toMatchObject({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-cache',
    'x-content-type-options': 'nosniff',
  })
  expect(script).toMatchObject({ status: 200, body: 'console.log("app")' })
  expect(script.headers).toMatchObject({
    'content-type': 'text/javascript; charset=utf-8',
    'cache-control': 'public, max-age=31536000, immutable',
  })
  expect(model).toMatchObject({ status: 200, body: 'glb' })
  expect(model.headers['content-type']).toBe('model/gltf-binary')
})

test('a page route gets the app shell, and a missing file does not', async () => {
  expect(await send(laptopPort, '/farm/shed?tab=1')).toMatchObject({ status: 200, body: SHELL })
  expect(await send(laptopPort, '/assets/gone.js')).toMatchObject({ status: 404 })
})

test('an unchanged file is not sent again', async () => {
  const first = await send(networkPort, '/index.html')
  const again = await send(networkPort, '/index.html', { headers: { 'if-none-match': String(first.headers.etag) } })
  const head = await send(networkPort, '/index.html', { method: 'HEAD' })

  expect(again).toMatchObject({ status: 304, body: '' })
  expect(head).toMatchObject({ status: 200, body: '' })
  expect(head.headers['content-length']).toBe(String(SHELL.length))
})

const compressed = ['/assets/world-def456.js', '/assets/early-0f1e2d.js']

test.each(compressed)('a browser that accepts a compressed copy gets it, and any other gets the file (%s)', async (path) => {
  const brotli = await send(networkPort, path, { headers: { 'accept-encoding': 'br, gzip' } })
  const gzip = await send(networkPort, path, { headers: { 'accept-encoding': 'gzip, deflate, br;q=0' } })
  const plain = await send(networkPort, path)

  expect(brotliDecompressSync(brotli.bytes).toString()).toBe(WORLD)
  expect(brotli.bytes.length).toBeLessThan(WORLD.length / 10)
  expect(brotli.headers).toMatchObject({
    'content-encoding': 'br',
    'content-length': String(brotli.bytes.length),
    'content-type': 'text/javascript; charset=utf-8',
    'cache-control': 'public, max-age=31536000, immutable',
    vary: 'accept-encoding',
  })
  expect(gunzipSync(gzip.bytes).toString()).toBe(WORLD)
  expect(gzip.headers).toMatchObject({ 'content-encoding': 'gzip', vary: 'accept-encoding' })
  expect(plain.body).toBe(WORLD)
  expect(plain.headers).toMatchObject({ 'content-length': String(WORLD.length), vary: 'accept-encoding' })
  expect(plain.headers).not.toHaveProperty('content-encoding')
  expect(new Set([brotli.headers.etag, gzip.headers.etag, plain.headers.etag]).size).toBe(3)
})

test('an unchanged compressed copy is not sent again, and its tag does not match the file', async () => {
  const path = '/assets/world-def456.js'
  const accept = { 'accept-encoding': 'br' }
  const first = await send(networkPort, path, { headers: accept })
  const tagged = { 'if-none-match': String(first.headers.etag) }
  const again = await send(networkPort, path, { headers: { ...accept, ...tagged } })
  const head = await send(networkPort, path, { method: 'HEAD', headers: accept })

  expect(again).toMatchObject({ status: 304, body: '' })
  expect(again.headers).toMatchObject({ etag: first.headers.etag, vary: 'accept-encoding' })
  expect(head.headers).toMatchObject({ 'content-encoding': 'br', 'content-length': first.headers['content-length'] })
  expect(await send(networkPort, path, { headers: tagged })).toMatchObject({ status: 200, body: WORLD })
})

test('a font is sent as it is, and a compressed copy has no address of its own', async () => {
  const font = await send(networkPort, '/assets/serif-0a1b2c.woff2', { headers: { 'accept-encoding': 'br, gzip' } })

  expect(font).toMatchObject({ status: 200, body: WORLD })
  expect(font.headers).not.toHaveProperty('content-encoding')
  expect(font.headers).not.toHaveProperty('vary')
  for (const path of compressed) {
    for (const suffix of ['.br', '.gz']) expect(await send(networkPort, path + suffix)).toMatchObject({ status: 404 })
  }
})

test('a model has a brotli copy only, so a browser without brotli gets the file', async () => {
  const brotli = await send(networkPort, '/models/hero.bin', { headers: { 'accept-encoding': 'gzip, br' } })
  const gzip = await send(networkPort, '/models/hero.bin', { headers: { 'accept-encoding': 'gzip, deflate' } })

  expect(brotliDecompressSync(brotli.bytes).toString()).toBe(WORLD)
  expect(brotli.headers).toMatchObject({ 'content-encoding': 'br', 'cache-control': 'no-cache', vary: 'accept-encoding' })
  expect(gzip.body).toBe(WORLD)
  expect(gzip.headers).toMatchObject({ vary: 'accept-encoding' })
  expect(gzip.headers).not.toHaveProperty('content-encoding')
  expect(await send(networkPort, '/models/hero.bin.gz')).toMatchObject({ status: 404 })
})

test('a copy older than its file is never sent, as the file or at its own address', async () => {
  const edited = await send(networkPort, '/assets/edited-a9b8c7.js', { headers: { 'accept-encoding': 'br' } })
  const gzip = await send(networkPort, '/assets/edited-a9b8c7.js', { headers: { 'accept-encoding': 'gzip' } })

  expect(edited).toMatchObject({ status: 200, body: WORLD })
  expect(edited.headers).not.toHaveProperty('content-encoding')
  expect(gunzipSync(gzip.bytes).toString()).toBe(WORLD)
  expect(await send(networkPort, '/assets/edited-a9b8c7.js.br')).toMatchObject({ status: 404 })
})

const GUARDED = {
  'content-security-policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; " +
    "img-src 'self' data: blob:; connect-src 'self' data: blob:; worker-src 'self' blob:; font-src 'self'; " +
    "object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
  'permissions-policy':
    'geolocation=(self), autoplay=(self), camera=(), microphone=(), display-capture=(), ' +
    'payment=(), usb=(), serial=(), hid=(), bluetooth=(), midi=(), accelerometer=(), gyroscope=(), ' +
    'magnetometer=(), browsing-topics=()',
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
}

test('every page and asset carries the content policy and its companions, on the laptop as on the network', async () => {
  for (const port of [laptopPort, networkPort]) {
    for (const path of ['/', '/farm', '/assets/world-def456.js', '/models/hero.bin']) {
      expect((await send(port, path)).headers).toMatchObject(GUARDED)
    }
    const shell = await send(port, '/')
    const unchanged = await send(port, '/', { headers: { 'if-none-match': String(shell.headers.etag) } })

    expect(unchanged).toMatchObject({ status: 304, headers: GUARDED })
  }
})

test('an answer that refuses a request carries them too', async () => {
  for (const port of [laptopPort, networkPort]) {
    expect(await send(port, '/%')).toMatchObject({ status: 400, headers: GUARDED })
    expect(await send(port, '/assets/gone.js')).toMatchObject({ status: 404, headers: GUARDED })
    expect(await send(port, '/', { method: 'POST' })).toMatchObject({ status: 405, headers: GUARDED })
  }
})

test('a proxied answer gains nosniff and same-origin reads, and keeps what the backend set', async () => {
  for (const port of [laptopPort, networkPort]) {
    const health = await send(port, '/api/health')
    const photo = await send(port, '/media/own-headers.jpg')

    expect(health.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-origin',
    })
    expect(health.headers).not.toHaveProperty('content-security-policy')
    expect(photo.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'cross-origin-resource-policy': 'same-site',
    })
  }
})

test.each(['POST', 'PUT', 'PATCH', 'DELETE'])('the build is read-only (%s)', async (method) => {
  expect(await send(networkPort, '/index.html', { method, body: 'x' })).toMatchObject({ status: 405 })
})

const outside = [
  '/../secrets/server.key',
  '/../secrets/ingress-secret',
  '/../src/main.tsx',
  '/assets/../../secrets/server.key',
  '/assets/../../src/main.tsx',
  '/%2e%2e/secrets/server.key',
  '/%2e%2e%2fsecrets%2fserver.key',
  '/..%2fsecrets%2fingress-secret',
  '/%252e%252e/secrets/server.key',
  '/..\\secrets\\server.key',
  '/..%5csecrets%5cserver.key',
  '//secrets/server.key',
  '/secrets/server.key',
  '/secrets/ingress-secret',
  '/src/main.tsx',
  '/linked.key',
  '/linked/server.key',
  '/linked/ingress-secret',
  '/.env',
  '/.hidden/notes.txt',
  '/assets/._app-abc123.js',
  '/assets/%2e_app-abc123.js',
  '/index.html%00.key',
  '/%',
  '/%c0%ae%c0%ae/secrets/server.key',
  '/assets',
  '/assets/',
]

test.each(outside)('nothing but the build is ever sent (%s)', async (path) => {
  for (const port of [laptopPort, networkPort]) {
    const answer = await send(port, path)

    expect([200, 400, 404]).toContain(answer.status)
    expect(answer.body === SHELL || answer.status !== 200).toBe(true)
    for (const leak of [SECRET, KEY, SOURCE]) expect(answer.body + JSON.stringify(answer.headers)).not.toContain(leak)
  }
})

const forged: Record<string, string>[] = [{}, { [INGRESS_HEADER]: `local ${SECRET}` }, { [INGRESS_HEADER]: 'local' }]

test.each(forged)('the backend sees "lan" for the network listener whatever was sent (%o)', async (headers) => {
  seen.length = 0

  await send(networkPort, '/api/garden', { headers })
  await send(networkPort, '/media/photo.jpg', { headers })

  expect(seen.map((received) => received.headers[INGRESS_HEADER])).toEqual(['lan', 'lan'])
})

test.each(forged)('the backend sees the secret for the laptop listener whatever was sent (%o)', async (headers) => {
  seen.length = 0

  await send(laptopPort, '/api/garden', { headers })

  expect(seen.map((received) => received.headers[INGRESS_HEADER])).toEqual([`local ${SECRET}`])
})

// The backend gives laptop rights to the stamp together with the laptop's cookie, and to neither alone
// (backend/tests/test_laptop.py). This server supplies the stamp, so it must never supply the cookie.
const cookies = [undefined, 'garden_laptop=abc', 'garden_device=abc; garden_laptop=def']

test.each(cookies)('the laptop listener stamps a request and leaves its cookies as they were sent (%s)', async (cookie) => {
  seen.length = 0

  await send(laptopPort, '/api/pairing/codes', { method: 'POST', headers: cookie ? { cookie } : {} })
  await send(networkPort, '/api/pairing/codes', { method: 'POST', headers: cookie ? { cookie } : {} })

  expect(seen.map(({ headers }) => [headers[INGRESS_HEADER], headers.cookie])).toEqual([
    [`local ${SECRET}`, cookie],
    ['lan', cookie],
  ])
})

test('a proxied request keeps its host, path, query and body, and the answer comes back whole', async () => {
  seen.length = 0

  const answer = await send(networkPort, '/api/pots/3?full=1', {
    method: 'POST',
    headers: { host: 'my-laptop.local:5181', 'content-type': 'application/json', cookie: 'garden_device=abc' },
    body: '{"name":"fern"}',
  })
  const missing = await send(networkPort, '/api/missing')

  expect(seen[0]).toMatchObject({ url: '/api/pots/3?full=1', body: '{"name":"fern"}' })
  expect(seen[0].headers).toMatchObject({
    host: 'my-laptop.local:5181',
    cookie: 'garden_device=abc',
    'content-type': 'application/json',
  })
  expect(answer).toMatchObject({ status: 200, body: '{"from":"backend"}' })
  expect(answer.headers).toMatchObject({ 'set-cookie': ['a=1', 'b=2'], 'cache-control': 'private, no-store' })
  expect(missing.status).toBe(404)
})

test('a body sent after "Expect: 100-continue" still reaches the backend', async () => {
  seen.length = 0

  const status = await new Promise<number>((resolve, reject) => {
    const outgoing = request({
      port: networkPort,
      host: '127.0.0.1',
      path: '/api/pairing',
      method: 'POST',
      headers: { expect: '100-continue', 'content-type': 'application/json' },
    })
    outgoing.on('continue', () => outgoing.end('{"code":"123456"}'))
    outgoing.on('response', (response) => {
      response.resume()
      response.on('end', () => resolve(response.statusCode ?? 0))
    })
    outgoing.on('error', reject)
  })

  expect(status).toBe(200)
  expect(seen.map((received) => received.body)).toEqual(['{"code":"123456"}'])
})

test('a backend that is down is a 502, logged without the query', async () => {
  const home = mkdtempSync(`${tmpdir()}/static-down-`)
  writeFileSync(`${home}/index.html`, SHELL)
  const port = await freePort()
  const warnings: string[] = []
  const lonely = serve({
    root: home,
    dir: home,
    backend: `http://127.0.0.1:${await freePort()}`,
    laptopPort: port,
    networkPort: await freePort(),
    host: '127.0.0.1',
    plainNetwork: true,
    log: { info: () => {}, warn: (message) => warnings.push(message) },
  })
  await lonely.listening

  const answer = await send(port, '/api/timezone?lat=40.0&lon=-100.0')
  await lonely.close()

  expect(answer).toMatchObject({ status: 502, headers: GUARDED })
  expect(warnings.filter((warning) => warning.includes('GET /api/timezone did not reach the backend'))).toHaveLength(1)
  expect(warnings.join('\n')).not.toMatch(/40\.0|100\.0|lat=|lon=/)
})

test('refuses to start without a build', () => {
  const empty = mkdtempSync(`${tmpdir()}/static-empty-`)

  expect(() =>
    serve({ root: empty, dir: empty, backend: 'http://127.0.0.1:1', laptopPort: 1, networkPort: 2, log: quiet }),
  ).toThrow(/index\.html/)
})
