import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Stage } from '../api/types'
import type { Finish } from './plants/kit'
import { FORM_DEFAULTS } from './plants/looks'
import type { Foliage } from './plants/seasonal'
import type { PlantInput } from './plants'
import { FORMS } from './types'

type Part = 'leaf' | 'flower' | 'fruit' | 'plant'
interface Piece {
  part: Part
  finish: Finish
  geometry: THREE.BufferGeometry
}
export type Parts = [Finish, THREE.BufferGeometry][]

const FINISHES: Finish[] = ['matte', 'waxy', 'gloss', 'petal']
const PARTS: Part[] = ['leaf', 'flower', 'fruit', 'plant']
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const files = new Map<string, Piece[] | null>()
const loading = new Map<string, Promise<void>>()
const tinted = new Map<string, Parts>()
const listeners = new Set<() => void>()

// Bare winter wood is the dormant model and spring blossom the blooming one without fruit. Grown plants try their
// fruiting model first while blooming, as the procedural plant fruits as it flowers, and their autumn model in autumn.
export function plantModelUrls({ catalogue_key, form }: PlantInput, stage: Stage, foliage: Foliage) {
  const shown = foliage === 'bare' ? 'dormant' : foliage === 'blossom' ? 'blooming' : stage
  const names = [
    ...(foliage === 'autumn' && stage !== 'seedling' ? ['autumn'] : []),
    ...(shown === 'blooming' && foliage !== 'blossom' ? ['blooming-fruit'] : []),
    shown,
  ]
  const sources = [...(catalogue_key ? [catalogue_key] : []), `forms/${form}`]
  return sources.flatMap((source) => names.map((name) => `models/plants/${source}/${name}.glb`))
}

// Each mesh's material is named for its part and finish, such as `leaf-waxy`; its vertices carry their own colours.
function piecesOf(scene: THREE.Object3D): Piece[] {
  scene.updateMatrixWorld(true)
  const pieces: Piece[] = []
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const [part, finish] = [node.material].flat()[0].name.split('-')
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color']) {
      const from = node.geometry.getAttribute(name)
      const values = new Float32Array(from.count * 3)
      for (let i = 0; i < from.count; i++) values.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3)
      geometry.setAttribute(name, new THREE.BufferAttribute(values, 3))
    }
    geometry.setIndex(node.geometry.index && Array.from(node.geometry.index.array))
    geometry.applyMatrix4(node.matrixWorld)
    pieces.push({
      part: PARTS.find((known) => known === part) ?? 'plant',
      finish: FINISHES.find((known) => known === finish) ?? 'matte',
      geometry,
    })
    node.geometry.dispose()
  })
  return pieces
}

async function fetchPieces(url: string) {
  const response = await fetch(new URL(`${import.meta.env.BASE_URL}${url}`, location.href))
  if (!response.ok) return null
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  return piecesOf(scene)
}

function load(url: string) {
  let found = loading.get(url)
  if (!found) {
    found = fetchPieces(url).then(
      (pieces) => {
        files.set(url, pieces)
        if (pieces) for (const listener of listeners) listener()
      },
      (error: unknown) => {
        console.warn(`[plantModels] Could not load ${url}`, error)
        files.set(url, null)
      },
    )
    loading.set(url, found)
  }
  return found
}

const color = new THREE.Color()
// A form model is painted in its form's default look, so a species is tinted by how its colours differ from it.
function tintsFor({ form, look }: PlantInput): Partial<Record<Part, THREE.Color>> {
  const known = FORMS.find((id) => id === form)
  if (!known || !look) return {}
  const base = FORM_DEFAULTS[known].look
  const ratio = (to?: string | null, from?: string | null) => {
    if (!to || !from || to === from) return undefined
    const [target, origin] = [new THREE.Color(to), new THREE.Color(from)]
    return new THREE.Color(target.r / origin.r, target.g / origin.g, target.b / origin.b)
  }
  return { leaf: ratio(look.leaf_color, base.leaf_color), flower: ratio(look.flower_color, base.flower_color), fruit: ratio(look.fruit_color, base.fruit_color) }
}

function partsOf(url: string, pieces: Piece[], tints: Partial<Record<Part, THREE.Color>>) {
  const key = `${url}|${JSON.stringify(tints)}`
  let found = tinted.get(key)
  if (!found) {
    const byFinish = new Map<Finish, THREE.BufferGeometry[]>()
    for (const { part, finish, geometry } of pieces) {
      const tint = tints[part]
      const shaded = tint ? geometry.clone() : geometry
      if (tint) {
        const colors = shaded.getAttribute('color')
        for (let i = 0; i < colors.count; i++) color.fromBufferAttribute(colors, i).multiply(tint).toArray(colors.array, i * 3)
      }
      byFinish.set(finish, [...(byFinish.get(finish) ?? []), shaded])
    }
    found = [...byFinish].map(([finish, list]): [Finish, THREE.BufferGeometry] => [finish, list.length > 1 ? mergeGeometries(list) : list[0]])
    tinted.set(key, found)
  }
  return found
}

// The authored model for a plant at a stage, from its species or else its form: undefined while a file it may come
// from is still loading, which starts it, and null when neither has one.
export function authoredParts(plant: PlantInput, stage: Stage, foliage: Foliage): Parts | null | undefined {
  const isSpecies = (url: string) => !url.includes('/forms/')
  for (const url of plantModelUrls(plant, stage, foliage)) {
    if (!files.has(url)) {
      void plantModelReady(plant, stage, foliage)
      return undefined
    }
    const pieces = files.get(url)
    if (pieces) return partsOf(url, pieces, isSpecies(url) ? {} : tintsFor(plant))
  }
  return null
}

// Settles once every file the plant's model may come from has loaded or is known to be missing.
export async function plantModelReady(plant: PlantInput, stage: Stage, foliage: Foliage = 'leaf') {
  for (const url of plantModelUrls(plant, stage, foliage)) {
    await load(url)
    if (files.get(url)) return
  }
}

export function onPlantModel(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
