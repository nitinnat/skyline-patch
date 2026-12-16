import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { Group, Mesh } from 'three'
import { beforeEach, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { loadVisitorFlock } from './visitorFlock'
import { poseVisitor, visitorAsset } from './visitorModels'
import { VISITORS } from './visitors'

beforeEach(() => serveModels('models/visitors/'))

const files = (key: string) => new Uint8Array(readFileSync(`public/models/visitors/${key}.glb`)).buffer
const pilots = ['great_horned_owl', 'northern_cardinal', 'monarch']

test.each(VISITORS.map(({ key, body }) => [key, body] as const))('%s loads a small meshopt asset, a %s', async (key, kind) => {
  const bytes = files(key)
  expect(new TextDecoder().decode(bytes)).toContain('meshopt_compression')
  server.use(http.get(`*/models/visitors/${key}.glb`, () => HttpResponse.arrayBuffer(bytes)))
  const asset = await visitorAsset(key)
  if (!asset) throw new Error(`Missing visitor model for ${key}`)
  const model = asset.create()
  const { body, wings, throat } = model
  let triangles = 0
  let calls = 0
  body.traverse((node) => {
    if (!(node instanceof Mesh)) return
    calls++
    triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3
  })
  expect(triangles).toBeGreaterThanOrEqual(1500)
  expect(triangles).toBeLessThanOrEqual(pilots.includes(key) ? 2000 : 4000)
  if (kind === 'mammal' || kind === 'amphibian' || kind === 'beetle') {
    expect(calls).toBe(kind === 'mammal' ? 1 : 2)
    expect(wings).toEqual([])
    expect(throat === null).toBe(kind !== 'amphibian')
    poseVisitor(model, kind, { flap: 0, spread: 1, throat: 1 })
    if (throat) expect(throat.scale.x).toBeCloseTo(2.3)
    return
  }
  expect(calls).toBe(3)
  expect(throat).toBeNull()
  poseVisitor(model, key === 'monarch' ? 'butterfly' : 'bird', { flap: 0.7, spread: 1, throat: 0 })
  expect(wings).toHaveLength(2)
  expect(wings[0].rotation.z).toBeCloseTo(-wings[1].rotation.z)
  expect(asset.create().wings[0].rotation.z).toBeCloseTo(0)
})

test('a flock made again after the last one left asks for nothing again', async () => {
  const first = loadVisitorFlock(new Group())
  const kept = await Promise.all(VISITORS.map(({ key }) => visitorAsset(key)))
  first.dispose()
  const get = vi.fn()
  server.events.on('request:start', get)
  try {
    const again = loadVisitorFlock(new Group())
    expect(await Promise.all(VISITORS.map(({ key }) => visitorAsset(key)))).toEqual(kept)
    again.dispose()
    expect(get).not.toHaveBeenCalled()
  } finally {
    server.events.removeListener('request:start', get)
  }
})

test('a visitor whose asset fails to load has no model, and is asked for again', async () => {
  const get = vi.fn(() => new HttpResponse(null, { status: 404 }))
  server.use(http.get('*/models/visitors/:key', get))
  expect(await visitorAsset('dodo')).toBeNull()
  expect(await visitorAsset('dodo')).toBeNull()
  expect(get).toHaveBeenCalledTimes(2)
})
