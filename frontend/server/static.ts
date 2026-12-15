import { createReadStream, readdirSync, statSync } from 'node:fs'
import { createServer, request as forward, STATUS_CODES, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname } from 'node:path'
import { follow, type IngressOptions, type Log, networkServer, readSecret, stamp } from './ingress'
import { ENCODINGS, encodingsFor } from './precompress.mjs'
import { withoutQueries } from './redact'

const PROXIED = ['/api/', '/media/']
const HASHED = '/assets/'
// The game loads nothing from another origin and has no inline script or style. The meshopt decoder compiles
// WebAssembly, and glTF textures, thumbnails, postcards and photo previews are blob: or data: URLs.
const POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "connect-src 'self' data: blob:",
  "worker-src 'self' blob:",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ')
// The place finder asks for the location and the game plays sound; nothing else is granted.
const PERMISSIONS = [
  'geolocation=(self)',
  'autoplay=(self)',
  'camera=()',
  'microphone=()',
  'display-capture=()',
  'payment=()',
  'usb=()',
  'serial=()',
  'hid=()',
  'bluetooth=()',
  'midi=()',
  'accelerometer=()',
  'gyroscope=()',
  'magnetometer=()',
  'browsing-topics=()',
].join(', ')
// On every answer this server writes itself. No page but the game's own may put it in a frame: the laptop listener
// gets no exemption, since a click inside a frame there would act as the owner.
const GUARDS = {
  'content-security-policy': POLICY,
  'permissions-policy': PERMISSIONS,
  'referrer-policy': 'no-referrer',
  'cross-origin-opener-policy': 'same-origin',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'SAMEORIGIN',
}
// Added to a proxied answer where the backend set none, so no other site can read it as a script or an image.
const PROXY_GUARDS = { 'x-content-type-options': 'nosniff', 'cross-origin-resource-policy': 'same-origin' }
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
}

export interface ServeOptions extends IngressOptions {
  // The folder `vite build` wrote. Nothing outside it is served.
  root: string
  backend: string
  host?: string
  log?: Log
}

interface Found {
  file: string
  size: number
  mtimeMs: number
}

interface Variant {
  file: string
  headers: Record<string, string>
}

// One served path: the file as the build wrote it, and its precompressed copies in the order the server prefers.
interface Asset {
  plain: Variant
  copies: (Variant & { coding: string })[]
}

// Every file this server will ever open, listed once at start-up by the path it is served at. A request is looked
// up here and never turned into a file path, so no request can name a file outside the build. Dotfiles and links
// are left out. A precompressed copy is sent in place of its file and has no path of its own; one older than its
// file was made from other bytes and is not sent at all.
function indexBuild(root: string) {
  const files = new Map<string, Found>()
  const walk = (dir: string, path: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const file = `${dir}/${entry.name}`
      const served = `${path}/${entry.name}`
      if (entry.isDirectory()) walk(file, served)
      if (!entry.isFile()) continue
      const { size, mtimeMs } = statSync(file)
      files.set(served, { file, size, mtimeMs })
    }
  }
  walk(root, '')

  const copyOf = (served: string) =>
    ENCODINGS.some(({ suffix, types }) => {
      const original = served.slice(0, -suffix.length)
      return served.endsWith(suffix) && files.has(original) && types.has(extname(original))
    })
  const build = new Map<string, Asset>()
  for (const [served, plain] of files) {
    if (copyOf(served)) continue
    const type = extname(served)
    const encodings = encodingsFor(type)
    const variant = ({ file, size, mtimeMs }: Found, coding?: string) => ({
      file,
      headers: {
        ...GUARDS,
        'content-type': TYPES[type] ?? 'application/octet-stream',
        'cache-control': served.startsWith(HASHED) ? 'public, max-age=31536000, immutable' : 'no-cache',
        ...(encodings.length > 0 && { vary: 'accept-encoding' }),
        ...(coding && { 'content-encoding': coding }),
        'content-length': String(size),
        etag: `"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}${coding ? `-${coding}` : ''}"`,
      },
    })
    const copies = encodings.flatMap(({ coding, suffix }) => {
      const copy = files.get(served + suffix)
      return copy && copy.mtimeMs >= plain.mtimeMs ? [{ coding, ...variant(copy, coding) }] : []
    })
    build.set(served, { plain: variant(plain), copies })
  }
  return build
}

function refuse(response: ServerResponse, status: number) {
  response
    .writeHead(status, { ...GUARDS, 'content-type': 'application/json', 'cache-control': 'no-store' })
    .end(JSON.stringify({ detail: STATUS_CODES[status] }))
}

// The codings an Accept-Encoding header allows; "q=0" refuses one.
function accepted(header = '') {
  return new Set(
    header
      .toLowerCase()
      .split(',')
      .map((part) => part.trim().split(/\s*;\s*/))
      .filter(([, ...params]) => !params.some((param) => /^q=0(\.0*)?$/.test(param)))
      .map(([coding]) => coding),
  )
}

function sendAsset(request: IncomingMessage, response: ServerResponse, asset: Asset) {
  const codings = accepted(request.headers['accept-encoding'])
  const { file, headers } = asset.copies.find(({ coding }) => codings.has(coding)) ?? asset.plain
  if (request.headers['if-none-match'] === headers.etag) {
    const { 'content-length': _length, ...unchanged } = headers
    response.writeHead(304, unchanged).end()
    return
  }
  response.writeHead(200, headers)
  if (request.method === 'HEAD') response.end()
  else createReadStream(file).on('error', () => response.destroy()).pipe(response)
}

// Like Vite's proxy in its object form: the browser's Host header is kept, which the backend checks against its
// allowlist and Origin. The headers object holds one value per name, so a forged ingress header cannot ride along.
function proxy(request: IncomingMessage, response: ServerResponse, backend: URL, log: Log) {
  const { connection: _connection, expect: _expect, ...headers } = request.headers
  const upstream = forward(
    { host: backend.hostname, port: backend.port, method: request.method, path: request.url, headers },
    (answer) => {
      const { connection: _hop, 'keep-alive': _alive, ...answered } = answer.headers
      response.writeHead(answer.statusCode ?? 502, { ...PROXY_GUARDS, ...answered })
      answer.on('error', () => response.destroy()).pipe(response)
    },
  )
  upstream.on('error', (error) => {
    log.warn(`[ingress] ${request.method} ${withoutQueries(request.url ?? '')} did not reach the backend: ${String(error)}`)
    if (response.headersSent) response.destroy()
    else refuse(response, 502)
  })
  response.on('close', () => upstream.destroy())
  request.pipe(upstream)
}

// Serves the built game and nothing else on two listeners, as the Vite plugin does in development: the laptop's
// over HTTP and the home network's over HTTPS, with /api and /media passed to the backend.
export function serve({
  root,
  dir,
  backend,
  laptopPort,
  networkPort,
  host = '0.0.0.0',
  plainNetwork = false,
  log = console,
}: ServeOptions) {
  const build = indexBuild(root)
  const shell = build.get('/index.html')
  if (!shell) throw new Error(`no index.html in ${root}: run vite build first`)
  const target = new URL(backend)
  let secret = readSecret(dir)
  if (secret === undefined) log.warn('[ingress] no laptop secret yet: every request is "lan"')
  const unfollowSecret = follow(`${dir}/ingress-secret`, () => {
    secret = readSecret(dir)
  })

  const handle = (request: IncomingMessage, response: ServerResponse) => {
    stamp(request, laptopPort, secret)
    const path = (request.url ?? '/').split('?', 1)[0]
    if (PROXIED.some((prefix) => path.startsWith(prefix))) return proxy(request, response, target, log)
    if (request.method !== 'GET' && request.method !== 'HEAD') return refuse(response, 405)
    let name: string
    try {
      name = decodeURIComponent(path)
    } catch {
      return refuse(response, 400)
    }
    // A path whose last part has no extension is one of the app's own pages.
    const asset = build.get(name) ?? (name.slice(name.lastIndexOf('/')).includes('.') ? undefined : shell)
    if (asset) sendAsset(request, response, asset)
    else refuse(response, 404)
  }

  const laptop = createServer(handle).listen(laptopPort, host)
  const network = networkServer(dir, handle, log, plainNetwork)
  network?.server.listen(networkPort, host)
  const servers = network ? [laptop, network.server] : [laptop]
  return {
    listening: Promise.all(servers.map((server) => new Promise((resolve) => server.once('listening', resolve)))),
    close() {
      unfollowSecret()
      network?.unfollow()
      for (const server of servers) server.closeAllConnections()
      return Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))))
    },
  }
}
