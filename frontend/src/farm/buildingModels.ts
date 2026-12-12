import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelFiles } from '../world/modelFiles'
import { floats } from '../world/plantModels'
import { keep } from '../world/shared'
import { type Glow, type Sign, TINT } from './farmModels'
import { shadowChild } from './slim'

// The buildings authored in Blender by `assets/buildings/rebuild.sh`, each a file under `models/buildings`.
const AUTHORED = ['shed', 'shop', 'cottage', 'greenhouse']

// The parts of a model that light up in the evening, each named for the node it is in.
export const LIT = ['Window', 'Lamp', 'Lantern'] as const

// A building as its file names it: the painted `Body`, the plain `Shadow` hull it casts its shadow from, every part by
// its node's name (those two, its lit glass, the cottage's upgrades, the greenhouse's clear `Glass` and its seed `Tray`),
// the `Sign` plate its name is painted over and the `Light` its lamp throws.
export interface BuildingAsset {
  body: THREE.BufferGeometry
  shadow: THREE.BufferGeometry
  parts: Map<string, THREE.BufferGeometry>
  sign: THREE.Box3 | null
  light: THREE.Vector3 | null
}

const LAMP = { peak: 9, reach: 9 }
// A building's painted body, in the finish of the farm's small parts, with snow lying deep on its roof.
export const PAINTED = keep(TINT.clone())
PAINTED.userData.buried = true
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const assets = new Map<string, BuildingAsset>()
const loading = new Map<string, Promise<void>>()

// The parts of an authored model file by the name of the node each hangs under, unnamed, in the model's own space, and
// the scene they were read from for its anchors; null when the file cannot be had.
export async function modelParts(file: string) {
  const response = await modelFiles.fetch(file)
  if (!response.ok) return null
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  scene.updateMatrixWorld(true)
  const parts = new Map<string, THREE.BufferGeometry>()
  scene.traverse((part) => {
    for (const node of part.children) {
      if (!(node instanceof THREE.Mesh)) continue
      const geometry = new THREE.BufferGeometry()
      for (const attribute of ['position', 'normal', 'color'])
        if (node.geometry.hasAttribute(attribute)) geometry.setAttribute(attribute, floats(node.geometry.getAttribute(attribute), 3))
      geometry.setIndex(node.geometry.index && Array.from(node.geometry.index.array))
      parts.set(part.name, geometry.applyMatrix4(node.matrixWorld))
      for (const material of [node.material].flat()) material.dispose()
    }
  })
  return { scene, parts }
}

// The models under `folder` by key, each read once with its parts kept for the page. A file with no parts or that
// cannot be had is warned of under `tag` and asked for again by the next `ready`.
export function partsLoader<K extends string>(folder: string, tag: string) {
  const models = new Map<K, Map<string, THREE.BufferGeometry>>()
  const loading = new Map<K, Promise<void>>()

  async function fetchModel(key: K) {
    try {
      const found = await modelParts(`${folder}/${key}.glb`)
      if (found?.parts.size) {
        for (const geometry of found.parts.values()) keep(geometry)
        models.set(key, found.parts)
      }
    } catch (error) {
      console.warn(`[${tag}] Could not load ${key}`, error)
    }
    if (!models.has(key)) loading.delete(key)
  }

  return {
    parts: (key: K) => models.get(key),
    ready(key: K) {
      let found = loading.get(key)
      if (!found) {
        found = fetchModel(key)
        loading.set(key, found)
      }
      return found
    },
  }
}

async function fetchAsset(name: string): Promise<BuildingAsset | null> {
  const file = `models/buildings/${name}.glb`
  const found = await modelParts(file)
  if (!found) return null
  const { scene, parts } = found
  const body = parts.get('Body')
  const shadow = parts.get('Shadow')
  if (!body || !shadow) throw new Error(`${file} has no Body or no Shadow`)
  const plate = parts.get('Sign')
  plate?.computeBoundingBox()
  return {
    body,
    shadow,
    parts,
    sign: plate?.boundingBox ?? null,
    light: scene.getObjectByName('Light')?.getWorldPosition(new THREE.Vector3()) ?? null,
  }
}

// Settles once the building's model has loaded or could not be. One that could not be is asked for again by the next
// land that would have drawn it, and stands on the land after that.
export function buildingModelReady(name: string) {
  let found = loading.get(name)
  if (!found) {
    found = fetchAsset(name)
      .catch((error: unknown) => {
        console.warn(`[buildingModels] Could not load ${name}`, error)
        return null
      })
      .then((asset) => {
        if (asset) assets.set(name, asset)
        else loading.delete(name)
      })
    loading.set(name, found)
  }
  return found
}

// Settles once every authored building has loaded or could not be. The farm waits for it before its first land is
// built, so the buildings built in code show only when a file could not be had. The models are kept for the life of
// the page: each land frees the buffers it drew them from, and the next draws them again.
export const loadBuildingModels = () => Promise.all(AUTHORED.map(buildingModelReady))

// The loaded model of the building `name`, or undefined while it has none, which it then asks for.
export function buildingAsset(name: string) {
  const asset = assets.get(name)
  if (!asset) void buildingModelReady(name)
  return asset
}

// A building drawn from its parts: the painted body casting its shadow from the plain hull, its glass lit in the
// evening, its windows by `windows`, and its lamp's light thrown from `light`.
export function assembleBuilding({ body, shadow, parts, light }: Pick<BuildingAsset, 'body' | 'shadow' | 'parts' | 'light'>, glow: Glow, windows = glow.window) {
  const group = new THREE.Group()
  const painted = new THREE.Mesh(body, PAINTED)
  shadowChild(painted, shadow)
  const lit = { Window: windows, Lamp: glow.lamp, Lantern: glow.lantern }
  group.add(painted, ...LIT.flatMap((role) => {
    const glass = parts.get(role)
    return glass ? [new THREE.Mesh(glass, lit[role])] : []
  }))
  for (const mesh of group.children) mesh.receiveShadow = true
  if (light) glow.light(group, light.x, light.y, light.z, LAMP.peak, LAMP.reach)
  return group
}

// The authored model of the building `name`, its sign painted by `sign`, or undefined when it has none to draw.
export function authoredBuilding(name: string, glow: Glow, sign: Sign) {
  const asset = buildingAsset(name)
  if (!asset) return undefined
  const group = assembleBuilding(asset, glow)
  if (asset.sign) {
    const { x, y } = asset.sign.getSize(new THREE.Vector3())
    const plate = sign(name[0].toUpperCase() + name.slice(1), x, y)
    asset.sign.getCenter(plate.position)
    plate.receiveShadow = true
    group.add(plate)
  }
  return group
}
