import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import type { Placed, Stage } from './broods'
import { modelFiles } from './modelFiles'
import { play, reducedMotion } from './motion'

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
// A full-grown caterpillar is modelled a unit long; on the farm it is about half a visiting butterfly's wingspan.
const SCALE = 0.3
const NODES: Record<Stage, string> = { caterpillar: 'Caterpillar', chrysalis: 'Chrysalis' }

type BroodAsset = Record<Stage, THREE.Object3D>

// Kept for the page, as the visitors are; one that could not be loaded is asked for again by the next reader.
const assets = new Map<string, Promise<BroodAsset | null>>()

async function load(key: string): Promise<BroodAsset | null> {
  try {
    const response = await modelFiles.fetch(`models/broods/${key}.glb`)
    if (!response.ok) return null
    const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
    const caterpillar = scene.getObjectByName(NODES.caterpillar)
    const chrysalis = scene.getObjectByName(NODES.chrysalis)
    return caterpillar && chrysalis ? { caterpillar, chrysalis } : null
  } catch (error) {
    console.warn(`[broodLayer] Could not load ${key}`, error)
    return null
  }
}

function broodAsset(key: string) {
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

// The caterpillars and chrysalises on his plants. Each placing replaces the last once its models are in; a caterpillar
// stretches and bunches slowly as it feeds.
export function createBroodLayer(parent: THREE.Object3D) {
  const group = new THREE.Group()
  group.name = 'Broods'
  parent.add(group)
  let asked = 0
  const feeding: THREE.Object3D[] = []
  const stop = reducedMotion()
    ? () => {}
    : play((t) => {
        feeding.forEach((caterpillar, i) => caterpillar.scale.set(SCALE, SCALE, SCALE * (1 + 0.05 * Math.sin(t * 1.6 + i * 2.1))))
        return true
      })
  return {
    group,
    async place(placed: Placed[]) {
      const ask = ++asked
      const keys = [...new Set(placed.map(({ key }) => key))]
      const loaded = new Map(await Promise.all(keys.map(async (key) => [key, await broodAsset(key)] as const)))
      if (ask !== asked) return
      group.clear()
      feeding.length = 0
      for (const { key, stage, at, turn } of placed) {
        const asset = loaded.get(key)
        if (!asset) continue
        const model = asset[stage].clone()
        model.position.set(at.x, at.y, at.z)
        model.rotation.set(0, turn, 0)
        model.scale.setScalar(SCALE)
        group.add(model)
        if (stage === 'caterpillar') feeding.push(model)
      }
    },
    dispose() {
      asked++
      stop()
      parent.remove(group)
    },
  }
}
