import type { Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Stage } from '../api/types'
import type { PlantInput } from './plants'
import type { Foliage } from './plants/seasonal'

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const cache = new Map<string, Promise<Object3D | null>>()

async function fetchScene(url: string): Promise<Object3D | null> {
  try {
    const response = await fetch(new URL(`${import.meta.env.BASE_URL}${url}`, location.href))
    if (!response.ok) return null
    const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
    return scene
  } catch {
    return null
  }
}

function load(url: string) {
  let found = cache.get(url)
  if (!found) {
    found = fetchScene(url)
    cache.set(url, found)
  }
  return found
}

// Bare winter wood is the dormant model, a blossoming deciduous plant the blooming one with no fruit, and the rest
// fruit while blooming, as the procedural plant does.
export function plantModelUrls({ catalogue_key, form }: PlantInput, stage: Stage, foliage: Foliage) {
  const season = foliage === 'bare' ? 'dormant' : foliage === 'blossom' ? 'blooming' : stage
  const names = season === 'blooming' && foliage !== 'blossom' ? [`${season}-fruit`, season] : [season]
  const sources = [catalogue_key && `plants/${catalogue_key}`, `plants/forms/${form}`]
  return sources.flatMap((source) => (source ? names.map((name) => `models/${source}/${name}.glb`) : []))
}

// The authored model for a plant at a stage, or null when neither its species nor its form has one. Each file loads
// once and every plant gets a clone that shares its geometry and materials.
export async function authoredPlant(plant: PlantInput, stage: Stage, foliage: Foliage) {
  for (const url of plantModelUrls(plant, stage, foliage)) {
    const scene = await load(url)
    if (scene) return scene.clone(true)
  }
  return null
}
