// Fails when the built JavaScript outgrows bundle-budget.json. Sizes are gzip bytes, as a phone downloads them.
// Run after `vite build`. To raise the limits on purpose: `npm run budget -- --update`, and commit the file.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const MARGIN = 1.1
const BUDGET = new URL('../bundle-budget.json', import.meta.url)
const DIST = new URL('../dist/', import.meta.url)

const gzipped = (name) => gzipSync(readFileSync(new URL(`assets/${name}`, DIST)), { level: 9 }).length
const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB`.padStart(10)

// What index.html makes every page fetch before it runs: the entry script and its preloaded imports.
const initial = new Set(
  [...readFileSync(new URL('index.html', DIST), 'utf8').matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map(
    ([, name]) => name,
  ),
)
const chunks = readdirSync(new URL('assets/', DIST))
  .filter((name) => name.endsWith('.js'))
  .map((name) => ({ name, size: gzipped(name) }))
  .sort((a, b) => b.size - a.size)
const measured = {
  initialJsGzip: chunks.filter(({ name }) => initial.has(name)).reduce((sum, { size }) => sum + size, 0),
  largestChunkGzip: chunks[0].size,
  // The farm also imports chunks on demand, which only a browser can list, so every chunk counts here.
  totalJsGzip: chunks.reduce((sum, { size }) => sum + size, 0),
}

if (process.argv.includes('--update')) {
  const limits = Object.fromEntries(Object.entries(measured).map(([key, size]) => [key, Math.ceil(size * MARGIN)]))
  writeFileSync(BUDGET, `${JSON.stringify(limits, null, 2)}\n`)
  console.info(`[bundle-budget] recorded ${JSON.stringify(limits)}`)
  process.exit(0)
}

const limits = JSON.parse(readFileSync(BUDGET, 'utf8'))
const over = Object.keys(measured).filter((key) => measured[key] > limits[key])
for (const key of Object.keys(measured)) {
  console.info(`[bundle-budget] ${key.padEnd(16)} ${kB(measured[key])} of ${kB(limits[key])}`)
}
if (over.length === 0) process.exit(0)

console.error(`\n[bundle-budget] over budget: ${over.join(', ')}. Chunks by gzip size ("first" = fetched by every page):`)
for (const { name, size } of chunks) console.error(`${kB(size)}  ${initial.has(name) ? 'first' : '     '}  ${name}`)
console.error(
  '\nShrink the bundle (a dynamic import keeps a view out of the first load), or, if the growth is meant,\n' +
    'run `npm run budget -- --update` in frontend/ after `npx vite build` and commit bundle-budget.json.',
)
process.exit(1)
