import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelFiles } from '../world/modelFiles'
import { floats } from '../world/plantModels'
import { finishMaterial } from '../world/plants/kit'
import { keep } from '../world/shared'
import type { Glow, Sign } from './farmModels'
import { shadowChild } from './slim'

// The parts of a model that light up in the evening, each named for the node it is in, and what draws it.
const LIT = ['Window', 'Lamp'] as const
type Lit = (typeof LIT)[number]
const litBy = (glow: Glow): Record<Lit, THREE.Material> => ({ Window: glow.window, Lamp: glow.lamp })

// A building authored in Blender (`assets/buildings`), as its file names it: the painted `Body`, the plain `Shadow`
// hull it casts its shadow from, its lit glass, the `Sign` plate its name is painted over and the `Light` its lamp
// throws. The body is drawn with the paint the cottage's vertex-coloured parts share.
interface Asset {
  body: THREE.BufferGeometry
  shadow: THREE.BufferGeometry
  glass: [Lit, THREE.BufferGeometry][]
  sign: THREE.Box3 | null
  light: THREE.Vector3 | null
}

const PAINT = finishMaterial('matte', false)
const LAMP = { peak: 9, reach: 9 }
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const assets = new Map<string, Asset>()
const loading = new Map<string, Promise<void>>()
const watchers = new Set<(name: string) => void>()

async function fetchAsset(name: string): Promise<Asset | null> {
  const file = `models/buildings/${name}.glb`
  const response = await modelFiles.fetch(file)
  if (!response.ok) return null
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  scene.updateMatrixWorld(true)
  const parts = new Map<string, THREE.BufferGeometry>()
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh) || !node.parent) return
    const geometry = new THREE.BufferGeometry()
    for (const attribute of ['position', 'normal', 'color'])
      if (node.geometry.hasAttribute(attribute)) geometry.setAttribute(attribute, floats(node.geometry.getAttribute(attribute), 3))
    geometry.setIndex(node.geometry.index && Array.from(node.geometry.index.array))
    parts.set(node.parent.name, keep(geometry.applyMatrix4(node.matrixWorld)))
    node.geometry.dispose()
    for (const material of [node.material].flat()) material.dispose()
  })
  const body = parts.get('Body')
  const shadow = parts.get('Shadow')
  if (!body || !shadow) throw new Error(`${file} has no Body or no Shadow`)
  const plate = parts.get('Sign')
  plate?.computeBoundingBox()
  plate?.dispose()
  return {
    body,
    shadow,
    glass: LIT.flatMap((part): [Lit, THREE.BufferGeometry][] => {
      const geometry = parts.get(part)
      return geometry ? [[part, geometry]] : []
    }),
    sign: plate?.boundingBox ?? null,
    light: scene.getObjectByName('Light')?.getWorldPosition(new THREE.Vector3()) ?? null,
  }
}

// Settles once the building's model has loaded or could not be. One that could not be is asked for again next time.
export function buildingModelReady(name: string) {
  let found = loading.get(name)
  if (!found) {
    found = fetchAsset(name)
      .catch((error: unknown) => {
        console.warn(`[buildingModels] Could not load ${name}`, error)
        return null
      })
      .then((asset) => {
        if (!asset) return void loading.delete(name)
        assets.set(name, asset)
        for (const watcher of watchers) watcher(name)
      })
    loading.set(name, found)
  }
  return found
}

// The authored model of the building `name`, its sign painted by `sign`: undefined until its file has loaded, which
// asking starts, so whoever asks draws the building some other way meanwhile.
export function authoredBuilding(name: string, glow: Glow, sign: Sign) {
  const asset = assets.get(name)
  if (!asset) {
    void buildingModelReady(name)
    return undefined
  }
  const group = new THREE.Group()
  const body = new THREE.Mesh(asset.body, PAINT)
  shadowChild(body, asset.shadow)
  const lit = litBy(glow)
  group.add(body, ...asset.glass.map(([part, geometry]) => new THREE.Mesh(geometry, lit[part])))
  if (asset.sign) {
    const { x, y } = asset.sign.getSize(new THREE.Vector3())
    const plate = sign(name[0].toUpperCase() + name.slice(1), x, y)
    asset.sign.getCenter(plate.position)
    group.add(plate)
  }
  for (const mesh of group.children) mesh.receiveShadow = true
  if (asset.light) glow.light(group, asset.light.x, asset.light.y, asset.light.z, LAMP.peak, LAMP.reach)
  return group
}

// Tells `watcher` the name of each building as its model loads. When the last watcher leaves, every loaded model's
// buffers are freed from the graphics card; the models stay, and upload again when a farm next draws them.
export function watchBuildingModels(watcher: (name: string) => void) {
  watchers.add(watcher)
  return () => {
    watchers.delete(watcher)
    if (watchers.size) return
    for (const { body, shadow, glass } of assets.values()) for (const geometry of [body, shadow, ...glass.map(([, pane]) => pane)]) geometry.dispose()
  }
}
