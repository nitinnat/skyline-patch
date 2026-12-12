import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const SCRIPT = fileURLToPath(new URL('../scripts/bundle-budget.mjs', import.meta.url))
const SHELL = '<script type="module" src="/assets/index-a1.js"></script><link rel="modulepreload" href="/assets/shell-b2.js">'
const ROOMY = { initialJsGzip: 100_000, largestChunkGzip: 100_000, totalJsGzip: 100_000 }

// A build of three chunks: the entry and one preload, which every page fetches, and one loaded on demand.
function budget(limits: unknown, { shell = SHELL, chunks = ['index-a1', 'shell-b2', 'lazy-c3'], update = false } = {}) {
  const home = mkdtempSync(`${tmpdir()}/budget-`)
  mkdirSync(`${home}/dist/assets`, { recursive: true })
  writeFileSync(`${home}/dist/index.html`, shell)
  for (const [index, name] of chunks.entries()) {
    writeFileSync(`${home}/dist/assets/${name}.js`, `export const chunk${index} = ${JSON.stringify(name.repeat(40))}`)
  }
  writeFileSync(`${home}/budget.json`, JSON.stringify(limits))
  const run = spawnSync(
    process.execPath,
    [SCRIPT, ...(update ? ['--update'] : []), `${home}/dist`, `${home}/budget.json`],
    { encoding: 'utf8' },
  )
  return { status: run.status, output: run.stdout + run.stderr, recorded: readFileSync(`${home}/budget.json`, 'utf8') }
}

test('a build inside its limits passes', () => {
  expect(budget(ROOMY)).toMatchObject({ status: 0 })
})

test.each(Object.keys(ROOMY))('a build over %s fails, naming the limit, the chunks and how to raise it', (key) => {
  const { status, output } = budget({ ...ROOMY, [key]: 1 })

  expect(status).toBe(1)
  expect(output).toContain(`over budget: ${key}`)
  expect(output).toMatch(/first {2}index-a1\.js/)
  expect(output).toMatch(/ {9}lazy-c3\.js/)
  expect(output).toContain('npm run budget -- --update')
})

const broken: [string, unknown][] = [
  ['missing', { largestChunkGzip: 100_000, totalJsGzip: 100_000 }],
  ['null', { ...ROOMY, initialJsGzip: null }],
  ['text', { ...ROOMY, largestChunkGzip: '100000' }],
  ['zero', { ...ROOMY, totalJsGzip: 0 }],
  ['negative', { ...ROOMY, totalJsGzip: -1 }],
  ['an empty file', {}],
]

test.each(broken)('a limit that is %s fails the check instead of switching it off', (_name, limits) => {
  const { status, output } = budget(limits)

  expect(status).toBe(1)
  expect(output).toContain('has no positive number for')
})

const unreadable = [
  '<script type="module" src="./assets/index-a1.js"></script>',
  "<script type='module' src='/assets/index-a1.js'></script>",
  '<!doctype html>',
]

test.each(unreadable)('a page whose first-load scripts cannot be found fails the check (%s)', (shell) => {
  for (const update of [false, true]) {
    const { status, output, recorded } = budget(ROOMY, { shell, update })

    expect(status).toBe(1)
    expect(output).toContain('measured nothing for initialJsGzip')
    expect(JSON.parse(recorded)).toEqual(ROOMY)
  }
})

test('a build with no chunks fails the check', () => {
  const { status, output } = budget(ROOMY, { chunks: [] })

  expect(status).toBe(1)
  expect(output).toContain('measured nothing for initialJsGzip, largestChunkGzip, totalJsGzip')
})

test('--update records each figure plus a tenth, and the build then passes', () => {
  const { status, recorded } = budget({}, { update: true })
  const limits = JSON.parse(recorded)

  expect(status).toBe(0)
  expect(Object.keys(limits)).toEqual(Object.keys(ROOMY))
  expect(limits.totalJsGzip).toBeGreaterThan(limits.initialJsGzip)
  expect(budget(limits)).toMatchObject({ status: 0 })
})
