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
  ['fingers-1', 'hand-1', -0.023, -0.071, 0],
  ['can', 'hand-1', -0.005, -0.068, 0],
] as const

const HIPS = 0.8
// How far out from straight down his arms hang in the bind pose.
const ARMS_OUT = Math.atan2(0.072, 0.234)
const SPOUT = new THREE.Vector3(0, -0.009, 0.2)
// How far the hand that carries the can turns its fingers in to close them on the handle.
const GRIP = 1.35

const FILE = 'models/hero/hero.glb'
const PARTS = ['Head', 'Beard', 'Can', 'Everyday', 'Weekend', 'Gardening'] as const
const OUTFITS: Record<Outfit, (typeof PARTS)[number]> = { everyday: 'Everyday', weekend: 'Weekend', gardening: 'Gardening' }
type Model = Map<string, THREE.BufferGeometry>

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const material = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86 }))
// While a pot's plant stands between him and the camera, he shows through it, stippled half see-through, so the plant is
// never all there is of his face. The pots in front of him are drawn first, in the order SEEN_THROUGH, then this twin,
// then the rest of the scene and him: it shows only where it lies behind what is already drawn, so through those pots
// and not through a tree, the cottage or himself.
export const SEEN_THROUGH = -2
const behind = keep(
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, alphaHash: true, opacity: 0.5, depthFunc: THREE.GreaterDepth, depthWrite: false }),
)
const at = new THREE.Vector3()
const UNTURNED = new THREE.Quaternion()
const WHOLE = new THREE.Vector3(1, 1, 1)
const UNMOVED = new THREE.Matrix4()
let loading: Promise<Model | undefined> | undefined

// The authored gardener's parts, their joints renumbered in the order of BONES. The file's skeleton must be this one at
// rest, so every pose drives it as it was sculpted to be driven.
async function fetchHero() {
  const response = await modelFiles.fetch(FILE)
  if (!response.ok) return undefined
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  scene.updateMatrixWorld(true)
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
          bone.quaternion.angleTo(UNTURNED) < 1e-4 &&
          bone.scale.distanceTo(WHOLE) < 1e-4,
      ),
    )
    const moved = mesh.matrixWorld.elements.some((value, i) => Math.abs(value - UNMOVED.elements[i]) > 1e-4)
    if (moved || joints.length !== BONES.length || new Set(joints).size !== BONES.length || joints.includes(-1))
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
  pose(joints: Joints): void
  blink(shut: boolean): void
  // Shows him through whatever stands in front of him.
  seeThrough(on: boolean): void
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
  let ghost: THREE.Group | null = null
  // The skeleton's bone texture is his alone, and goes when he is taken out of his scene.
  root.addEventListener('removed', () => mesh.skeleton.dispose())

  const [hips, neck, head, eyes, fingers, can, hand] = ['hips', 'neck', 'head', 'eyes', 'fingers-1', 'can', 'hand1'].map(bone)
  fingers.rotation.z = GRIP
  // His free forearm and hand turn about their own length before they bend.
  bone('forearm1').rotation.order = 'ZYX'
  hand.rotation.order = 'ZYX'
  const limbs = ([[-1, 'legL', 'kneeL', 'footL', 'elbowL'], [1, 'legR', 'kneeR', 'footR', 'elbowR']] as const).map(([side, leg, knee, pitch, elbow]) => ({
    leg,
    knee,
    pitch,
    elbow,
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
    pose(j) {
      hips.position.y = HIPS + j.hips
      hips.rotation.x = j.bodyX
      neck.rotation.set(j.neckX * 0.4, j.neckY * 0.4, j.neckZ * 0.4)
      head.rotation.set(j.neckX * 0.6, j.neckY * 0.6, j.neckZ * 0.6)
      for (const { leg, knee, pitch, elbow, forearm, thigh, shin, foot } of limbs) {
        thigh.rotation.x = j[leg] - j.bodyX
        shin.rotation.x = j[knee]
        // The sole stays level but for the foot's own pitch.
        foot.rotation.x = j[pitch] - j[leg] - j[knee]
        forearm.rotation.x = -j[elbow]
      }
      limbs[0].arm.rotation.set(j.armLX, 0, j.armLZ + ARMS_OUT)
      limbs[1].arm.rotation.set(j.armRX, 0, 0.1 - ARMS_OUT + j.armRZ)
      limbs[1].forearm.rotation.y = j.palmR / 2
      limbs[1].forearm.rotation.z = j.foreRZ
      hand.rotation.set(0, j.palmR / 2, j.wristR)
      // The can hangs plumb from his hand however his arm swings, and tips by its own angle alone.
      can.rotation.x = j.canX - j.bodyX - j.armLX + j.elbowL
    },
    blink(shut) {
      eyes.scale.y = shut ? 0.1 : 1
    },
    seeThrough(on) {
      if (on && !ghost) {
        const twin = new THREE.SkinnedMesh(mesh.geometry, behind)
        twin.bind(mesh.skeleton, mesh.bindMatrix)
        twin.frustumCulled = false
        ghost = Object.assign(new THREE.Group(), { renderOrder: SEEN_THROUGH + 1 }).add(twin)
        root.add(ghost)
      }
      if (ghost) ghost.visible = on
    },
    spout: (into) => can.localToWorld(into.copy(SPOUT)),
  }
}
