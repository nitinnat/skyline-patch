import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveConfig } from 'vite'
import { afterEach, expect, test, vi } from 'vitest'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const resolveCacheDir = async () =>
  (await resolveConfig({ root: ROOT, configFile: join(ROOT, 'vite.config.ts') }, 'serve')).cacheDir

afterEach(() => {
  vi.unstubAllEnvs()
})

test('keeps the cache in the folder FRONTEND_CACHE_DIR names', async () => {
  vi.stubEnv('FRONTEND_CACHE_DIR', '/var/cache/vite')

  expect(await resolveCacheDir()).toBe('/var/cache/vite')
})

test("keeps Vite's default cache folder when FRONTEND_CACHE_DIR is unset", async () => {
  vi.stubEnv('FRONTEND_CACHE_DIR', undefined)

  expect(await resolveCacheDir()).toBe(join(ROOT, 'node_modules/.vite'))
})
