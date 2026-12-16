import type { Object3D } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { modelFiles } from './modelFiles'
import type { Body } from './visitors'

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const WINGS = new Map([['LeftWing', -1], ['RightWing', 1]])

export interface VisitorModel {
  body: Object3D
  wings: Object3D[]
  // A frog's or toad's vocal sac, which swells as it calls.
  throat: Object3D | null
}

export interface VisitorAsset {
  create: () => VisitorModel
}

// Kept for the page, as the trees and buildings are, so walking out of a room asks for nothing again. One that could
// not be loaded is asked for again by the next reader.
const assets = new Map<string, Promise<VisitorAsset | null>>()

async function load(key: string): Promise<VisitorAsset | null> {
  try {
    const response = await modelFiles.fetch(`models/visitors/${key}.glb`)
    if (!response.ok) return null
    const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
    return {
      create() {
        const body = scene.clone()
        const wings: Object3D[] = []
        let throat: Object3D | null = null
        body.traverse((part) => {
          if (WINGS.has(part.name)) wings.push(part)
          if (part.name === 'Throat') throat = part
        })
        return { body, wings, throat }
      },
    }
  } catch (error) {
    console.warn(`[visitorModels] Could not load ${key}`, error)
    return null
  }
}

export function visitorAsset(key: string) {
  let found = assets.get(key)
  if (!found) {
    found = load(key).then((asset) => {
      if (!asset) assets.delete(key)
      return asset
    })
    assets.set(key, found)
  }
  return found
}

export function poseVisitor({ wings, throat }: VisitorModel, body: Body, { flap, spread, throat: full }: { flap: number; spread: number; throat: number }) {
  const fold = body === 'bird' ? (1 - spread) / 0.68 : 0
  for (const wing of wings) {
    const side = WINGS.get(wing.name) ?? 1
    wing.rotation.set(0, side * fold * 1.43, side * (flap - fold * 0.4), 'YZX')
  }
  throat?.scale.setScalar(1 + 1.3 * full)
}
