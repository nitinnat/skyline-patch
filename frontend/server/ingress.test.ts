import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, request, type IncomingHttpHeaders } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { createServer as createVite, type ViteDevServer } from 'vite'
import { afterAll, beforeAll, expect, test } from 'vitest'
import { follow, INGRESS_HEADER, ingress } from './ingress'

const SECRET = 'test-secret'
const seen: IncomingHttpHeaders[] = []
const backend = createServer((incoming, response) => {
  incoming.resume()
  incoming.on('end', () => {
    seen.push(incoming.headers)
    response.end('{}')
  })
})
let vite: ViteDevServer
let laptopPort: number
let networkPort: number

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as AddressInfo
      probe.close(() => resolve(port))
    })
  })

beforeAll(async () => {
  const dir = mkdtempSync(`${tmpdir()}/ingress-`)
  writeFileSync(`${dir}/ingress-secret`, `${SECRET}\n`)
  await new Promise<void>((resolve) => backend.listen(0, '127.0.0.1', resolve))
  const target = `http://127.0.0.1:${(backend.address() as AddressInfo).port}`
  laptopPort = await freePort()
  networkPort = await freePort()
  vite = await createVite({
    configFile: false,
    logLevel: 'silent',
    plugins: [ingress({ laptopPort, networkPort, dir, plainNetwork: true })],
    server: { port: laptopPort, strictPort: true, host: '127.0.0.1', proxy: { '/api': { target } } },
  })
  await vite.listen()
  await new Promise((resolve) => setTimeout(resolve, 100))
})

afterAll(async () => {
  await vite.close()
  backend.close()
})

function send(port: number, headers: Record<string, string>, body?: string) {
  return new Promise<number>((resolve, reject) => {
    const outgoing = request({ port, host: '127.0.0.1', path: '/api/garden', method: body ? 'POST' : 'GET', headers })
    outgoing.on('continue', () => outgoing.end(body))
    outgoing.on('response', (response) => {
      response.resume()
      response.on('end', () => resolve(response.statusCode ?? 0))
    })
    outgoing.on('error', reject)
    if (!headers.expect) outgoing.end(body)
  })
}

const forged: Record<string, string>[] = [
  {},
  { [INGRESS_HEADER]: `local ${SECRET}` },
  { [INGRESS_HEADER]: 'local' },
  { [INGRESS_HEADER]: `local ${SECRET}`, expect: '100-continue', 'content-type': 'application/json' },
]

test.each(forged)('a request through the network listener is always "lan" (%o)', async (headers) => {
  seen.length = 0

  await send(networkPort, headers, 'expect' in headers ? '{"code":"123456"}' : undefined)

  expect(seen.map((received) => received[INGRESS_HEADER])).toEqual(['lan'])
})

test.each(forged)('a request through the laptop listener carries the secret whatever it sent (%o)', async (headers) => {
  seen.length = 0

  await send(laptopPort, headers, 'expect' in headers ? '{"code":"123456"}' : undefined)

  expect(seen.map((received) => received[INGRESS_HEADER])).toEqual([`local ${SECRET}`])
})

// The backend gives laptop rights to the stamp together with the laptop's cookie, and to neither alone
// (backend/tests/test_laptop.py). The dev server supplies the stamp, so it must never supply the cookie.
const sentCookies: Record<string, string>[] = [{}, { cookie: 'garden_laptop=abc' }]

test.each(sentCookies)('the laptop listener leaves cookies as they were sent (%o)', async (headers) => {
  seen.length = 0

  await send(laptopPort, headers)

  expect(seen.map((received) => [received[INGRESS_HEADER], received.cookie])).toEqual([[`local ${SECRET}`, headers.cookie]])
})

test('a running server notices when the backend publishes a renewed certificate', async () => {
  const dir = mkdtempSync(`${tmpdir()}/renew-`)
  writeFileSync(`${dir}/server.crt`, 'old')
  const changes: string[] = []
  const stop = follow(`${dir}/server.crt`, () => changes.push(readFileSync(`${dir}/server.crt`, 'utf8')), 20)

  await new Promise((resolve) => setTimeout(resolve, 100))
  writeFileSync(`${dir}/server.crt`, 'renewed')
  await new Promise((resolve) => setTimeout(resolve, 300))
  stop()

  expect(changes).toEqual(['renewed'])
})
