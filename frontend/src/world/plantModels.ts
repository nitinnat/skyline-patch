import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import listed from 'virtual:plant-models'
import type { Stage } from '../api/types'
import { modelFiles } from './modelFiles'
import { BARK } from './plants/forms'
import type { Finish } from './plants/kit'
import { FORM_DEFAULTS } from './plants/looks'
import { flowerColor, leafColor } from './plants/recipe'
import type { Foliage } from './plants/seasonal'
import { fruitColor, plantSize } from './plants/stage'
import type { PlantInput } from './plants'
import { FORMS, type PlantLook } from './types'

interface Piece {
  name: string
  geometry: THREE.BufferGeometry
}
interface Model {
  pieces: Piece[]
  atlas: THREE.Texture | null
}
export type Parts = [Finish, THREE.BufferGeometry][]
export interface Authored {
  parts: Parts
  atlas: THREE.Texture | null
}

const FINISHES: Finish[] = ['matte', 'waxy', 'gloss', 'petal']
// A form model is drawn as one mesh in the finish nearest its foliage's authored roughness, as the farm's draw budget
// has no room for a mesh per part.
const FORM_FINISH: Finish = 'petal'
// A form model stores its colours at half their value, so its painted highlights can rise above the species tint.
const FORM_GAIN = 2

// The decoder for the form models' atlas, the one image any plant model carries, kept apart so tests can stand in for
// the browser's image decoding.
export const textureDecoder = {
  async decode(image: Blob): Promise<THREE.Texture> {
    return new THREE.Texture(await createImageBitmap(image, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
  },
}

// Every form model embeds the same atlas, so it is decoded once, from the first file to need it, and shared.
let atlas: Promise<THREE.Texture> | undefined
async function decodeAtlas(parser: GLTFParser, index: number) {
  const { bufferView, mimeType } = parser.json.images[parser.json.textures[index].source]
  const texture = await textureDecoder.decode(new Blob([await parser.getDependency('bufferView', bufferView)], { type: mimeType }))
  texture.flipY = false
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

const loader = new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .register((parser) => ({ name: 'plant_atlas', loadTexture: (index: number) => (atlas ??= decodeAtlas(parser, index)) }))
const files = new Map<string, Model | null>()
const loading = new Map<string, Promise<void>>()
const tinted = new Map<string, Parts>()
const listeners = new Set<(url: string) => void>()
const exists = new Set(listed.map((file) => `models/plants/${file}.glb`))

const formOf = (form: string) => FORMS.find((id) => id === form) ?? 'bushy_herb'
const lookOf = ({ form, look }: PlantInput) => look ?? FORM_DEFAULTS[formOf(form)].look
const isForm = (url: string) => url.includes('/forms/')

// Every file a plant's model could come from, the likeliest first, whether or not it has been made.
// A seedling is too small to show the season. A species model has its own season names: bare winter wood is its
// dormant model, spring blossom its blooming one without fruit, and autumn its own. A form model has a variant of the
// stage for each season, as `assets/plants/forms/README.md` names them. A grown plant blooming in leaf tries its
// fruiting model first, as the procedural plant fruits as it flowers.
export function plantModelUrls(plant: PlantInput, stage: Stage, foliage: Foliage) {
  const season = stage === 'seedling' ? 'leaf' : foliage
  const shown = season === 'bare' ? 'dormant' : season === 'blossom' ? 'blooming' : stage
  const species = [
    ...(season === 'autumn' ? ['autumn'] : []),
    ...(shown === 'blooming' && season !== 'blossom' ? ['blooming-fruit'] : []),
    shown,
  ]
  const variant = season === 'autumn' || season === 'bare' || season === 'blossom'
  const fruiting = stage === 'blooming' && lookOf(plant).fruit_shape !== 'none'
  const form = variant ? [`${stage}-${season}`] : [...(fruiting ? ['blooming-fruit'] : []), stage]
  return [
    ...(plant.catalogue_key ? species.map((name) => `models/plants/${plant.catalogue_key}/${name}.glb`) : []),
    ...form.map((name) => `models/plants/forms/${formOf(plant.form)}/${name}.glb`),
  ]
}

// The files a plant's model may come from, in the order they are tried: only ones that exist, so nothing is ever
// asked of the network that is not there.
export const plantModelFiles = (plant: PlantInput, stage: Stage, foliage: Foliage) =>
  plantModelUrls(plant, stage, foliage).filter((url) => exists.has(url))

export const floats = (from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number) =>
  new THREE.BufferAttribute(Float32Array.from({ length: from.count * size }, (_, k) => from.getComponent(Math.floor(k / size), k % size)), size)

// Each mesh is named by its material. A form model's uvs are moved into the atlas by its material's texture transform,
// so every part samples the one shared texture.
function piecesOf(scene: THREE.Object3D): Piece[] {
  scene.updateMatrixWorld(true)
  const pieces: Piece[] = []
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const material = [node.material].flat()[0]
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color']) geometry.setAttribute(name, floats(node.geometry.getAttribute(name), 3))
    if (material.map) {
      material.map.updateMatrix()
      geometry.setAttribute('uv', floats(node.geometry.getAttribute('uv'), 2).applyMatrix3(material.map.matrix))
    }
    geometry.setIndex(node.geometry.index && Array.from(node.geometry.index.array))
    geometry.applyMatrix4(node.matrixWorld)
    pieces.push({ name: material.name, geometry })
    node.geometry.dispose()
    material.dispose()
  })
  return pieces
}

async function fetchModel(url: string): Promise<Model | null> {
  const response = await modelFiles.fetch(url)
  if (!response.ok) return null
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  const pieces = piecesOf(scene)
  const textured = pieces.some(({ geometry }) => geometry.hasAttribute('uv'))
  return { pieces, atlas: textured && atlas ? await atlas : null }
}

function load(url: string) {
  let found = loading.get(url)
  if (!found) {
    found = fetchModel(url)
      .catch((error: unknown) => {
        console.warn(`[plantModels] Could not load ${url}`, error)
        return null
      })
      .then((model) => {
        files.set(url, model)
        for (const listener of listeners) listener(url)
      })
    loading.set(url, found)
  }
  return found
}

// What a form model's material is multiplied by, or null to hide it. A species with no flowers shows none; one with no
// fruit never loads a fruiting model.
function formTint(name: string, look: PlantLook, foliage: Foliage): THREE.ColorRepresentation | null {
  if (name === 'leaf') return leafColor(look, foliage)
  if (name === 'flower') return look.flower_shape === 'none' ? null : flowerColor(look)
  if (name === 'fruit') return fruitColor(look, 1)
  if (name === 'stem') return BARK
  return 0xffffff
}

const color = new THREE.Color()
const tint = new THREE.Color()
const sized = new THREE.Matrix4()
// A species model is drawn as authored, one mesh per finish. A form model is tinted per material, sized to the plant
// and merged into one mesh, with the tint baked into its vertex colours so every plant shares the one material.
function partsOf(url: string, { pieces }: Model, look: PlantLook, stage: Stage, foliage: Foliage) {
  const form = isForm(url)
  const key = form ? `${url}|${foliage}|${JSON.stringify(look)}` : url
  let found = tinted.get(key)
  if (!found) {
    const { height, spread } = plantSize(look, stage)
    sized.makeScale(spread, height, spread)
    const byFinish = new Map<Finish, THREE.BufferGeometry[]>()
    for (const { name, geometry } of pieces) {
      const shade = form ? formTint(name, look, foliage) : 0xffffff
      if (shade === null) continue
      const shown = form ? geometry.clone().applyMatrix4(sized) : geometry
      if (form) {
        const colors = shown.getAttribute('color')
        tint.set(shade).multiplyScalar(FORM_GAIN)
        for (let i = 0; i < colors.count; i++) color.fromBufferAttribute(colors, i).multiply(tint).toArray(colors.array, i * 3)
      }
      const finish = name.split('-')[1]
      const drawn = form ? FORM_FINISH : (FINISHES.find((known) => known === finish) ?? 'matte')
      byFinish.set(drawn, [...(byFinish.get(drawn) ?? []), shown])
    }
    found = [...byFinish].map(([finish, list]): [Finish, THREE.BufferGeometry] => [finish, list.length > 1 ? mergeGeometries(list) : list[0]])
    tinted.set(key, found)
  }
  return found
}

// The file a plant's model is drawn from, its species' or else its form's: undefined while one it may come from has yet
// to settle, and null when none has a model.
export function plantModelFile(plant: PlantInput, stage: Stage, foliage: Foliage) {
  for (const url of plantModelFiles(plant, stage, foliage)) {
    if (!files.has(url)) return undefined
    if (files.get(url)) return url
  }
  return null
}

// Whether the file at `url`, in settling, gave a plant drawn without its model the model: the file loaded, or it failed
// and the one tried after it had loaded already.
export function modelArrived(plant: PlantInput, stage: Stage, foliage: Foliage, url: string) {
  const tried = plantModelFiles(plant, stage, foliage)
  const from = plantModelFile(plant, stage, foliage)
  return !!from && tried.slice(0, tried.indexOf(from) + 1).includes(url)
}

// The authored model for a plant at a stage: undefined while a file it may come from is still loading, which starts
// it, and null when neither its species nor its form has one.
export function authoredParts(plant: PlantInput, stage: Stage, foliage: Foliage): Authored | null | undefined {
  const url = plantModelFile(plant, stage, foliage)
  if (url === undefined) {
    void plantModelReady(plant, stage, foliage)
    return undefined
  }
  const model = url && files.get(url)
  return url && model ? { parts: partsOf(url, model, lookOf(plant), stage, stage === 'seedling' ? 'leaf' : foliage), atlas: model.atlas } : null
}

// Settles once every file the plant's model may come from has loaded or is known to be missing.
export async function plantModelReady(plant: PlantInput, stage: Stage, foliage: Foliage = 'leaf') {
  for (const url of plantModelFiles(plant, stage, foliage)) {
    await load(url)
    if (files.get(url)) return
  }
}

// Tells `listener` each model file as it settles, loaded or not.
export function onPlantModel(listener: (url: string) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
