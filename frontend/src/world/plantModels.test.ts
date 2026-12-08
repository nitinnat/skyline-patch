import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { Mesh } from 'three'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { authoredPlant, plantModelUrls } from './plantModels'

const species = { model: null, form: 'small_tree', catalogue_key: 'lemon' }
const form = { model: null, form: 'small_tree' }

describe('plantModelUrls', () => {
  test('a fruiting plant tries its fruit model first, then the plain stage', () => {
    expect(plantModelUrls(species, 'blooming', 'leaf')).toEqual([
      'models/plants/lemon/blooming-fruit.glb',
      'models/plants/lemon/blooming.glb',
      'models/plants/forms/small_tree/blooming-fruit.glb',
      'models/plants/forms/small_tree/blooming.glb',
    ])
  })

  test('the species comes before the form, and a plant with no catalogue key only has its form', () => {
    expect(plantModelUrls(form, 'growing', 'leaf')).toEqual(['models/plants/forms/small_tree/growing.glb'])
  })

  test('bare winter wood is the dormant model and blossom is the blooming model without fruit', () => {
    expect(plantModelUrls(species, 'blooming', 'bare')).toEqual([
      'models/plants/lemon/dormant.glb',
      'models/plants/forms/small_tree/dormant.glb',
    ])
    expect(plantModelUrls(species, 'growing', 'blossom')).toEqual([
      'models/plants/lemon/blooming.glb',
      'models/plants/forms/small_tree/blooming.glb',
    ])
  })
})

describe('authoredPlant', () => {
  afterEach(() => vi.unstubAllGlobals())

  test('falls back to null when no file exists for the species or form', async () => {
    const fetched = vi.fn(async () => new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', fetched)
    expect(await authoredPlant(species, 'growing', 'leaf')).toBeNull()
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  test('a file is fetched once and its clones share the loaded geometry', async () => {
    const fetched = vi.fn(async () => new Response(null, { status: 404 }))
    vi.stubGlobal('fetch', fetched)
    await authoredPlant(species, 'dormant', 'leaf')
    await authoredPlant(species, 'dormant', 'leaf')
    expect(fetched).toHaveBeenCalledTimes(2)
  })

  test('the species model loads ahead of its form and is cloned per plant', async () => {
    const bytes = new Uint8Array(readFileSync('public/models/plants/lemon/blooming-fruit.glb')).buffer
    server.use(http.get('*/models/plants/lemon/blooming-fruit.glb', () => HttpResponse.arrayBuffer(bytes)))
    const first = await authoredPlant(species, 'blooming', 'leaf')
    const second = await authoredPlant(species, 'blooming', 'leaf')
    const meshes = (root: typeof first) => {
      const found: Mesh[] = []
      root?.traverse((node) => node instanceof Mesh && found.push(node))
      return found
    }
    expect(meshes(first).length).toBeGreaterThan(0)
    expect(first).not.toBe(second)
    expect(meshes(second)[0].geometry).toBe(meshes(first)[0].geometry)
  })
})
