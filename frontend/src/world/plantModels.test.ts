import { readdirSync, readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { Box3, Color, DataTexture, Mesh, type BufferGeometry } from 'three'
import listed from 'virtual:plant-models'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { disposeOwned } from '../farm/farmModels'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { freedUnder } from '../test/resources'
import { authoredParts, modelArrived, onPlantModel, plantModelFile, plantModelFiles, plantModelReady, plantModelUrls, textureDecoder } from './plantModels'
import { buildPlant } from './plants'
import { FORM_DEFAULTS } from './plants/looks'
import { plantSize } from './plants/stage'
import { FORMS, type PlantLook } from './types'

beforeEach(() => serveModels('models/plants/'))

const atlas = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
const decode = vi.spyOn(textureDecoder, 'decode').mockResolvedValue(atlas)

const lemon = { model: null, form: 'small_tree', catalogue_key: 'lemon' }
const glb = (path: string) => new Uint8Array(readFileSync(`public/models/plants/${path}`)).buffer
const serve = (...paths: string[]) =>
  server.use(...paths.map((path) => http.get(`*/models/plants/${path}`, () => HttpResponse.arrayBuffer(glb(path)))))
const colours = (geometry: BufferGeometry) => Array.from(geometry.getAttribute('color').array)
const meshes = (root: ReturnType<typeof buildPlant>) => root.children.filter((child) => child instanceof Mesh)

describe('plantModelUrls', () => {
  test('a blooming plant tries its fruiting model first, its species before its form', () => {
    expect(plantModelUrls(lemon, 'blooming', 'leaf')).toEqual([
      'models/plants/lemon/blooming-fruit.glb',
      'models/plants/lemon/blooming.glb',
      'models/plants/forms/small_tree/blooming-fruit.glb',
      'models/plants/forms/small_tree/blooming.glb',
    ])
  })

  test('a plant with no catalogue key has only its form, and one with no fruit no fruiting model', () => {
    expect(plantModelUrls({ model: null, form: 'small_tree' }, 'growing', 'leaf')).toEqual(['models/plants/forms/small_tree/growing.glb'])
    expect(plantModelUrls({ model: null, form: 'fern' }, 'blooming', 'chilled')).toEqual(['models/plants/forms/fern/blooming.glb'])
  })

  test('a species names its seasons by stage, a form by a variant of the stage, and a seedling ignores the season', () => {
    const cherry = { model: null, form: 'small_tree', catalogue_key: 'sweet-cherry' }
    expect(plantModelUrls(cherry, 'blooming', 'bare')).toEqual(['models/plants/sweet-cherry/dormant.glb', 'models/plants/forms/small_tree/blooming-bare.glb'])
    expect(plantModelUrls(cherry, 'growing', 'blossom')).toEqual([
      'models/plants/sweet-cherry/blooming.glb',
      'models/plants/forms/small_tree/growing-blossom.glb',
    ])
    expect(plantModelUrls(cherry, 'growing', 'autumn')).toEqual([
      'models/plants/sweet-cherry/autumn.glb',
      'models/plants/sweet-cherry/growing.glb',
      'models/plants/forms/small_tree/growing-autumn.glb',
    ])
    expect(plantModelUrls(cherry, 'seedling', 'autumn')).toEqual(['models/plants/sweet-cherry/seedling.glb', 'models/plants/forms/small_tree/seedling.glb'])
  })
})

describe('the model files', () => {
  test('the list the loader reads is every model in the folder', () => {
    const onDisk = readdirSync('public/models/plants', { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.glb'))
    expect(listed.map((file) => `${file}.glb`).sort()).toEqual(onDisk.sort())
    expect(listed.length).toBeGreaterThan(200)
  })

  test('a plant is drawn only from files that exist: a leaf crop has no fruiting model, an unknown species none of its own', () => {
    const lettuce = { model: null, form: 'bushy_herb', catalogue_key: 'lettuce' }
    expect(plantModelUrls(lettuce, 'blooming', 'leaf')).toContain('models/plants/lettuce/blooming-fruit.glb')
    expect(plantModelFiles(lettuce, 'blooming', 'leaf')[0]).toBe('models/plants/lettuce/blooming.glb')
    expect(plantModelFiles({ model: null, form: 'fern', catalogue_key: 'no-such-plant' }, 'growing', 'leaf')).toEqual(['models/plants/forms/fern/growing.glb'])
    expect(plantModelFiles({ model: null, form: 'fern' }, 'growing', 'autumn')).toEqual([])
  })

  test('nothing is asked of the network for a file that is not there', async () => {
    serve('lettuce/blooming.glb')
    const asked: string[] = []
    const heard = ({ request }: { request: Request }) => asked.push(new URL(request.url).pathname)
    server.events.on('request:start', heard)
    const fern = { model: null, form: 'fern', catalogue_key: 'no-such-plant' }

    expect(authoredParts(fern, 'growing', 'autumn')).toBeNull()
    await plantModelReady(fern, 'growing', 'autumn')
    await plantModelReady({ model: null, form: 'bushy_herb', catalogue_key: 'lettuce' }, 'blooming')

    server.events.removeListener('request:start', heard)
    expect(asked).toEqual(['/models/plants/lettuce/blooming.glb'])
  })
})

describe('authoredParts', () => {
  test('is unknown while loading, then null when neither the species nor the form has a model', async () => {
    const plant = { model: null, form: 'bushy_herb', catalogue_key: 'no-such-plant' }
    expect(authoredParts(plant, 'growing', 'leaf')).toBeUndefined()
    await plantModelReady(plant, 'growing')
    expect(authoredParts(plant, 'growing', 'leaf')).toBeNull()
  })

  test('a form with no model for the season falls back to the procedural plant', async () => {
    serve('forms/fern/growing.glb')
    const fern = { model: null, form: 'fern' }
    await plantModelReady(fern, 'growing', 'autumn')
    expect(authoredParts(fern, 'growing', 'autumn')).toBeNull()
  })

  test('the species model loads once and every plant shares its geometry, one untextured mesh per finish', async () => {
    serve('lemon/dormant.glb')
    const heard = vi.fn()
    const stop = onPlantModel(heard)
    authoredParts(lemon, 'dormant', 'leaf')
    await plantModelReady(lemon, 'dormant')
    stop()
    expect(heard).toHaveBeenCalledExactlyOnceWith('models/plants/lemon/dormant.glb')
    const [first, second] = [buildPlant(lemon, 'dormant'), buildPlant(lemon, 'dormant')]
    expect(meshes(first).length).toBeGreaterThan(1)
    expect(new Set(meshes(first).map(({ material }) => material.userData.finish)).size).toBe(meshes(first).length)
    expect(meshes(first).every(({ material }) => !material.map)).toBe(true)
    expect(meshes(second)[0].geometry).toBe(meshes(first)[0].geometry)
  })

  test('a species file that fails tells the listeners too, so a plant whose form had already loaded is drawn from it', async () => {
    serve('forms/upright_shrub/growing.glb')
    server.use(http.get('*/models/plants/oregano/growing.glb', () => new HttpResponse(null, { status: 500 })))
    await plantModelReady({ model: null, form: 'upright_shrub' }, 'growing')
    const oregano = { model: null, form: 'upright_shrub', catalogue_key: 'oregano' }
    const heard = vi.fn()
    const stop = onPlantModel(heard)

    expect(authoredParts(oregano, 'growing', 'leaf')).toBeUndefined()
    await plantModelReady(oregano, 'growing')
    stop()

    expect(heard).toHaveBeenCalledExactlyOnceWith('models/plants/oregano/growing.glb')
    expect(modelArrived(oregano, 'growing', 'leaf', 'models/plants/oregano/growing.glb')).toBe(true)
    expect(meshes(buildPlant(oregano, 'growing'))).toHaveLength(1)
  })

  test('a file that settles gives a plant its model only when the plant is then drawn from it or from a later one', async () => {
    serve('mint/growing.glb', 'forms/trailing_vine/growing.glb')
    const mint = { model: null, form: 'trailing_vine', catalogue_key: 'mint' }
    const [species, form] = plantModelFiles(mint, 'growing', 'leaf')

    expect(plantModelFile(mint, 'growing', 'leaf')).toBeUndefined()
    await plantModelReady({ model: null, form: 'trailing_vine' }, 'growing')
    expect(modelArrived(mint, 'growing', 'leaf', form)).toBe(false)
    await plantModelReady(mint, 'growing')

    expect(plantModelFile(mint, 'growing', 'leaf')).toBe(species)
    expect(modelArrived(mint, 'growing', 'leaf', species)).toBe(true)
    expect(modelArrived(mint, 'growing', 'leaf', form)).toBe(false)
    expect(modelArrived(mint, 'growing', 'leaf', 'models/plants/lemon/dormant.glb')).toBe(false)
  })

  test('form models decode their shared atlas once and every plant of every look draws with the same materials', async () => {
    serve('forms/small_tree/blooming-fruit.glb', 'forms/fern/growing.glb')
    const tree = { model: null, form: 'small_tree', look: FORM_DEFAULTS.small_tree.look }
    const red = { ...tree, look: { ...tree.look, leaf_color: '#c03020' } }
    const fern = { model: null, form: 'fern' }
    await Promise.all([plantModelReady(tree, 'blooming'), plantModelReady(fern, 'growing')])
    expect(decode).toHaveBeenCalledOnce()
    const [plain, tinted, frond] = [buildPlant(tree, 'blooming'), buildPlant(red, 'blooming'), buildPlant(fern, 'growing')]
    expect(meshes(plain)).toHaveLength(1)
    expect(meshes(tinted)[0].material).toBe(meshes(plain)[0].material)
    expect(meshes(frond)[0].material).toBe(meshes(plain)[0].material)
    expect(meshes(plain)[0].material.map).toBe(atlas)
  })

  test('freeing a plant frees only what is its own, never the model or the atlas every plant shares', async () => {
    serve('forms/fern/growing.glb')
    const fern = { model: null, form: 'fern' }
    await plantModelReady(fern, 'growing')
    const plant = buildPlant(fern, 'growing')
    const [mesh] = meshes(plant)
    const own = mesh.material.clone()
    mesh.material = own
    const freed = freedUnder(plant)

    disposeOwned(plant)

    expect(own.map).toBe(atlas)
    expect([...freed]).toEqual([own])
  })

  test('a form model is sized to the plant and its leaves tinted by the species leaf colour', async () => {
    serve('forms/fern/growing.glb')
    const base = { model: null, form: 'fern', look: FORM_DEFAULTS.fern.look }
    const tall = { ...base, look: { ...base.look, height_in: 40, spread_in: 30, leaf_color: '#c03020' } }
    await plantModelReady(base, 'growing')
    const leaves = (plant: typeof base) => authoredParts(plant, 'growing', 'leaf')?.parts[0][1]
    const [short, high] = [leaves(base)!, leaves(tall)!]
    const size = (geometry: BufferGeometry) => new Box3().setFromObject(new Mesh(geometry)).max
    expect(size(high).y / size(short).y).toBeCloseTo(plantSize(tall.look, 'growing').height / plantSize(base.look, 'growing').height, 4)
    expect(size(high).x / size(short).x).toBeCloseTo(plantSize(tall.look, 'growing').spread / plantSize(base.look, 'growing').spread, 4)
    const ratio = new Color('#c03020').r / new Color(base.look.leaf_color).r
    expect(colours(high)[0]).toBeCloseTo(colours(short)[0] * ratio, 4)
  })

  // What a form model multiplies a tint by, per vertex of the material the tint colours: the model under a white tint
  // less the model under a black one, so 1 is the species colour as it is and 2 the most a model can store.
  const shading = (plant: { model: null; form: string; look: PlantLook }, tinted: 'leaf_color' | 'flower_color') => {
    const baked = (tint: string) => colours(authoredParts({ ...plant, look: { ...plant.look, [tinted]: tint } }, 'blooming', 'leaf')!.parts[0][1])
    const [white, black] = [baked('#ffffff'), baked('#000000')]
    return white.map((value, i) => value - black[i]).filter((value, i) => i % 3 === 0 && value > 0)
  }

  test.each(FORMS.flatMap((form) => [[form, 'leaf_color'] as const, [form, 'flower_color'] as const]))(
    'a %s form model shades its %s around the species colour, with no highlight flattened at the most it can store',
    async (form, tinted) => {
      serve(`forms/${form}/blooming.glb`)
      const plant = { model: null, form, look: { ...FORM_DEFAULTS.fern.look, flower_shape: 'star' as const, fruit_shape: 'none' as const } }
      await plantModelReady(plant, 'blooming')
      const values = shading(plant, tinted)
      if (!values.length) return
      const mean = values.reduce((sum, value) => sum + value, 0) / values.length
      expect(mean).toBeGreaterThan(0.95)
      expect(mean).toBeLessThan(1.2)
      expect(values.filter((value) => value > 1.98).length / values.length).toBeLessThan(0.02)
    },
  )

  test('a species with no flowers hides them on its form model', async () => {
    serve('forms/small_tree/blooming-fruit.glb')
    const look: PlantLook = { ...FORM_DEFAULTS.small_tree.look, flower_shape: 'star', flower_color: '#ffffff' }
    const tree = { model: null, form: 'small_tree', look }
    await plantModelReady(tree, 'blooming')
    const triangles = (plant: typeof tree) => (authoredParts(plant, 'blooming', 'leaf')?.parts[0][1].index?.count ?? 0) / 3
    expect(triangles({ ...tree, look: { ...look, flower_shape: 'none' } })).toBeLessThan(triangles(tree))
  })
})
