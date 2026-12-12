// Fails when the built JavaScript outgrows bundle-budget.json. Sizes are gzip bytes, as a phone downloads them.
// Run after `vite build`. To raise the limits on purpose: `npm run budget -- --update`, and commit the file.
// Usage: bundle-budget.mjs [--update] [dist folder] [budget file]
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'

const MARGIN = 1.1
const [
  dist = fileURLToPath(new URL('../dist', import.meta.url)),
  budget = fileURLToPath(new URL('../bundle-budget.json', import.meta.url)),
] = process.argv.slice(2).filter((argument) => argument !== '--update')

const kB = (bytes) => `${(bytes / 1000).toFixed(1)} kB`.padStart(10)
function fail(message) {
  console.error(`[bundle-budget] ${message}`)
  process.exit(1)
}

// What index.html makes every page fetch before it runs: the entry script and its preloaded imports.
const initial = new Set(
  [...readFileSync(`${dist}/index.html`, 'utf8').matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map(
    ([, name]) => name,
  ),
)
const chunks = readdirSync(`${dist}/assets`)
  .filter((name) => name.endsWith('.js'))
  .map((name) => ({ name, size: gzipSync(readFileSync(`${dist}/assets/${name}`), { level: 9 }).length }))
  .sort((a, b) => b.size - a.size)
const total = (counted) => counted.reduce((sum, { size }) => sum + size, 0)
const measured = {
  initialJsGzip: total(chunks.filter(({ name }) => initial.has(name))),
  largestChunkGzip: chunks[0]?.size ?? 0,
  // The farm also imports chunks on demand, which only a browser can list, so every chunk counts here.
  totalJsGzip: total(chunks),
}

// A check that measured nothing, or has no limit to hold a figure to, must not pass.
const unmeasured = Object.keys(measured).filter((key) => measured[key] === 0)
if (unmeasured.length > 0) {
  fail(
    `measured nothing for ${unmeasured.join(', ')}: index.html names ${initial.size} script(s) under /assets/ and ` +
      `${chunks.length} chunk(s) were found. If the build's layout changed, update this script to match.`,
  )
}

if (process.argv.includes('--update')) {
  const limits = Object.fromEntries(Object.entries(measured).map(([key, size]) => [key, Math.ceil(size * MARGIN)]))
  writeFileSync(budget, `${JSON.stringify(limits, null, 2)}\n`)
  console.info(`[bundle-budget] recorded ${JSON.stringify(limits)}`)
  process.exit(0)
}

const limits = JSON.parse(readFileSync(budget, 'utf8'))
const unlimited = Object.keys(measured).filter((key) => !(Number.isFinite(limits[key]) && limits[key] > 0))
if (unlimited.length > 0) fail(`${budget} has no positive number for ${unlimited.join(', ')}.`)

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
