import { createReadStream, readdirSync, statSync } from 'node:fs'
import { createServer, request as forward, STATUS_CODES, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname } from 'node:path'
import { follow, type IngressOptions, type Log, networkServer, readSecret, stamp } from './ingress'

const PROXIED = ['/api/', '/media/']
const HASHED = '/assets/'
const NOSNIFF = { 'x-content-type-options': 'nosniff' }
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

interface Asset {
  file: string
  headers: Record<string, string>
}

// Every file this server will ever open, listed once at start-up by the path it is served at. A request is looked
// up here and never turned into a file path, so no request can name a file outside the build. Dotfiles and links
// are left out.
function indexBuild(root: string) {
  const build = new Map<string, Asset>()
  const walk = (dir: string, path: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue
      const file = `${dir}/${entry.name}`
      const served = `${path}/${entry.name}`
      if (entry.isDirectory()) walk(file, served)
      if (!entry.isFile()) continue
      const { size, mtimeMs } = statSync(file)
      build.set(served, {
        file,
        headers: {
          ...NOSNIFF,
          'content-type': TYPES[extname(entry.name)] ?? 'application/octet-stream',
          'content-length': String(size),
          'cache-control': served.startsWith(HASHED) ? 'public, max-age=31536000, immutable' : 'no-cache',
          etag: `"${size.toString(16)}-${Math.floor(mtimeMs).toString(16)}"`,
        },
      })
    }
  }
  walk(root, '')
  return build
}

function refuse(response: ServerResponse, status: number) {
  response
    .writeHead(status, { ...NOSNIFF, 'content-type': 'application/json', 'cache-control': 'no-store' })
    .end(JSON.stringify({ detail: STATUS_CODES[status] }))
}

function sendAsset(request: IncomingMessage, response: ServerResponse, { file, headers }: Asset) {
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
      response.writeHead(answer.statusCode ?? 502, answered)
      answer.on('error', () => response.destroy()).pipe(response)
    },
  )
  upstream.on('error', (error) => {
    log.warn(`[ingress] ${request.method} ${request.url} did not reach the backend: ${String(error)}`)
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
