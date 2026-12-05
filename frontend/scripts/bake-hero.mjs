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
const { slim } = await server.ssrLoadModule('/src/world/heroSlim.ts')
const { parts, anchors } = sculptHero()
const slimmed = Object.fromEntries(await Promise.all(Object.entries(parts).map(async ([name, g]) => [name, await slim(g, 2e-4)])))
const triangles = (g) => (g.index?.count ?? g.attributes.position.count) / 3
const { manifest, buffer } = encodeParts(slimmed, anchors)
mkdirSync(out, { recursive: true })
writeFileSync(join(out, 'hero.bin'), Buffer.from(buffer))
writeFileSync(join(out, 'hero.json'), `${JSON.stringify(manifest)}\n`)
const seconds = ((performance.now() - started) / 1000).toFixed(1)
console.log(`[bake-hero] meshes=${Object.keys(parts).length} bytes=${buffer.byteLength} seconds=${seconds}`)
for (const [name, entry] of Object.entries(manifest.meshes))
  console.log(`[bake-hero] ${name} triangles=${triangles(parts[name])}->${triangles(slimmed[name])} vertices=${entry.vertices}`)
await server.close()
