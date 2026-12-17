import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelFiles } from '../world/modelFiles'
import { play, reducedMotion } from '../world/motion'
import { hash, rng } from '../world/plants/kit'
import { keep } from '../world/shared'
import { type Coop, createFlock, type Flock, grainIn, type Hen, henSky, onFarm } from './hens'

// The hen's skeleton as `assets/hen/hen.py` rigs it, in its order: every bone unturned at rest.
const BONES = [
  ['root', -1, 0, 0, 0],
  ['body', 0, 0, 0.25, 0],
  ['neck', 1, 0, 0.06, 0.1],
  ['head', 2, 0, 0.11, 0.06],
  ['tail', 1, 0, 0.04, -0.14],
  ...[1, -1].flatMap((side) => {
    const at = side > 0 ? 5 : 9
    return [
      [`wing${side}`, 1, side * 0.1, 0.02, 0.02],
      [`thigh${side}`, 1, side * 0.05, -0.07, 0.01],
      [`shank${side}`, at + 1, 0, -0.07, -0.02],
      [`foot${side}`, at + 2, 0, -0.09, 0.01],
    ] as const
  }),
] as const
const B = { body: 1, neck: 2, head: 3, tail: 4 }
// Each side's first bone, its wing, with its thigh, shank and foot after it.
const SIDE = [5, 9]
// Each leg bone's rest angle from straight down, a positive angle swinging it back, and its length.
const THIGH = { angle: Math.atan2(0.02, 0.07), length: Math.hypot(0.07, 0.02) }
const SHANK = { angle: Math.atan2(-0.01, 0.09), length: Math.hypot(0.09, 0.01) }
const HIP = { y: -0.07, z: 0.01 }
const FOOT = 0.02
const SIZE = 0.8
const STRIDE = 0.13

const FILE = 'models/hen/hen.glb'
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const v = new THREE.Vector3()
const UNTURNED = new THREE.Quaternion()
let authored: THREE.BufferGeometry | undefined
let loading: Promise<void> | undefined

async function fetchHen() {
  const response = await modelFiles.fetch(FILE)
  if (!response.ok) return undefined
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  const mesh = scene.getObjectByName('Hen')
  if (!(mesh instanceof THREE.SkinnedMesh)) throw new Error(`${FILE} has no skinned hen`)
  const joints = mesh.skeleton.bones.map((bone) =>
    BONES.findIndex(
      ([name, , x, y, z]) => name === bone.name && bone.position.distanceTo(v.set(x, y, z)) < 1e-4 && bone.quaternion.angleTo(UNTURNED) < 1e-4,
    ),
  )
  if (joints.length !== BONES.length || new Set(joints).size !== BONES.length || joints.includes(-1))
    throw new Error(`${FILE} is not rigged on the hen's skeleton`)
  const { array } = mesh.geometry.getAttribute('skinIndex')
  for (let i = 0; i < array.length; i++) array[i] = joints[array[i]]
  return keep(mesh.geometry)
}

// Settles once the authored hen has loaded or could not be; a hen that could not be is asked for again next time.
export function loadHenModel() {
  loading ??= fetchHen()
    .then((found) => {
      authored = found
    })
    .catch((error: unknown) => console.warn('[henBody] Could not load the hen', error))
    .finally(() => {
      if (!authored) loading = undefined
    })
  return loading
}

// The channels a pose sets: the body's height and turn, the neck, head and tail, how far the wings stand out, and
// where each foot is, forward of its rest spot and up off the ground.
const C = { height: 0, pitch: 1, roll: 2, neck: 3, headPitch: 4, headYaw: 5, tail: 6, wings: 7, feet: 8 }
const CHANNELS = C.feet + 4
const footAt = (leg: number, field: 0 | 1) => C.feet + leg * 2 + field
type Pose = Float32Array

const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

function stand(pose: Pose, clock: number, seed: number) {
  pose.fill(0)
  pose[C.neck] = -0.05
  pose[C.tail] = -0.1
  // A hen looks about in sharp turns of the head, holding each.
  const look = Math.round(Math.sin(clock * 0.9 + seed * 20) * 2.4 + Math.sin(clock * 0.37 + seed * 7)) / 3
  pose[C.headYaw] = look * 0.6
  pose[C.headPitch] = 0.1 * Math.sin(clock * 0.5 + seed * 3)
}

// A walk: each foot on the ground for 60% of its cycle, the head held still and then thrust forward with each step.
function walk(pose: Pose, phase: number, speed: number, clock: number, seed: number) {
  stand(pose, clock, seed)
  pose[C.headYaw] = 0
  const reach = 0.04 * Math.min(1, speed * 4)
  for (let leg = 0; leg < 2; leg++) {
    const p = (phase + leg * 0.5) % 1
    const swing = p >= 0.6 ? (p - 0.6) / 0.4 : -1
    pose[footAt(leg, 0)] = swing >= 0 ? reach * (smooth(swing) * 2 - 1) : reach * (1 - (p / 0.6) * 2)
    pose[footAt(leg, 1)] = swing >= 0 ? Math.sin(Math.PI * swing) * 0.045 : 0
  }
  const beat = Math.PI * 2 * phase
  const step = (phase * 2) % 1
  const thrust = step < 0.7 ? -step / 0.7 : -1 + (step - 0.7) / 0.3
  pose[C.height] = -0.006 + 0.006 * Math.cos(beat * 2)
  pose[C.roll] = 0.05 * Math.sin(beat)
  pose[C.pitch] = 0.06
  pose[C.neck] = 0.12 + 0.2 * thrust
  pose[C.headPitch] = -0.18 - 0.2 * thrust
  pose[C.tail] = -0.15 + 0.04 * Math.sin(beat * 2)
}

// Pecking: tipped forward with the beak to the ground, jabbing in quick strikes.
function peck(pose: Pose, clock: number, seed: number) {
  stand(pose, clock, seed)
  const beat = (clock * 1.6 + seed * 5) % 1
  const jab = beat < 0.5 ? Math.sin(Math.PI * Math.min(1, beat * 4)) : 0
  pose[C.headYaw] = 0.15 * Math.sin(clock * 0.8 + seed * 9)
  pose[C.height] = -0.02
  pose[C.pitch] = 0.38
  pose[C.neck] = 0.85 + 0.35 * jab
  pose[C.headPitch] = 0.9 + 0.3 * jab
  pose[C.tail] = -0.35
  pose[C.wings] = 0.04
}

// Settled to roost: sat down on her folded legs, feathers fluffed, neck drawn in and breathing slow.
function settle(pose: Pose, clock: number, seed: number) {
  pose.fill(0)
  pose[C.height] = -0.13 + 0.003 * Math.sin(clock * 1.4 + seed * 4)
  pose[C.pitch] = -0.05
  pose[C.neck] = -0.45
  pose[C.headPitch] = 0.3
  pose[C.headYaw] = 0.25 * Math.sin(clock * 0.15 + seed * 11)
  pose[C.tail] = 0.1
  pose[C.wings] = 0.07
}

const BLEND = 0.4

// One hen drawn: the authored skinned mesh on its own skeleton, posed from channel sets each frame with each leg
// reaching its foot's spot by two-bone IK. A change of mode eases from wherever the body is to the new pose.
export function buildHen(geometry: THREE.BufferGeometry, material: THREE.Material) {
  const mesh = new THREE.SkinnedMesh(geometry, material)
  const bones = BONES.map(([name, , x, y, z]) => {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.set(x, y, z)
    return bone
  })
  BONES.forEach(([, parent], i) => {
    if (parent >= 0) bones[parent].add(bones[i])
  })
  mesh.add(bones[0])
  mesh.bind(new THREE.Skeleton(bones))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  const object = new THREE.Group()
  object.name = 'hen'
  object.scale.setScalar(SIZE)
  object.add(mesh)

  const target = new Float32Array(CHANNELS)
  const from = new Float32Array(CHANNELS)
  const shown = new Float32Array(CHANNELS)
  let mode: Hen['mode'] | null = null
  let since = 0

  const reach = (leg: number) => {
    const pitch = shown[C.pitch]
    const hy = bones[B.body].position.y + HIP.y * Math.cos(pitch) - HIP.z * Math.sin(pitch)
    const hz = HIP.y * Math.sin(pitch) + HIP.z * Math.cos(pitch)
    const ty = FOOT + shown[footAt(leg, 1)]
    const tz = shown[footAt(leg, 0)]
    const [l1, l2] = [THIGH.length, SHANK.length]
    const d = THREE.MathUtils.clamp(Math.hypot(ty - hy, tz - hz), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
    const aim = Math.atan2(-(tz - hz), -(ty - hy))
    const thigh = aim + Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))
    const shank = aim - Math.acos((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d))
    const first = SIDE[leg]
    bones[first + 1].rotation.set(thigh - pitch - THIGH.angle, 0, 0)
    bones[first + 2].rotation.set(shank - thigh + THIGH.angle - SHANK.angle, 0, 0)
    bones[first + 3].rotation.set(SHANK.angle - shank, 0, 0)
  }

  const apply = () => {
    const p = shown
    bones[B.body].position.y = BONES[B.body][3] + p[C.height]
    bones[B.body].rotation.set(p[C.pitch], 0, p[C.roll], 'YXZ')
    bones[B.neck].rotation.set(p[C.neck], 0, 0)
    bones[B.head].rotation.set(p[C.headPitch] - p[C.neck] - p[C.pitch], p[C.headYaw], 0, 'YXZ')
    bones[B.tail].rotation.set(p[C.tail], 0, 0)
    for (const [leg, side] of [[0, 1], [1, -1]]) {
      bones[SIDE[leg]].rotation.set(0, 0, side * p[C.wings])
      reach(leg)
    }
  }

  return {
    object,
    pose(hen: Hen, dt: number, clock: number) {
      object.visible = hen.mode !== 'in'
      if (!object.visible) return
      const fresh = mode === null
      if (hen.mode !== mode) {
        from.set(shown)
        mode = hen.mode
        since = 0
      }
      since += dt
      if (hen.mode === 'walk') walk(target, (hen.stride / STRIDE / SIZE) % 1, hen.speed, clock, hen.seed)
      else if (hen.mode === 'peck') peck(target, clock, hen.seed)
      else if (hen.mode === 'settle') settle(target, clock, hen.seed)
      else stand(target, clock, hen.seed)
      if (fresh) from.set(target)
      const k = smooth(since / BLEND)
      for (let i = 0; i < CHANNELS; i++) shown[i] = from[i] + (target[i] - from[i]) * k
      apply()
    },
    dispose() {
      mesh.skeleton.dispose()
    },
  }
}

// The hens of every placed henhouse, stepped on the shared motion runner from the real sun and rain the scene shows.
// Under reduced motion they stand still where they are, or stay in at night. Without the authored hen there are none.
export function addHens(scene: THREE.Object3D) {
  const group = new THREE.Group()
  group.name = 'hens'
  scene.add(group)
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })
  let flocks: { coop: Coop; flock: Flock; bodies: ReturnType<typeof buildHen>[] }[] = []
  let placed: Coop[] = []
  let last = 0
  let gone = false

  const draw = (dt: number, clock: number) => {
    const sky = henSky(scene.userData.sun, Number(scene.userData.precip ?? 0))
    for (const { coop, flock, bodies } of flocks) {
      if (dt > 0) flock.step(dt, sky)
      flock.hens.forEach((hen, i) => {
        const body = bodies[i]
        body.pose(hen, dt, clock)
        const at = onFarm(coop, hen)
        body.object.position.set(at.x, at.y, at.z)
        body.object.rotation.y = hen.heading + coop.yaw
      })
    }
  }

  const build = () => {
    for (const { bodies } of flocks) for (const body of bodies) body.dispose()
    group.clear()
    if (!authored) return
    const geometry = authored
    flocks = placed.map((coop) => {
      const flock = createFlock(rng(hash(`hens:${coop.x},${coop.z}`)))
      const bodies = flock.hens.map(() => buildHen(geometry, material))
      for (const body of bodies) group.add(body.object)
      return { coop, flock, bodies }
    })
    if (!reducedMotion()) return
    const { night } = henSky(scene.userData.sun, Number(scene.userData.precip ?? 0))
    for (const { flock } of flocks) for (const hen of flock.hens) hen.mode = night ? 'in' : 'stand'
    draw(0, 0)
  }

  void loadHenModel().then(() => {
    if (!gone) build()
  })
  const stop = reducedMotion()
    ? () => {}
    : play((t) => {
        draw(Math.min(0.05, t - last), t)
        last = t
        return true
      })

  return {
    get hens() {
      return flocks.flatMap(({ flock }) => flock.hens)
    },
    // Where the hens out of doors stand on the farm.
    get about() {
      return flocks.flatMap(({ coop, flock }) => flock.hens.filter(({ mode }) => mode !== 'in').map((hen) => onFarm(coop, hen)))
    },
    // Grain thrown from where he stands to the nearest henhouse within `reach` tiles: where it lands on the farm, or
    // null with none so near. Under reduced motion the hens stay where they are.
    scatter(from: { x: number; z: number }, reach: number) {
      const away = ({ coop }: (typeof flocks)[number]) => Math.hypot(coop.x - from.x, coop.z - from.z)
      const near = flocks.filter((flock) => away(flock) <= reach).sort((a, b) => away(a) - away(b))[0]
      if (!near) return null
      const grain = grainIn(near.coop, from)
      if (!reducedMotion()) near.flock.scatter(grain)
      return onFarm(near.coop, grain)
    },
    inhabit(coops: Coop[]) {
      if (coops.length === placed.length && coops.every((coop, i) => coop.x === placed[i].x && coop.z === placed[i].z && coop.yaw === placed[i].yaw)) return
      placed = coops
      build()
    },
    dispose() {
      gone = true
      stop()
      for (const { bodies } of flocks) for (const body of bodies) body.dispose()
      scene.remove(group)
      material.dispose()
    },
  }
}
