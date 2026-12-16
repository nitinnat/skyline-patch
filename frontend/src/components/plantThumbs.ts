import * as THREE from 'three'
import type { PotSize, Stage } from '../api/types'
import { loadPotModels, potVessel } from '../farm/potModels'
import { buildPlant, foliageFor, soilHeight } from '../world'
import { createLightRig, lightFor } from '../world/light'
import { plantModelReady } from '../world/plantModels'
import { glazeOf } from '../world/pots'
import type { Foliage, PlantInput } from '../world/plants'
import type { SeasonNow } from '../world/season'
import { letGo } from '../world/shared'
import type { SunPhase } from '../world/sun'

// A plant that is in the garden has its id, which its leaves turn by through the season.
export interface ThumbPlant extends PlantInput {
  id?: number
  stage: Stage
  deciduous?: boolean
}

// How much of the picture a snug model spans, along the side it fills.
const FILL = 0.92

// Pictures are lit as the farm is at a summer noon, the sun behind the camera, so a plant's leaves are the colour they
// are on the farm by day.
const NOON: SunPhase = { elevation: 50, azimuth: 180, phase: 'day', day: 1, dusk: 0, night: 0 }
// The farm's room environment lights a plant from all round; a picture has no environment, so it stands in as an even
// light this many times the environment's strength.
const ROOM = 3

const SIZE = 256
const KEEP = 96
const cache = new Map<string, string>()
let rig: { renderer: THREE.WebGLRenderer; studio: THREE.Scene; noon: THREE.Scene; camera: THREE.PerspectiveCamera } | null | undefined

// The browser may take the context away at any time, for one thing when a page holds too many, and a picture drawn
// before the renderer hears of it comes out blank. A lost context is dropped and the next picture gets a fresh one.
function setUp() {
  if (rig?.renderer.getContext().isContextLost()) {
    rig.renderer.dispose()
    rig = undefined
  }
  if (rig !== undefined) return rig
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setSize(SIZE, SIZE)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.outputColorSpace = THREE.SRGBColorSpace
    const studio = new THREE.Scene()
    studio.add(new THREE.HemisphereLight(0xfff4e0, 0x6b5a48, 1.6))
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4)
    sun.position.set(2, 4, 3)
    studio.add(sun)
    const fill = new THREE.DirectionalLight(0xd8e6ff, 0.6)
    fill.position.set(-3, 1.5, -1)
    studio.add(fill)
    const noon = new THREE.Scene()
    const light = lightFor(NOON)
    createLightRig(noon).apply(light)
    noon.add(new THREE.AmbientLight(0xffffff, light.env * ROOM))
    rig = { renderer, studio, noon, camera: new THREE.PerspectiveCamera(28, 1, 0.01, 50) }
  } catch {
    rig = null
  }
  return rig
}

export interface PlantThumbOptions {
  // The season on the farm, for plants of the garden to wear the leaves they have there. Without it, as for a plant
  // not yet planted, they are in summer leaf.
  season?: SeasonNow
  // Frames the plants by their own shape, to fill a picture that stands on its own card.
  snug?: boolean
}

// The plants in their pot, or on their own with no `size`.
export async function plantThumb(plants: ThumbPlant[], size: PotSize | null, glaze = 0, { season, snug }: PlantThumbOptions = {}): Promise<string | null> {
  const foliage = plants.map(({ id, deciduous = false }): Foliage => (season && id !== undefined ? foliageFor({ id, deciduous }, season) : 'leaf'))
  const [authored] = await Promise.all([size && loadPotModels(), ...plants.map((plant, k) => plantModelReady(plant, plant.stage, foliage[k]))])
  const key = JSON.stringify([plants.map(({ catalogue_key, model, form, look, stage }, k) => [catalogue_key, model, form, look, stage, foliage[k]]), size, glazeOf(glaze), snug, authored])
  const build = () => {
    const group = new THREE.Group()
    const base = size ? soilHeight(size) : 0
    if (size) group.add(potVessel(size, glaze))
    plants.forEach((plant, index) => {
      const model = buildPlant(plant, plant.stage, foliage[index])
      const spread = plants.length > 1 ? (index / (plants.length - 1) - 0.5) * 0.36 : 0
      model.position.set(spread, base, 0)
      model.scale.setScalar(plants.length > 1 ? 0.8 : 1)
      group.add(model)
    })
    return group
  }
  return modelThumb(key, build, { snug, noon: true, free: letGo })
}

// A plant in flower seen from straight above, as it would lie flat in a press.
const ABOVE = new THREE.Vector3(0, 1, 0.05).normalize()
export async function pressedThumb(plant: PlantInput): Promise<string | null> {
  await plantModelReady(plant, 'blooming', 'leaf')
  const key = JSON.stringify(['pressed', plant.catalogue_key, plant.model, plant.form, plant.look])
  return modelThumb(key, () => buildPlant(plant, 'blooming'), { snug: true, noon: true, toward: ABOVE, free: letGo })
}

const FRONT = new THREE.Vector3(0, 0.42, 0.9).normalize()
const right = new THREE.Vector3()
const up = new THREE.Vector3()
const point = new THREE.Vector3()

// Stands the camera along `toward` from `centre`, as near as keeps the model within `fill` of the picture: measured on
// its own points, as the box round a turned model is wider than the model.
function standSnug(camera: THREE.PerspectiveCamera, model: THREE.Object3D, centre: THREE.Vector3, toward: THREE.Vector3, fill: number, below: number) {
  camera.position.copy(centre).add(toward)
  camera.lookAt(centre)
  camera.updateMatrixWorld()
  right.setFromMatrixColumn(camera.matrixWorld, 0)
  up.setFromMatrixColumn(camera.matrixWorld, 1)
  const spread = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * fill
  let distance = 0
  model.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    const positions = part.geometry.getAttribute('position')
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld)
      if (point.y > below) continue
      point.sub(centre)
      distance = Math.max(distance, point.dot(toward) + Math.max(Math.abs(point.dot(right)) / camera.aspect, Math.abs(point.dot(up))) / spread)
    }
  })
  camera.position.copy(centre).addScaledVector(toward, distance)
}

interface ThumbOptions {
  // Frees what the model owns, once it is drawn.
  free?: (model: THREE.Object3D) => void
  // Frames the model by its own shape so it fills the picture, where the default leaves room for a shadow under it.
  snug?: boolean
  // A wider picture, its width over its height, for a model wider than it stands.
  aspect?: number
  // Which way the camera looks back at a snug model from, where the default looks a little down on it.
  toward?: THREE.Vector3
  // How much of the picture a snug model spans, where the default all but fills it.
  fill?: number
  // Frames a snug model by what stands below this height, leaving what rises above it, such as a stove's flue, to run
  // off the top of the picture.
  below?: number
  // Lit as the farm is at a summer noon, for a plant to wear the leaf colour it has there, where the default is a warm
  // studio light from the side.
  noon?: boolean
}

// A model drawn once, turned a little and lit from the front, as a picture kept by `key`. A picture the lost context
// left blank is drawn once more on a fresh one, and never kept.
export function modelThumb(key: string, build: () => THREE.Object3D, options: ThumbOptions = {}, again = true): string | null {
  const known = cache.get(key)
  if (known) {
    cache.delete(key)
    cache.set(key, known)
    return known
  }
  const r = setUp()
  if (!r) return null
  const { aspect = 1 } = options
  r.renderer.setSize(Math.round(SIZE * aspect), SIZE)
  r.camera.aspect = aspect
  const group = build()
  group.rotation.y = -0.5
  const scene = options.noon ? r.noon : r.studio
  scene.add(group)
  const box = new THREE.Box3().setFromObject(group, options.snug)
  const { below = Infinity } = options
  box.max.y = Math.min(box.max.y, below)
  const centre = box.getCenter(new THREE.Vector3())
  const radius = box.getSize(new THREE.Vector3()).length() / 2
  if (options.snug) standSnug(r.camera, group, centre, options.toward ?? FRONT, options.fill ?? FILL, below)
  else {
    const distance = (radius / Math.sin(THREE.MathUtils.degToRad(r.camera.fov / 2))) * 0.82
    r.camera.position.set(centre.x, centre.y + distance * 0.42, centre.z + distance * 0.9)
  }
  r.camera.lookAt(centre)
  r.camera.far = r.camera.position.distanceTo(centre) + radius
  r.camera.updateProjectionMatrix()
  r.renderer.render(scene, r.camera)
  const url = r.renderer.domElement.toDataURL('image/png')
  scene.remove(group)
  options.free?.(group)
  if (r.renderer.getContext().isContextLost()) return again ? modelThumb(key, build, options, false) : null
  cache.set(key, url)
  const [oldest] = cache.keys()
  if (cache.size > KEEP) cache.delete(oldest)
  return url
}
