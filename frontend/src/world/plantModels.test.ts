import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { Color, Mesh, type BufferGeometry } from 'three'
import { describe, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { authoredParts, onPlantModel, plantModelReady, plantModelUrls } from './plantModels'
import { buildPlant } from './plants'
import { FORM_DEFAULTS } from './plants/looks'

const lemon = { model: 'lemon', form: 'small_tree', catalogue_key: 'lemon' }
const glb = (path: string) => new Uint8Array(readFileSync(`public/models/plants/${path}`)).buffer
const serve = (url: string, path: string) => server.use(http.get(`*/models/plants/${url}`, () => HttpResponse.arrayBuffer(glb(path))))
const colours = (geometry: BufferGeometry) => Array.from(geometry.getAttribute('color').array)

describe('plantModelUrls', () => {
  test('a blooming plant tries its fruiting model first, its species before its form', () => {
    expect(plantModelUrls(lemon, 'blooming', 'leaf')).toEqual([
      'models/plants/lemon/blooming-fruit.glb',
      'models/plants/lemon/blooming.glb',
      'models/plants/forms/small_tree/blooming-fruit.glb',
      'models/plants/forms/small_tree/blooming.glb',
    ])
  })

  test('a plant with no catalogue key has only its form', () => {
    expect(plantModelUrls({ model: null, form: 'small_tree' }, 'growing', 'leaf')).toEqual(['models/plants/forms/small_tree/growing.glb'])
  })

  test('bare winter wood is the dormant model, blossom the flowering one and autumn its own', () => {
    const cherry = { model: null, form: 'small_tree', catalogue_key: 'sweet-cherry' }
    expect(plantModelUrls(cherry, 'blooming', 'bare')).toEqual(['models/plants/sweet-cherry/dormant.glb', 'models/plants/forms/small_tree/dormant.glb'])
    expect(plantModelUrls(cherry, 'growing', 'blossom')).toEqual(['models/plants/sweet-cherry/blooming.glb', 'models/plants/forms/small_tree/blooming.glb'])
    expect(plantModelUrls(cherry, 'growing', 'autumn').slice(0, 2)).toEqual(['models/plants/sweet-cherry/autumn.glb', 'models/plants/sweet-cherry/growing.glb'])
  })
})

describe('authoredParts', () => {
  test('is unknown while loading, then null when neither the species nor the form has a model', async () => {
    const plant = { model: null, form: 'bushy_herb', catalogue_key: 'no-such-plant' }
    expect(authoredParts(plant, 'growing', 'leaf')).toBeUndefined()
    await plantModelReady(plant, 'growing')
    expect(authoredParts(plant, 'growing', 'leaf')).toBeNull()
  })

  test('the species model loads once and every plant shares its geometry, one mesh per finish', async () => {
    serve('lemon/dormant.glb', 'lemon/dormant.glb')
    const heard = vi.fn()
    const stop = onPlantModel(heard)
    authoredParts(lemon, 'dormant', 'leaf')
    await plantModelReady(lemon, 'dormant')
    stop()
    expect(heard).toHaveBeenCalledOnce()
    const first = buildPlant(lemon, 'dormant')
    const second = buildPlant(lemon, 'dormant')
    const meshes = (root: typeof first) => root.children.filter((child) => child instanceof Mesh)
    expect(meshes(first).length).toBeGreaterThan(1)
    expect(new Set(meshes(first).map(({ material }) => material.userData.finish)).size).toBe(meshes(first).length)
    expect(meshes(second)[0].geometry).toBe(meshes(first)[0].geometry)
  })

  test('a form model is tinted by how the species look differs from the form default', async () => {
    serve('forms/small_tree/seedling.glb', 'lemon/seedling.glb')
    const base = { model: null, form: 'small_tree', look: FORM_DEFAULTS.small_tree.look }
    const red = { ...base, look: { ...base.look, leaf_color: '#c03020' } }
    await plantModelReady(base, 'seedling')
    const leaves = (parts: ReturnType<typeof authoredParts>) => parts?.find(([finish]) => finish === 'waxy')?.[1]
    const plain = leaves(authoredParts(base, 'seedling', 'leaf'))!
    const tinted = leaves(authoredParts(red, 'seedling', 'leaf'))!
    const ratio = new Color('#c03020').r / new Color(base.look.leaf_color).r
    expect(tinted).not.toBe(plain)
    expect(colours(tinted)[0]).toBeCloseTo(colours(plain)[0] * ratio, 4)
  })
})
