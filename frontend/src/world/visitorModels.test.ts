import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { BufferGeometry, Material, Mesh } from 'three'
import { expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { acquireVisitor, poseVisitor, VISITOR_MODELS } from './visitorModels'

const files = (key: string) => new Uint8Array(readFileSync(`public/models/visitors/${key}.glb`)).buffer
const pilots = ['great_horned_owl', 'northern_cardinal', 'monarch']

test.each(VISITOR_MODELS)('%s loads a small meshopt asset with separate wing hinges', async (key) => {
  const bytes = files(key)
  expect(new TextDecoder().decode(bytes)).toContain('meshopt_compression')
  server.use(http.get(`*/models/visitors/${key}.glb`, () => HttpResponse.arrayBuffer(bytes)))
  const model = acquireVisitor(key)
  const asset = await model.ready
  if (!asset) throw new Error(`Missing visitor model for ${key}`)
  const { body, wings } = asset.create()
  let triangles = 0
  let calls = 0
  body.traverse((node) => {
    if (!(node instanceof Mesh)) return
    calls++
    triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3
  })
  expect(calls).toBe(3)
  expect(triangles).toBeGreaterThanOrEqual(1500)
  expect(triangles).toBeLessThanOrEqual(pilots.includes(key) ? 2000 : 4000)
  poseVisitor(wings, key === 'monarch' ? 'butterfly' : 'bird', 0.7, 1)
  expect(wings).toHaveLength(2)
  expect(wings[0].rotation.z).toBeCloseTo(-wings[1].rotation.z)
  expect(asset.create().wings[0].rotation.z).toBeCloseTo(0)
  model.release()
})

test('shares one request and disposes the asset after its last reader leaves', async () => {
  const get = vi.fn(() => HttpResponse.arrayBuffer(files('monarch')))
  server.use(http.get('*/models/visitors/monarch.glb', get))
  const disposeGeometry = vi.spyOn(BufferGeometry.prototype, 'dispose')
  const disposeMaterial = vi.spyOn(Material.prototype, 'dispose')
  try {
    const farm = acquireVisitor('monarch')
    const card = acquireVisitor('monarch')
    expect(await farm.ready).toBe(await card.ready)
    expect(get).toHaveBeenCalledTimes(1)
    farm.release()
    expect(disposeGeometry).not.toHaveBeenCalled()
    card.release()
    await card.ready
    expect(disposeGeometry).toHaveBeenCalledTimes(3)
    expect(disposeMaterial).toHaveBeenCalledTimes(1)
  } finally {
    disposeGeometry.mockRestore()
    disposeMaterial.mockRestore()
  }
})

test('skips unregistered visitors and falls back if a registered asset fails', async () => {
  const get = vi.fn(() => new HttpResponse(null, { status: 404 }))
  server.use(http.get('*/models/visitors/:key', get))
  const legacy = acquireVisitor('unregistered_visitor')
  expect(await legacy.ready).toBeNull()
  expect(get).not.toHaveBeenCalled()
  const missing = acquireVisitor('monarch')
  expect(await missing.ready).toBeNull()
  expect(get).toHaveBeenCalledTimes(1)
  missing.release()
})
