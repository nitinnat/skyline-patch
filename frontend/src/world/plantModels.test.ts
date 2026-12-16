import { readdirSync, readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import { Box3, Color, DataTexture, MathUtils, Mesh, Vector3, type BufferGeometry } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import listed from 'virtual:plant-models'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import type { Stage } from '../api/types'
import { disposeOwned } from '../farm/farmModels'
import familyPlants from '../test/familyPlants.json'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { freedUnder } from '../test/resources'
import { textureDecoder } from './modelFiles'
import { authoredParts, modelArrived, onPlantModel, plantModelFile, plantModelFiles, plantModelReady, plantModelUrls } from './plantModels'
import { buildPlant, type PlantInput } from './plants'
import families from './plants/families.json'
import fruitLengths from './plants/fruitLengths.json'
import { KEPT_LOOKS } from './plants/kit'
import { FORM_DEFAULTS } from './plants/looks'
import type { Foliage } from './plants/seasonal'
import { fruitColor, plantSize, STAGE_STYLE } from './plants/stage'
import { FORMS, FRUIT_SHAPES, type PlantLook } from './types'

beforeEach(() => serveModels('models/plants/'))

const atlas = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
const decode = vi.spyOn(textureDecoder, 'decode').mockResolvedValue(atlas)

const lemon = { model: null, form: 'small_tree', catalogue_key: 'lemon' }
const glb = (path: string) => new Uint8Array(readFileSync(`public/models/plants/${path}`)).buffer
const serve = (...paths: string[]) =>
  server.use(...paths.map((path) => http.get(`*/models/plants/${path}`, () => HttpResponse.arrayBuffer(glb(path)))))
const pathOf = (request: Request) => new URL(request.url).pathname.split('/models/plants/')[1]
const colours = (geometry: BufferGeometry) => Array.from(geometry.getAttribute('color').array)
const meshes = (root: ReturnType<typeof buildPlant>) => root.children.filter((child) => child instanceof Mesh)
// A model file's meshes as authored, each with its material's name.
const authoredMeshes = async (path: string) => {
  const loader = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .register(() => ({ name: 'plant_atlas', loadTexture: async () => atlas }))
  const { scene } = await loader.parseAsync(glb(path), '')
  scene.updateMatrixWorld(true)
  const found: Mesh[] = []
  scene.traverse((node) => node instanceof Mesh && found.push(node))
  return found.map((mesh) => ({ name: [mesh.material].flat()[0].name, geometry: mesh.geometry.clone().applyMatrix4(mesh.matrixWorld) }))
}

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

  const species = [...new Set(listed.filter((file) => !file.startsWith('forms/')).map((file) => file.split('/')[0]))]
  const GROWTH = [['growing', 'growing'], ['blooming', 'blooming'], ['blooming-fruit', 'blooming']] as const
  const boxOf = async (path: string) =>
    (await authoredMeshes(path)).reduce((all, { geometry }) => all.union(new Box3().setFromObject(new Mesh(geometry))), new Box3())
  const widthOf = async (path: string) => {
    const size = (await boxOf(path)).getSize(new Vector3())
    return Math.max(size.x, size.z)
  }

  test.each(species)('%s spreads no more than a fifth past its stage size from one growth stage to the next', async (key) => {
    const stages = GROWTH.filter(([file]) => listed.includes(`${key}/${file}`))
    const widths = await Promise.all(stages.map(([file]) => widthOf(`${key}/${file}.glb`)))
    stages.slice(1).forEach(([file, stage], i) => {
      const [before, was] = stages[i]
      expect(widths[i + 1] / widths[i], `${before} to ${file}`).toBeLessThanOrEqual((1.2 * STAGE_STYLE[stage].scale) / STAGE_STYLE[was].scale)
    })
  })

  test.each(
    [...families.chilli, ...families.capsicum, ...families.brinjal, ...families.okra].map(({ key, look }) => [key, look] as const),
  )(
    'a %s stands on the soil at its catalogue height in every stage and spreads within a fifth of its catalogue spread',
    async (key, look) => {
      for (const [file, stage] of [...GROWTH, ['dormant', 'dormant'] as const]) {
        const { height, spread } = plantSize(look, stage)
        const box = await boxOf(`${key}/${file}.glb`)
        expect(box.min.y, `${file} below the soil`).toBeGreaterThanOrEqual(-0.01)
        expect(box.max.y, `${file} height`).toBeCloseTo(height, 1)
        const width = await widthOf(`${key}/${file}.glb`)
        expect(width, `${file} spread`).toBeGreaterThanOrEqual(0.8 * spread)
        expect(width, `${file} spread`).toBeLessThanOrEqual(1.2 * spread)
      }
    },
  )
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

  test('past KEPT_LOOKS tints no plant draws, the one used longest ago is freed, never one a plant draws', async () => {
    serve('forms/fern/growing.glb')
    const fern = (k: number) => ({ model: null, form: 'fern', look: { ...FORM_DEFAULTS.fern.look, leaf_color: `#${(0x305020 + k).toString(16)}` } })
    await plantModelReady(fern(0), 'growing')
    const drawn = buildPlant(fern(0), 'growing')
    const kept = freedUnder(drawn)
    const first = buildPlant(fern(1), 'growing')
    const freed = freedUnder(first)
    disposeOwned(first)

    for (let k = 2; k < KEPT_LOOKS + 3; k++) disposeOwned(buildPlant(fern(k), 'growing'))

    expect(freed).toEqual(new Set(meshes(first).map(({ geometry }) => geometry)))
    expect(kept.size).toBe(0)
    expect(meshes(buildPlant(fern(0), 'growing'))[0].geometry).toBe(meshes(drawn)[0].geometry)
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

  test.each([
    ['grass_tuft', 'blooming'],
    ['broadleaf_tropical', 'seedling'],
    ['small_tree', 'growing'],
  ] as const)('a %s %s form model taller than one unit still spreads as wide as its look gives', async (form, stage) => {
    serve(`forms/${form}/${stage}.glb`)
    const plant = { model: null, form, look: { ...FORM_DEFAULTS[form].look, flower_shape: 'star' as const, fruit_shape: 'none' as const } }
    await plantModelReady(plant, stage)
    const box = (geometries: BufferGeometry[]) =>
      geometries.reduce((all, geometry) => all.union(new Box3().setFromObject(new Mesh(geometry))), new Box3())
    const raw = box((await authoredMeshes(`forms/${form}/${stage}.glb`)).map(({ geometry }) => geometry))
    const drawn = box(authoredParts(plant, stage, 'leaf')?.parts.map(([, geometry]) => geometry) ?? [])
    expect(raw.max.y).toBeGreaterThan(1)
    expect(drawn.getSize(new Vector3()).x).toBeCloseTo(raw.getSize(new Vector3()).x * plantSize(plant.look, stage).spread, 3)
  })

  test.each(FORMS)('a %s form model stands no taller than its look gives, and a staked vine at it', async (form) => {
    server.use(http.get('*/models/plants/forms/*', ({ request }) => HttpResponse.arrayBuffer(glb(pathOf(request)))))
    const plant = { model: null, form, look: { ...FORM_DEFAULTS[form].look, fruit_shape: 'round' as const } }
    for (const stage of ['growing', 'blooming', 'dormant'] as const) {
      await plantModelReady(plant, stage)
      const parts = authoredParts(plant, stage, 'leaf')?.parts ?? []
      const top = Math.max(...parts.map(([, geometry]) => new Box3().setFromObject(new Mesh(geometry)).max.y)) / plantSize(plant.look, stage).height
      expect(top).toBeLessThan(1.001)
      if (form === 'staked_vine') expect(top).toBeGreaterThan(0.85)
    }
  })
})

describe('a plant with no model of its own', () => {
  const FAMILY: Partial<Record<string, { key: string; form: string; look: Pick<PlantLook, 'fruit_color' | 'fruit_unripe_color'> }[]>> = families
  type Listed = { key: string; model: string; form: string; look: Omit<Partial<PlantLook>, 'fruit_shape'> & { fruit_shape: string | null } }
  const inputOf = ({ key, model, form, look }: Listed): PlantInput & { look: PlantLook } => ({
    model,
    form,
    catalogue_key: key,
    look: { ...FORM_DEFAULTS.bushy_herb.look, ...look, fruit_shape: FRUIT_SHAPES.find((shape) => shape === look.fruit_shape) ?? 'none' },
  })
  const named = (key: string) => inputOf(familyPlants.find((plant) => plant.key === key) ?? familyPlants[0])
  const serveAll = () => server.use(http.get('*/models/plants/*', ({ request }) => HttpResponse.arrayBuffer(glb(pathOf(request)))))
  const share = (rgb: number[]) => new Vector3(rgb[0], rgb[1], rgb[2]).divideScalar(rgb[0] + rgb[1] + rgb[2] || 1)
  const shareOf = (hex: string) => share(new Color(hex).toArray())
  // Each vertex's colour as drawn for `plant` and for `other`.
  const paired = (plant: PlantInput, other: PlantInput) => {
    const [mine, theirs] = [plant, other].map((one) => authoredParts(one, 'blooming', 'leaf')?.parts.flatMap(([, geometry]) => colours(geometry)) ?? [])
    return Array.from({ length: mine.length / 3 }, (_, i) => [mine.slice(i * 3, i * 3 + 3), theirs.slice(i * 3, i * 3 + 3)])
  }
  // The colours of the vertices drawn differently for `plant` than for `other`.
  const changed = (plant: PlantInput, other: PlantInput) =>
    paired(plant, other)
      .filter(([mine, theirs]) => mine.some((value, k) => Math.abs(value - theirs[k]) > 0.01))
      .map(([mine]) => mine)
  const namesakeFruit = async (plant: PlantInput & { look: PlantLook }) => {
    await plantModelReady(plant, 'blooming')
    const file = plantModelFile(plant, 'blooming', 'leaf') ?? ''
    const namesake = FAMILY[plant.model ?? '']?.find((member) => file.startsWith(`models/plants/${member.key}/`))?.look
    return { ...plant, look: { ...plant.look, fruit_color: namesake?.fruit_color, fruit_unripe_color: namesake?.fruit_unripe_color } }
  }

  test.each(familyPlants.map((plant) => [plant.key, plant] as const))('%s draws its family model where the family has one of its form', (_, plant) => {
    const own = (FAMILY[plant.model] ?? []).filter((member) => member.form === plant.form).map((member) => `models/plants/${member.key}/`)
    const [first] = plantModelFiles(inputOf(plant), 'blooming', 'leaf')
    expect(own.length ? own.some((folder) => first.startsWith(folder)) : first.startsWith(`models/plants/forms/${plant.form}/`)).toBe(true)
  })

  test('draws the one of its family nearest it in fruit size, a fruit of another shape counting further, the namesake first', () => {
    const first = (key: string) => plantModelFiles(named(key), 'blooming', 'leaf')[0]
    expect(first('desi-tomato')).toBe('models/plants/tomato/blooming-fruit.glb')
    expect(first('currant-tomato')).toBe('models/plants/tomato-cherry/blooming-fruit.glb')
    expect(first('black-tomato')).toBe('models/plants/tomato/blooming-fruit.glb')
    expect(first('green-brinjal')).toBe('models/plants/brinjal/blooming-fruit.glb')
    expect(first('round-brinjal')).toBe('models/plants/brinjal/blooming-fruit.glb')
    expect(first('thai-eggplant')).toBe('models/plants/baby-brinjal/blooming-fruit.glb')
    expect(first('runner-bean')).toBe('models/plants/pole-beans/blooming-fruit.glb')
    expect(first('cowpea')).toBe('models/plants/french-beans/blooming-fruit.glb')
    expect(first('patio-tomato')).toBe('models/plants/forms/low_fruiting_bush/blooming-fruit.glb')
  })

  const fruiting = familyPlants.filter((plant) => plant.look.fruit_shape !== 'none' && !plantModelFiles(inputOf(plant), 'blooming', 'leaf')[0].includes('/forms/'))
  test.each(fruiting.map((plant) => [plant.key, plant] as const))('%s carries its own fruit colour on its family fruit', async (_, plant) => {
    serveAll()
    const input = inputOf(plant)
    const theirs = await namesakeFruit(input)
    const moved = changed(input, theirs)
    const [unripe, ripe] = [fruitColor(input.look, 0), fruitColor(input.look, 1)].map(shareOf)
    const run = ripe.clone().sub(unripe)
    const stray = (rgb: number[]) => {
      const tone = share(rgb)
      return tone.distanceTo(unripe.clone().addScaledVector(run, MathUtils.clamp(tone.clone().sub(unripe).dot(run) / (run.lengthSq() || 1), 0, 1)))
    }
    if ([0, 1].every((ripeness) => fruitColor(input.look, ripeness) === fruitColor(theirs.look, ripeness))) return expect(moved).toEqual([])
    expect(moved.length).toBeGreaterThan(0)
    expect(moved.reduce((sum, rgb) => sum + stray(rgb), 0) / moved.length).toBeLessThan(0.08)
    expect(moved.some((rgb) => share(rgb).distanceTo(ripe) < 0.05)).toBe(true)
  })

  const peppers = ['red-bell-pepper', 'yellow-bell-pepper', 'orange-bell-pepper', 'mini-sweet-pepper', 'purple-bell-pepper']
  test.each(peppers)('%s ripens to its own colour under a green calyx', async (key) => {
    serveAll()
    const pepper = named(key)
    await plantModelReady(pepper, 'blooming')
    const [calyx] = (await authoredMeshes('capsicum/blooming-fruit.glb'))
      .filter(({ name }) => name === 'calyx-matte')
      .map(({ geometry }) => geometry.getAttribute('color'))
    const green = new Set(Array.from({ length: calyx.count }, (_, i) => new Vector3().fromBufferAttribute(calyx, i).toArray().map(Math.fround).join()))
    const pairs = paired(pepper, await namesakeFruit(pepper))
    const caps = pairs.filter(([, theirs]) => green.has(theirs.join()))
    expect(caps.length).toBeGreaterThanOrEqual(calyx.count)
    expect(caps.filter(([mine, theirs]) => mine.join() !== theirs.join())).toEqual([])
    expect(pairs.some(([mine]) => share(mine).distanceTo(shareOf(fruitColor(pepper.look, 1))) < 0.05)).toBe(true)
  })

  const drawn = (plant: PlantInput) => authoredParts(plant, 'blooming', 'leaf')?.parts ?? []

  test.each(peppers)('%s draws its fruit green or its own ripe colour, at the catalogue’s lightness and never clipped', async (key) => {
    serveAll()
    const pepper = named(key)
    await plantModelReady(pepper, 'blooming')
    const [[, skin]] = drawn(pepper).filter(([finish]) => finish === 'gloss')
    const ends = [fruitColor(pepper.look, 0), fruitColor(pepper.look, 1)].map(shareOf)
    const rgbs = Array.from({ length: skin.getAttribute('color').count }, (_, i) => colours(skin).slice(i * 3, i * 3 + 3))
    expect(rgbs.filter((rgb) => Math.min(...ends.map((end) => share(rgb).distanceTo(end))) > 0.2)).toEqual([])
    expect(Math.max(...rgbs.flat())).toBeLessThanOrEqual(1)
    const lightness = ([r, g, b]: number[]) => 0.2126 * r + 0.7152 * g + 0.0722 * b
    const ripe = new Color(fruitColor(pepper.look, 1))
    const ripened = rgbs.filter((rgb) => share(rgb).distanceTo(ends[1]) < share(rgb).distanceTo(ends[0])).sort((a, b) => lightness(a) - lightness(b))
    const middle = new Color(...ripened[Math.floor(ripened.length / 2)])
    expect(lightness(middle.toArray()) / lightness(ripe.toArray())).toBeCloseTo(1, 1)
    expect(middle.getHSL({ h: 0, s: 0, l: 0 }).s).toBeCloseTo(ripe.getHSL({ h: 0, s: 0, l: 0 }).s, 1)
  })

  const finishOf = (name: string) => ['matte', 'waxy', 'gloss', 'petal'].find((finish) => finish === name.split('-')[1]) ?? 'matte'
  const isFruit = (name: string) => name.toLowerCase().startsWith('fruit')
  // Each mesh of the plant's model file as authored, with its vertices in the drawn parts, which merge the meshes per
  // finish in the file's order.
  const meshesOf = async (plant: PlantInput, stage: Stage = 'blooming', foliage: Foliage = 'leaf') => {
    const file = plantModelFile(plant, stage, foliage) ?? ''
    const offsets = new Map<string, number>()
    return (await authoredMeshes(file.split('models/plants/')[1])).map(({ name, geometry }) => {
      const count = geometry.getAttribute('position').count
      const at = offsets.get(finishOf(name)) ?? 0
      offsets.set(finishOf(name), at + count)
      const [[, merged]] = (authoredParts(plant, stage, foliage)?.parts ?? []).filter(([finish]) => finish === finishOf(name))
      return { name, geometry, merged, vertices: Array.from({ length: count }, (_, i) => at + i) }
    })
  }
  const rgbOf = (geometry: BufferGeometry, i: number) => new Vector3().fromBufferAttribute(geometry.getAttribute('color'), i).toArray()

  const seasons: [Stage, Foliage][] = [
    ['blooming', 'leaf'],
    ['blooming', 'autumn'],
    ['dormant', 'leaf'],
  ]
  test.each(fruiting.map((plant) => [plant.key, plant] as const))(
    '%s draws its fruit near its own colours and its calyx as authored in every model it bears fruit in',
    async (_, plant) => {
      serveAll()
      const input = inputOf(plant)
      const namesake = await namesakeFruit(input)
      const [unripe, ripe] = [fruitColor(input.look, 0), fruitColor(input.look, 1)].map(shareOf)
      const run = ripe.clone().sub(unripe)
      const stray = (rgb: number[]) => {
        const tone = share(rgb)
        return tone.distanceTo(unripe.clone().addScaledVector(run, MathUtils.clamp(tone.clone().sub(unripe).dot(run) / (run.lengthSq() || 1), 0, 1)))
      }
      const recoloured = [0, 1].some((ripeness) => fruitColor(input.look, ripeness) !== fruitColor(namesake.look, ripeness))
      const files = new Set<string>()
      for (const [stage, foliage] of seasons) {
        await plantModelReady(input, stage, foliage)
        const file = plantModelFile(input, stage, foliage)
        if (!file || files.has(file)) continue
        files.add(file)
        const meshes = await meshesOf(input, stage, foliage)
        for (const { geometry, merged, vertices } of meshes.filter(({ name }) => name.startsWith('calyx')))
          expect(vertices.map((i) => rgbOf(merged, i)), file).toEqual(vertices.map((_, k) => rgbOf(geometry, k).map(Math.fround)))
        const fruit = meshes.filter(({ name }) => isFruit(name)).flatMap(({ merged, vertices }) => vertices.map((i) => stray(rgbOf(merged, i))))
        if (recoloured && fruit.length) expect(fruit.sort((a, b) => a - b)[fruit.length >> 1], file).toBeLessThan(0.05)
      }
    },
  )

  describe('draws its fruit at a believable size', () => {
    const points = (geometry: BufferGeometry, vertices = Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i)) =>
      vertices.map((i) => new Vector3().fromBufferAttribute(geometry.getAttribute('position'), i))
    const across = (point: Vector3) => Math.hypot(point.x, point.z)
    const diameter = (fruit: Vector3[]) => Math.max(...fruit.flatMap((a) => fruit.map((b) => a.distanceTo(b))))
    const lengthOf = (key: string) => Object.entries(fruitLengths).find(([plant]) => plant === key)?.[1]
    const piecesOf = async (plant: PlantInput) =>
      (await meshesOf(plant)).map(({ name, geometry, merged, vertices }) => ({ name, geometry, shown: points(merged, vertices) }))
    // The plant as drawn: its height, its leaves' reach and each fruit, with each fruit as authored.
    const shapeOf = async (plant: PlantInput) => {
      const shape = { height: 0, leaves: 0, fruits: [] as Vector3[][], authored: [] as Vector3[][] }
      for (const { name, geometry, shown } of await piecesOf(plant)) {
        shape.height = Math.max(shape.height, ...shown.map(({ y }) => y))
        if (isFruit(name)) {
          const found = runs(geometry).filter((run) => run.length > 8)
          shape.fruits.push(...found.map((run) => run.map((i) => shown[i])))
          shape.authored.push(...found.map((run) => points(geometry, run)))
        } else if (!name.startsWith('calyx')) shape.leaves = Math.max(shape.leaves, ...shown.map(across))
      }
      return shape
    }

    test.each(fruiting.map((plant) => [plant.key, plant] as const))('%s hangs its fruit above the soil, within its leaves and short of its height', async (_, plant) => {
      serveAll()
      const input = inputOf(plant)
      await plantModelReady(input, 'blooming')
      const { height, leaves, fruits } = await shapeOf(input)
      const shown = fruits.filter((fruit) => diameter(fruit) > 1e-6)
      expect(shown.length).toBeGreaterThan(0)
      for (const fruit of shown) {
        expect(Math.min(...fruit.map(({ y }) => y))).toBeGreaterThanOrEqual(-1e-6)
        expect(Math.max(...fruit.map(across))).toBeLessThanOrEqual(leaves * 1.1)
        expect(diameter(fruit) / height).toBeLessThanOrEqual(0.35 + 1e-6)
      }
      if (lengthOf(plant.key)) return
      const member = Object.entries(families)
        .find(([model]) => model === plant.model)?.[1]
        .find(({ key }) => (plantModelFile(input, 'blooming', 'leaf') ?? '').startsWith(`models/plants/${key}/`))
      const namesake = await shapeOf({ ...input, look: { ...input.look, fruit_size: member?.look.fruit_size } })
      fruits.forEach((fruit, k) => expect(diameter(fruit)).toBeLessThanOrEqual(diameter(namesake.fruits[k]) + 1e-6))
    })

    test.each(fruiting.map((plant) => [plant.key, plant] as const))('%s draws every fruit clear of the soil at the one size', async (_, plant) => {
      serveAll()
      const input = inputOf(plant)
      await plantModelReady(input, 'blooming')
      const { fruits, authored } = await shapeOf(input)
      const namesake = Object.entries(families)
        .find(([model]) => model === plant.model)?.[1]
        .find(({ key }) => (plantModelFile(input, 'blooming', 'leaf') ?? '').startsWith(`models/plants/${key}/`))?.look
      const [mine, theirs] = [input.look, { ...input.look, ...namesake }].map((look) => plantSize(look, 'blooming'))
      const sized = (fruit: Vector3[]) =>
        fruit.map(({ x, y, z }) => new Vector3((x * mine.spread) / theirs.spread, (y * mine.height) / theirs.height, (z * mine.spread) / theirs.spread))
      const aloft = fruits.flatMap((fruit, k) => (Math.min(...fruit.map(({ y }) => y)) > 1e-4 ? [k] : []))
      const ratios = aloft.map((k) => diameter(fruits[k]) / diameter(sized(authored[k])))
      expect(ratios.length).toBeGreaterThan(0)
      for (const ratio of ratios) expect(ratio).toBeCloseTo(ratios[0], 3)
    })

    // The plants with a model of their own that bear fruit.
    const fruitingOwn = Object.entries(families).flatMap(([model, members]) =>
      members.filter(({ look }) => look.fruit_shape !== 'none').map(({ key, form, look }) => ({ key, model, form, look })),
    )
    const sourced = [...fruiting, ...fruitingOwn].filter(({ key }) => lengthOf(key))
    test.each(sourced.map((plant) => [plant.key, plant] as const))('%s draws its longest fruit at its real length against its height', async (_, plant) => {
      serveAll()
      const input = inputOf(plant)
      await plantModelReady(input, 'blooming')
      const { height, fruits } = await shapeOf(input)
      const real = Math.min(0.35, (lengthOf(plant.key) ?? 0) / plant.look.height_in)
      const drawnLength = Math.max(...fruits.map(diameter)) / height
      expect(drawnLength).toBeLessThanOrEqual(real * 1.01)
      expect(drawnLength).toBeGreaterThan(real * 0.8)
    })
    // Each fruit's vertices: a run of connected faces.
    const runs = (geometry: BufferGeometry) => {
      const index = Array.from(geometry.index?.array ?? [])
      const root = Array.from({ length: geometry.getAttribute('position').count }, (_, i) => i)
      const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])))
      for (let k = 0; k < index.length; k += 3) for (const j of [1, 2]) root[find(index[k + j])] = find(index[k])
      const found = new Map<number, number[]>()
      for (const i of root.keys()) found.set(find(i), [...(found.get(find(i)) ?? []), i])
      return [...found.values()]
    }
    const brinjal = { model: 'brinjal', form: 'low_fruiting_bush', catalogue_key: 'brinjal' }
    const gap = (fruit: Vector3[], calyx: Vector3[]) => Math.min(...fruit.flatMap((point) => calyx.map((c) => c.distanceTo(point))))
    // Each fruit's gap to its nearest calyx, on a model with one.
    const calyxGaps = (pieces: Awaited<ReturnType<typeof piecesOf>>) => {
      const calyx = pieces.filter(({ name }) => name.startsWith('calyx')).flatMap(({ shown }) => shown)
      return calyx.length
        ? pieces
            .filter(({ name }) => isFruit(name))
            .flatMap(({ geometry, shown }) => runs(geometry).filter((run) => run.length > 8).map((run) => gap(run.map((i) => shown[i]), calyx)))
        : []
    }

    test('a resized fruit stays on its calyx, only fruit and calyx move, and nothing gains a triangle', async () => {
      serveAll()
      const long = named('long-brinjal')
      await Promise.all([long, brinjal].map((plant) => plantModelReady(plant, 'blooming')))
      const [mine, theirs] = [long, brinjal].map((plant) => drawn(plant))
      expect(mine.map(([finish, geometry]) => [finish, geometry.index?.count])).toEqual(theirs.map(([finish, geometry]) => [finish, geometry.index?.count]))
      const [grown, authored] = await Promise.all([long, brinjal].map((plant) => piecesOf(plant)))
      authored.forEach(({ name, shown }, k) => !isFruit(name) && !name.startsWith('calyx') && expect(grown[k].shown).toEqual(shown))
      const fruit = authored.findIndex(({ name }) => isFruit(name))
      const fruits = runs(authored[fruit].geometry)
      expect(fruits.length).toBe(3)
      for (const run of fruits) expect(diameter(run.map((i) => grown[fruit].shown[i]))).not.toBeCloseTo(diameter(run.map((i) => authored[fruit].shown[i])), 3)
      calyxGaps(grown).forEach((apart, k) => expect(apart).toBeLessThanOrEqual(calyxGaps(authored)[k] + 1e-4))
    })

    test('baby brinjal bears small fruit in clusters, and grape and yellow pear tomatoes full trusses', async () => {
      serveAll()
      const plants = ['baby-brinjal', 'grape-tomato', 'yellow-pear-tomato'].map((key) => inputOf(fruitingOwn.find((plant) => plant.key === key) ?? fruitingOwn[0]))
      await Promise.all(plants.map((plant) => plantModelReady(plant, 'blooming')))
      const [baby, grape, pear] = await Promise.all(plants.map((plant) => shapeOf(plant)))
      const centre = (fruit: Vector3[]) => fruit.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(fruit.length)
      const nearest = (fruits: Vector3[][]) =>
        fruits.map((fruit) => Math.min(...fruits.filter((other) => other !== fruit).map((other) => centre(fruit).distanceTo(centre(other)))) / diameter(fruit))
      expect(baby.fruits.length).toBeGreaterThanOrEqual(12)
      for (const apart of nearest(baby.fruits)) expect(apart).toBeLessThan(1.5)
      expect(grape.fruits.length).toBeGreaterThanOrEqual(60)
      expect(pear.fruits.length).toBeGreaterThanOrEqual(40)
    })
  })

  test('takes its own leaf colour on the family leaves, and its flowers keep theirs', async () => {
    serveAll()
    const purple = named('purple-basil')
    const green = { ...purple, look: { ...purple.look, leaf_color: families.basil[0].look.leaf_color } }
    await plantModelReady(purple, 'blooming')
    const moved = changed(purple, green).map(share)
    const mean = moved.reduce((sum, tone) => sum.add(tone), new Vector3()).divideScalar(moved.length)
    expect(mean.distanceTo(shareOf(purple.look.leaf_color))).toBeLessThan(mean.distanceTo(shareOf(green.look.leaf_color)) / 2)
    const [flower, leaf] = [purple.look.flower_color ?? '', purple.look.leaf_color].map(shareOf)
    const flowers = paired(purple, green).filter(([mine]) => share(mine).distanceTo(flower) < share(mine).distanceTo(leaf) / 2)
    expect(flowers.length).toBeGreaterThan(0)
    expect(flowers.filter(([mine, theirs]) => mine.some((value, k) => Math.abs(value - theirs[k]) > 0.01))).toEqual([])
  })

  test('stands at its own height and spread, not its namesake', async () => {
    serveAll()
    const mint = { model: 'mint', form: 'bushy_herb', catalogue_key: 'mint' }
    const corsican = named('corsican-mint')
    await Promise.all([plantModelReady(mint, 'blooming'), plantModelReady(corsican, 'blooming')])
    const size = (plant: PlantInput) => new Box3().setFromObject(buildPlant(plant, 'blooming')).getSize(new Vector3())
    const [small, full] = [corsican.look, families.mint[0].look].map((look) => plantSize(look, 'blooming'))
    expect(size(corsican).y / size(mint).y).toBeCloseTo(small.height / full.height, 2)
    expect(size(corsican).x / size(mint).x).toBeCloseTo(small.spread / full.spread, 2)
  })
})
