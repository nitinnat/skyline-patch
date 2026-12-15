import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Joints } from './heroAnim'
import { modelFiles } from './modelFiles'
import { keep } from './shared'
import type { Outfit } from './types'

// The gardener's skeleton. Every bone is unturned in the bind pose, where he stands with his arms a little out from
// his sides, so a joint's angle is a plain turn about his own axes: x swings a limb forward and back, z out and in.
const SIDES = [-1, 1] as const
const BONES = [
  ['root', null, 0, 0, 0],
  ['hips', 'root', 0, 0.8, 0],
  ['neck', 'hips', 0, 0.415, -0.012],
  ['head', 'neck', 0, 0.06, 0.004],
  ['eyes', 'head', 0, 0.0985, 0.088],
  ...SIDES.flatMap(
    (side) =>
      [
        [`arm${side}`, 'hips', side * 0.17, 0.365, -0.008],
        [`forearm${side}`, `arm${side}`, side * 0.072, -0.234, 0],
        [`hand${side}`, `forearm${side}`, side * 0.064, -0.205, 0],
        [`thigh${side}`, 'hips', side * 0.085, -0.03, 0],
        [`shin${side}`, `thigh${side}`, 0, -0.37, 0],
        [`foot${side}`, `shin${side}`, 0, -0.335, 0],
      ] as const,
  ),
  ['can', 'hand-1', -0.022, -0.072, 0.015],
] as const

const HIPS = 0.8
// From his hip joints to the soles of his feet.
const LEG = 0.77
// How far out from straight down his arms hang in the bind pose.
const ARMS_OUT = Math.atan2(0.072, 0.234)
// The idle sway lifts him; a walk's bounce is his legs' own, so no more than this of it is added.
const SWAY = 0.008
const FLAT = 0.7
// The poses swing a leg as far as the short-legged figure built in code needs; his long legs take less of it.
const STRIDE = 0.72
const SPOUT = new THREE.Vector3(0, -0.009, 0.2)
const GONE = 1e-4

const FILE = 'models/hero/hero.glb'
const PARTS = ['Head', 'Beard', 'Can', 'Everyday', 'Weekend', 'Gardening'] as const
const OUTFITS: Record<Outfit, (typeof PARTS)[number]> = { everyday: 'Everyday', weekend: 'Weekend', gardening: 'Gardening' }
type Model = Map<string, THREE.BufferGeometry>

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const material = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }))
const at = new THREE.Vector3()
const UNTURNED = new THREE.Quaternion()
let loading: Promise<Model | undefined> | undefined

// The authored gardener's parts, their joints renumbered in the order of BONES. The file's skeleton must be this one at
// rest, so every pose drives it as it was sculpted to be driven.
async function fetchHero() {
  const response = await modelFiles.fetch(FILE)
  if (!response.ok) return undefined
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  const model: Model = new Map()
  for (const name of PARTS) {
    const mesh = scene.getObjectByName(name)
    if (!(mesh instanceof THREE.SkinnedMesh)) throw new Error(`${FILE} has no skinned ${name}`)
    const joints = mesh.skeleton.bones.map((bone) =>
      BONES.findIndex(
        ([bone_, parent, x, y, z]) =>
          bone_ === bone.name &&
          (parent === null || bone.parent?.name === parent) &&
          bone.position.distanceTo(at.set(x, y, z)) < 1e-4 &&
          bone.quaternion.angleTo(UNTURNED) < 1e-4,
      ),
    )
    if (joints.length !== BONES.length || new Set(joints).size !== BONES.length || joints.includes(-1))
      throw new Error(`${FILE} is not rigged on the gardener's skeleton`)
    const { array } = mesh.geometry.getAttribute('skinIndex')
    for (let i = 0; i < array.length; i++) array[i] = joints[array[i]]
    model.set(name, mesh.geometry)
  }
  return model
}

// Settles once the authored gardener has loaded or could not be, and then asks again the next time. The farm waits for
// it, so the figure built in code shows only when the file could not be had.
export function loadHeroModel() {
  loading ??= fetchHero()
    .catch((error: unknown) => console.warn('[heroBody] Could not load the gardener', error))
    .then((found) => {
      if (!found) loading = undefined
      return found || undefined
    })
  return loading
}

const whole = new Map<string, THREE.BufferGeometry>()
function geometryFor(model: Model, outfit: Outfit, beard: boolean) {
  const key = `${outfit} ${beard}`
  let found = whole.get(key)
  if (!found) {
    const parts = ['Head', ...(beard ? ['Beard'] : []), OUTFITS[outfit], 'Can'].map((name) => model.get(name))
    found = keep(mergeGeometries(parts.filter((part) => part !== undefined)))
    whole.set(key, found)
  }
  return found
}

// What draws the gardener and takes his poses, whether sculpted or built in code.
export interface Figure {
  root: THREE.Object3D
  // The mesh the face fill light follows, and where his face is.
  face: THREE.Mesh
  faceAt: THREE.Vector3
  pose(joints: Joints, waving: boolean): void
  blink(shut: boolean): void
  // Where the can pours from, in the world.
  spout(into: THREE.Vector3): THREE.Vector3
}

export function sculptedFigure(model: Model, outfit: Outfit, beard: boolean): Figure {
  const bones = BONES.map(([name, , x, y, z]) => {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.set(x, y, z)
    return bone
  })
  const bone = (name: string) => bones[BONES.findIndex(([found]) => found === name)]
  BONES.forEach(([, parent], i) => parent && bone(parent).add(bones[i]))
  const mesh = new THREE.SkinnedMesh(geometryFor(model, outfit, beard), material)
  mesh.add(bones[0])
  mesh.bind(new THREE.Skeleton(bones))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  const root = new THREE.Group()
  root.add(mesh)
  // The skeleton's bone texture is his alone, and goes when he is taken out of his scene.
  root.addEventListener('removed', () => mesh.skeleton.dispose())

  const [hips, neck, head, eyes, can] = ['hips', 'neck', 'head', 'eyes', 'can'].map(bone)
  const limbs = SIDES.map((side) => ({
    side,
    arm: bone(`arm${side}`),
    forearm: bone(`forearm${side}`),
    thigh: bone(`thigh${side}`),
    shin: bone(`shin${side}`),
    foot: bone(`foot${side}`),
  }))

  return {
    root,
    face: mesh,
    faceAt: new THREE.Vector3(0, 1.37, 0),
    pose(j, waving) {
      const swings = [j.legL * STRIDE, j.legR * STRIDE]
      const knees = [j.kneeL, j.kneeR]
      const elbows = [j.elbowL, j.elbowR]
      // He stands on whichever leg is straighter, so his hips ride as low as that leg's swing takes them.
      const standing = knees[0] < knees[1] ? 0 : 1
      hips.position.y = HIPS + Math.min(j.bodyY, SWAY) - LEG * (1 - Math.cos(swings[standing]))
      hips.rotation.x = j.bodyX
      neck.rotation.set(j.neckX * 0.4, j.neckY * 0.4, j.neckZ * 0.4)
      head.rotation.set(j.neckX * 0.6, j.neckY * 0.6, j.neckZ * 0.6)
      limbs.forEach(({ side, arm, forearm, thigh, shin, foot }, k) => {
        thigh.rotation.x = swings[k] - j.bodyX
        shin.rotation.x = knees[k]
        foot.rotation.x = -(swings[k] + knees[k]) * FLAT
        arm.rotation.set(k === 0 ? j.armLX : j.armRX, 0, (k === 0 ? j.armLZ : 0.1) - side * ARMS_OUT)
        forearm.rotation.x = -elbows[k]
      })
      can.rotation.x = j.canX
      can.scale.setScalar(waving ? GONE : 1)
    },
    blink(shut) {
      eyes.scale.y = shut ? 0.1 : 1
    },
    spout: (into) => can.localToWorld(into.copy(SPOUT)),
  }
}
