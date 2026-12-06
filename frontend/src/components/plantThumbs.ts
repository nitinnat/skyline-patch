import * as THREE from 'three'
import type { PotSize, Stage } from '../api/types'
import { buildPlant, buildPot, soilHeight } from '../world'
import { glazeOf } from '../world/pots'
import type { PlantInput } from '../world/plants'

export interface ThumbPlant extends PlantInput {
  stage: Stage
}

const SIZE = 256
const KEEP = 96
const cache = new Map<string, string>()
let rig: { renderer: THREE.WebGLRenderer; scene: THREE.Scene; camera: THREE.PerspectiveCamera } | null | undefined

function setUp() {
  if (rig !== undefined) return rig
  try {
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.domElement.addEventListener('webglcontextlost', () => {
      renderer.dispose()
      rig = undefined
    })
    renderer.setSize(SIZE, SIZE)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.outputColorSpace = THREE.SRGBColorSpace
    const scene = new THREE.Scene()
    scene.add(new THREE.HemisphereLight(0xfff4e0, 0x6b5a48, 1.6))
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.4)
    sun.position.set(2, 4, 3)
    scene.add(sun)
    const fill = new THREE.DirectionalLight(0xd8e6ff, 0.6)
    fill.position.set(-3, 1.5, -1)
    scene.add(fill)
    rig = { renderer, scene, camera: new THREE.PerspectiveCamera(28, 1, 0.01, 50) }
  } catch {
    rig = null
  }
  return rig
}

export function plantThumb(plants: ThumbPlant[], size: PotSize | null, glaze = 0): string | null {
  const key = JSON.stringify([plants.map(({ model, form, look, stage }) => [model, form, look, stage]), size, glazeOf(glaze)])
  return modelThumb(key, () => {
    const group = new THREE.Group()
    const base = size ? soilHeight(size) : 0
    if (size) group.add(buildPot(size, glaze))
    plants.forEach((plant, index) => {
      const model = buildPlant(plant, plant.stage)
      const spread = plants.length > 1 ? (index / (plants.length - 1) - 0.5) * 0.36 : 0
      model.position.set(spread, base, 0)
      model.scale.setScalar(plants.length > 1 ? 0.8 : 1)
      group.add(model)
    })
    return group
  })
}

// A model drawn once, turned a little and lit from the front, as a picture kept by `key`.
export function modelThumb(key: string, build: () => THREE.Object3D): string | null {
  const known = cache.get(key)
  if (known) {
    cache.delete(key)
    cache.set(key, known)
    return known
  }
  const r = setUp()
  if (!r) return null
  const group = build()
  group.rotation.y = -0.5
  r.scene.add(group)
  const box = new THREE.Box3().setFromObject(group)
  const centre = box.getCenter(new THREE.Vector3())
  const radius = box.getSize(new THREE.Vector3()).length() / 2
  const distance = (radius / Math.sin(THREE.MathUtils.degToRad(r.camera.fov / 2))) * 0.82
  r.camera.position.set(centre.x, centre.y + distance * 0.42, centre.z + distance * 0.9)
  r.camera.lookAt(centre)
  r.renderer.render(r.scene, r.camera)
  const url = r.renderer.domElement.toDataURL('image/png')
  r.scene.remove(group)
  cache.set(key, url)
  const [oldest] = cache.keys()
  if (cache.size > KEEP) cache.delete(oldest)
  return url
}
