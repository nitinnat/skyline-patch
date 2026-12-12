import * as THREE from 'three'
import type { PotSize } from '../api/types'
import { buildPot, POT_DIMS } from '../world'
import { glazeOf } from '../world/pots'
import { keep } from '../world/shared'
import type { Glaze } from '../world/types'
import { modelParts } from './buildingModels'

// The pots authored in Blender by `assets/pots/rebuild.sh`, in one file kept for the page: a round pot on its saucer for
// each size, and a trough as tall as the medium pot, each in every finish with its soil apart. The trough is laid to a
// footprint by stretching only its straight run, the part inside its `TroughCore`.
interface Vessel {
  finishes: Record<Glaze, THREE.BufferGeometry>
  soil: THREE.BufferGeometry
}
interface PotKit {
  round: Record<PotSize, Vessel>
  trough: Vessel & { core: THREE.Vector3; half: THREE.Vector3 }
}

const FILE = 'models/pots/pots.glb'
// Fired clay is matte and the glazes satin, so none of them reads as plastic.
const ROUGHNESS: Record<Glaze, number> = { terracotta: 0.92, indigo: 0.42, cream: 0.5 }
let kit: PotKit | undefined
let loading: Promise<boolean> | undefined

async function fetchKit(): Promise<PotKit | undefined> {
  const found = await modelParts(FILE)
  if (!found) return undefined
  const piece = (name: string) => {
    const geometry = found.parts.get(name)
    if (!geometry) throw new Error(`${FILE} has no ${name}`)
    return keep(geometry)
  }
  const vessel = (name: string): Vessel => ({
    finishes: { terracotta: piece(`${name}_Terracotta`), indigo: piece(`${name}_Indigo`), cream: piece(`${name}_Cream`) },
    soil: piece(`${name}_Soil`),
  })
  const core = found.scene.getObjectByName('TroughCore')
  if (!core) throw new Error(`${FILE} has no TroughCore`)
  const trough = vessel('Trough')
  const { max } = new THREE.Box3().setFromObject(new THREE.Mesh(trough.finishes.terracotta))
  return { round: { S: vessel('PotS'), M: vessel('PotM'), L: vessel('PotL') }, trough: { ...trough, core: core.position.clone(), half: max } }
}

// Settles, true when the pots have loaded and false when they could not be. The farm waits for it before its first land,
// so a pot built in code shows only when the file could not be had; then the next land asks again.
export function loadPotModels() {
  loading ??= fetchKit()
    .then((found) => {
      kit = found
      return found !== undefined
    })
    .catch((error: unknown) => {
      console.warn('[potModels] Could not load the pots', error)
      return false
    })
    .finally(() => {
      if (!kit) loading = undefined
    })
  return loading
}

const materials = new Map<string, THREE.MeshStandardMaterial>()
// A sheltered pot, under a cloche, is drawn in its own finishes, which snow never dusts.
function finish(roughness: number, sheltered: boolean) {
  const key = `${roughness}-${sheltered}`
  let found = materials.get(key)
  if (!found) {
    found = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness, userData: { sheltered } }))
    materials.set(key, found)
  }
  return found
}

function part(geometry: THREE.BufferGeometry, material: THREE.Material, name = '') {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = name
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

// The trough's corners moved from its own half extents `from` out to `to`, and its straight run inside `core` stretched
// to meet them, so its rim and walls keep their thickness on every side.
function laid(source: THREE.BufferGeometry, core: THREE.Vector3, from: THREE.Vector3, to: THREE.Vector3) {
  const geometry = source.clone()
  const position = geometry.getAttribute('position')
  const along = (v: number, inner: number, wide: number, want: number) =>
    Math.abs(v) <= inner ? (v * (inner + want - wide)) / inner : v + Math.sign(v) * (want - wide)
  for (let i = 0; i < position.count; i++) {
    position.setX(i, along(position.getX(i), core.x, from.x, to.x))
    position.setZ(i, along(position.getZ(i), core.z, from.z, to.z))
  }
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

// A pot's vessel as `scale` would stretch a round pot over its footprint. With the authored pots loaded it is the round
// pot on its saucer when the footprint is square and a trough laid along its longer side when not, uniformly scaled to the
// pot's height; until then, the pot built in code. Its soil, named `soil`, lies where a round pot's would.
export function potVessel(size: PotSize, glaze: number, sheltered = false, [sx, sy, sz]: readonly [number, number, number] = [1, 1, 1]) {
  if (!kit) {
    void loadPotModels()
    const built = buildPot(size, glaze, sheltered)
    built.scale.set(sx, sy, sz)
    return built
  }
  const glazed = glazeOf(glaze)
  const [body, soil] = [finish(ROUGHNESS[glazed], sheltered), finish(1, sheltered)]
  const group = new THREE.Group()
  if (sx === sz) {
    const { finishes, soil: ground } = kit.round[size]
    group.add(part(finishes[glazed], body), part(ground, soil, 'soil'))
    group.scale.set(sx, sy, sz)
    return group
  }
  const { finishes, soil: ground, core, half } = kit.trough
  const fit = (sy * POT_DIMS[size].height) / POT_DIMS.M.height
  const rim = (half.z * POT_DIMS[size].radius) / POT_DIMS.M.radius / fit
  const to = new THREE.Vector3(rim * Math.max(sx, sz), 0, rim * Math.min(sx, sz))
  group.add(part(laid(finishes[glazed], core, half, to), body), part(laid(ground, core, half, to), soil, 'soil'))
  group.scale.setScalar(fit)
  if (sz > sx) group.rotation.y = Math.PI / 2
  return group
}
