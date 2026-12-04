import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const root = fileURLToPath(new URL('..', import.meta.url))
const out = join(root, 'public/models/hero')
const server = await createServer({ root, configFile: false, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' })
const started = performance.now()
const { sculptHero } = await server.ssrLoadModule('/src/world/heroSculpt.ts')
const { encodeParts } = await server.ssrLoadModule('/src/world/heroParts.ts')
const { parts, shells, anchors } = sculptHero()
const { manifest, buffer } = encodeParts(parts, shells, anchors)
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'hero.bin'), Buffer.from(buffer))
writeFileSync(join(out, 'hero.json'), `${JSON.stringify(manifest)}\n`)
const seconds = ((performance.now() - started) / 1000).toFixed(1)
console.log(`[bake-hero] meshes=${Object.keys(parts).length} shells=${Object.keys(shells).length} bytes=${buffer.byteLength} seconds=${seconds}`)
for (const [name, entry] of Object.entries(manifest.meshes)) console.log(`[bake-hero] ${name} vertices=${entry.vertices} indices=${entry.indices}`)
await server.close()
