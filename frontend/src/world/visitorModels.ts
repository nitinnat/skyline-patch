import { Material, Mesh, type Object3D, Texture } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Body } from './visitors'

export const VISITOR_MODELS = [
  'great_horned_owl', 'northern_cardinal', 'monarch',
  'american_robin', 'american_goldfinch', 'black_capped_chickadee', 'house_wren', 'song_sparrow',
  'dark_eyed_junco', 'eastern_bluebird', 'blue_jay', 'eastern_screech_owl',
  'eastern_tiger_swallowtail', 'cabbage_white', 'red_admiral', 'painted_lady', 'clouded_sulphur', 'spring_azure', 'mourning_cloak',
  'luna_moth', 'rosy_maple_moth', 'miller_moth', 'winter_moth',
  'honeybee', 'bumblebee', 'flower_fly', 'green_darner',
]

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const WINGS = new Map([['LeftWing', -1], ['RightWing', 1]])

export interface VisitorModel {
  body: Object3D
  wings: Object3D[]
}

export interface VisitorAsset {
  create: () => VisitorModel
  dispose: () => void
}

interface Entry {
  ready: Promise<VisitorAsset | null>
  readers: number
}

const cache = new Map<string, Entry>()

async function load(key: string): Promise<VisitorAsset | null> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}models/visitors/${key}.glb`)
    if (!response.ok) return null
    const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
    return {
      create() {
        const body = scene.clone()
        const wings: Object3D[] = []
        body.traverse((part) => {
          if (WINGS.has(part.name)) wings.push(part)
        })
        return { body, wings }
      },
      dispose() {
        const geometries = new Set<Mesh['geometry']>()
        const materials = new Set<Material>()
        const textures = new Set<Texture>()
        scene.traverse((part) => {
          if (!(part instanceof Mesh)) return
          geometries.add(part.geometry)
          for (const material of [part.material].flat()) materials.add(material)
        })
        for (const material of materials) {
          for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value)
          material.dispose()
        }
        for (const texture of textures) {
          if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close()
          texture.dispose()
        }
        for (const geometry of geometries) geometry.dispose()
      },
    }
  } catch (error) {
    console.warn(`[visitorModels] Could not load ${key}`, error)
    return null
  }
}

export function acquireVisitor(key: string) {
  if (!VISITOR_MODELS.includes(key)) return { ready: Promise.resolve(null), release() {} }
  const entry = cache.get(key) ?? { ready: load(key), readers: 0 }
  cache.set(key, entry)
  entry.readers++
  let released = false
  return {
    ready: entry.ready,
    release() {
      if (released) return
      released = true
      if (--entry.readers > 0) return
      cache.delete(key)
      void entry.ready.then((asset) => asset?.dispose())
    },
  }
}

export function poseVisitor(wings: Object3D[], body: Body, flap: number, spread: number) {
  const fold = body === 'bird' ? (1 - spread) / 0.68 : 0
  for (const wing of wings) {
    const side = WINGS.get(wing.name) ?? 1
    wing.rotation.set(0, side * fold * 1.43, side * (flap - fold * 0.4), 'YZX')
  }
}
