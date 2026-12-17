import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BLINK, type Cat, type CatHome, type CatSky, createCat, POUNCE, type Post, RUB, STRETCH, SWAT, type Wild } from './cat'
import type { Spot } from './flock'
import { modelFiles } from './modelFiles'
import { play, reducedMotion, type Sight } from './motion'
import { hash, rng } from './plants/kit'
import { keep } from './shared'

// The cat's skeleton. Every bone hangs straight down or runs along the body in the bind pose, so a leg joint's angle is
// a plain turn about its own x axis: 0 points the next bone straight down and a positive angle swings it back.
const BONES = [
  ['root', -1, 0, 0, 0],
  ['hips', 0, 0, 0.56, -0.36],
  ['spine', 1, 0, 0.01, 0.36],
  ['chest', 2, 0, -0.01, 0.34],
  ['neck', 3, 0, 0.06, 0.14],
  ['head', 4, 0, 0.18, 0.14],
  ['eyes', 5, 0, 0.025, 0.13],
  ['tail0', 1, 0, 0.06, -0.2],
  ...[1, 2, 3, 4, 5, 6].map((k) => [`tail${k}`, 7 + k - 1, 0, 0, -0.14] as const),
  ...[1, -1].flatMap((side) => {
    const at = side > 0 ? 14 : 18
    return [
      [`thigh${side}`, 1, side * 0.11, -0.06, -0.02],
      [`shin${side}`, at, 0, -0.21, 0],
      [`hock${side}`, at + 1, 0, -0.2, 0],
      [`hindPaw${side}`, at + 2, 0, -0.17, 0],
    ] as const
  }),
  ...[1, -1].flatMap((side) => {
    const at = side > 0 ? 22 : 25
    return [
      [`arm${side}`, 3, side * 0.1, -0.1, 0.02],
      [`forearm${side}`, at, 0, -0.25, 0],
      [`forePaw${side}`, at + 1, 0, -0.24, 0],
    ] as const
  }),
] as const

const HIND = { thigh: 0.21, shin: 0.2, hock: 0.17 }
const FORE = { arm: 0.25, forearm: 0.24 }
const PAW = 0.03
const TAIL = 7

const index = (name: string) => BONES.findIndex(([bone]) => bone === name)
const B = {
  hips: index('hips'),
  spine: index('spine'),
  chest: index('chest'),
  neck: index('neck'),
  head: index('head'),
  eyes: index('eyes'),
  tail: index('tail0'),
}

const GINGER = new THREE.Color(0xd8893c)
const STRIPE = new THREE.Color(0xa65a24)
const CREAM = new THREE.Color(0xf4ead8)
const PINK = new THREE.Color(0xd99a92)
const AMBER = new THREE.Color(0xc9a43a)
const PUPIL = new THREE.Color(0x15110c)
const NOSE = new THREE.Color(0xc98078)

const v = new THREE.Vector3()
const smooth = (low: number, high: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - low) / (high - low), 0, 1)
  return t * t * (3 - 2 * t)
}

type Weigh = (p: THREE.Vector3, u: number) => [number, number, number]
type Paint = (p: THREE.Vector3, u: number, around: number) => THREE.Color

const rigid =
  (bone: number): Weigh =>
  () => [bone, bone, 0]

// Skinning and colour for one part, from its bind-pose positions: each vertex follows up to two bones.
function skin(geometry: THREE.BufferGeometry, weigh: Weigh, paint: Paint, along: Float32Array, around: Float32Array) {
  const { count } = geometry.attributes.position
  const colors = new Float32Array(count * 3)
  const indices = new Uint16Array(count * 4)
  const weights = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) {
    v.fromBufferAttribute(geometry.attributes.position, i)
    const [a, b, t] = weigh(v, along[i])
    indices.set([a, b, 0, 0], i * 4)
    weights.set([1 - t, t, 0, 0], i * 4)
    paint(v, along[i], around[i]).toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4))
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4))
  return geometry
}

// A smooth tube through `path` with elliptical rings (radius across, radius up) and rounded ends, shared vertices all
// round so it shades without a seam.
function loft(path: THREE.Vector3[], radii: [number, number][], weigh: Weigh, paint: Paint, sides = 16, cap = 4) {
  const rings: { at: THREE.Vector3; across: number; up: number; u: number }[] = []
  const tangent = (i: number) => path[Math.min(i + 1, path.length - 1)].clone().sub(path[Math.max(i - 1, 0)]).normalize()
  const last = path.length - 1
  for (let k = cap; k > 0; k--) {
    const a = (k / cap) * (Math.PI / 2)
    const [x, y] = radii[0]
    rings.push({ at: path[0].clone().addScaledVector(tangent(0), -Math.sin(a) * Math.min(x, y)), across: x * Math.cos(a), up: y * Math.cos(a), u: 0 })
  }
  path.forEach((at, i) => rings.push({ at, across: radii[i][0], up: radii[i][1], u: i / last }))
  for (let k = 1; k <= cap; k++) {
    const a = (k / cap) * (Math.PI / 2)
    const [x, y] = radii[last]
    rings.push({ at: path[last].clone().addScaledVector(tangent(last), Math.sin(a) * Math.min(x, y)), across: x * Math.cos(a), up: y * Math.cos(a), u: 1 })
  }
  const positions: number[] = []
  const along: number[] = []
  const around: number[] = []
  const side = new THREE.Vector3()
  const up = new THREE.Vector3()
  rings.forEach(({ at, across, up: tall, u }, r) => {
    const t = tangent(Math.round(u * last))
    side.set(1, 0, 0).addScaledVector(t, -t.x).normalize()
    up.crossVectors(t, side)
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2
      const p = at.clone().addScaledVector(side, Math.cos(a) * Math.max(across, 1e-4)).addScaledVector(up, Math.sin(a) * Math.max(tall, 1e-4))
      positions.push(p.x, p.y, p.z)
      along.push(r < cap ? 0 : r >= rings.length - cap ? 1 : u)
      around.push(a)
    }
  })
  const faces: number[] = []
  for (let r = 0; r < rings.length - 1; r++)
    for (let j = 0; j < sides; j++) {
      const a = r * sides + j
      const b = r * sides + ((j + 1) % sides)
      faces.push(a, b, a + sides, b, b + sides, a + sides)
    }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(faces)
  geometry.computeVertexNormals()
  return skin(geometry, weigh, paint, new Float32Array(along), new Float32Array(around))
}

function ball(at: THREE.Vector3, radii: THREE.Vector3, weigh: Weigh, paint: Paint, turn = new THREE.Euler()) {
  const geometry = new THREE.SphereGeometry(1, 18, 12)
  geometry.deleteAttribute('uv')
  geometry.scale(radii.x, radii.y, radii.z).applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(turn)).translate(at.x, at.y, at.z)
  const { count } = geometry.attributes.position
  return skin(geometry, weigh, paint, new Float32Array(count), new Float32Array(count))
}

function ear(at: THREE.Vector3, side: number) {
  const outer = new THREE.ConeGeometry(0.068, 0.15, 3, 1)
  outer.deleteAttribute('uv')
  outer.rotateY(Math.PI / 6).scale(1, 1, 0.5)
  const inner = outer.clone().scale(0.68, 0.75, 0.6).translate(0, -0.012, 0.014)
  const place = new THREE.Matrix4().compose(at, new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.1, side * 0.35, side * -0.22)), new THREE.Vector3(1, 1, 1))
  const { count: outerCount } = outer.applyMatrix4(place).attributes.position
  const { count: innerCount } = inner.applyMatrix4(place).attributes.position
  const head = rigid(B.head)
  return [
    skin(outer, head, () => GINGER, new Float32Array(outerCount), new Float32Array(outerCount)),
    skin(inner, head, () => PINK, new Float32Array(innerCount), new Float32Array(innerCount)),
  ]
}

const blend =
  (stops: [number, number][]): Weigh =>
  (p) => {
    for (let k = 0; k < stops.length - 1; k++) {
      const [z0, b0] = stops[k]
      const [z1, b1] = stops[k + 1]
      if (p.z <= z1) return [b0, b1, smooth(z0, z1, p.z)]
    }
    const [, bone] = stops[stops.length - 1]
    return [bone, bone, 0]
  }

const fur = new THREE.Color()

// A ginger mackerel tabby with a cream belly, chest, chin and socks.
function coat(p: THREE.Vector3, stripes: number, belly: number) {
  const band = Math.sin(stripes + 2.2 * Math.sin(p.x * 9 + p.y * 4))
  fur.copy(GINGER).lerp(STRIPE, smooth(0.25, 0.8, band) * 0.85)
  return fur.lerp(CREAM, belly)
}

function body() {
  const stations: [number, number, number, number][] = [
    [-0.6, 0.6, 0.1, 0.09],
    [-0.54, 0.59, 0.15, 0.15],
    [-0.44, 0.575, 0.175, 0.18],
    [-0.32, 0.565, 0.178, 0.19],
    [-0.18, 0.57, 0.158, 0.172],
    [-0.02, 0.57, 0.152, 0.178],
    [0.13, 0.555, 0.162, 0.198],
    [0.27, 0.552, 0.165, 0.208],
    [0.39, 0.57, 0.148, 0.2],
    [0.48, 0.6, 0.118, 0.16],
    [0.54, 0.63, 0.08, 0.11],
  ]
  const weigh = blend([
    [-0.3, B.hips],
    [0.05, B.spine],
    [0.36, B.chest],
  ])
  const paint: Paint = (p) => {
    const under = smooth(0.5, 0.36, p.y) * smooth(-0.5, -0.25, p.z) + smooth(0.48, 0.38, p.y) * smooth(0.2, 0.45, p.z)
    const back = smooth(0.62, 0.74, p.y) * 0.4
    return coat(p, p.z * 30, Math.min(1, under)).lerp(STRIPE, back)
  }
  return loft(
    stations.map(([z, y]) => new THREE.Vector3(0, y, z)),
    stations.map(([, , x, y]) => [x, y]),
    weigh,
    paint,
    20,
  )
}

function neck() {
  const path = [new THREE.Vector3(0, 0.58, 0.4), new THREE.Vector3(0, 0.66, 0.5), new THREE.Vector3(0, 0.76, 0.6)]
  const weigh: Weigh = (_, u) => (u < 0.5 ? [B.chest, B.neck, smooth(0, 0.5, u)] : [B.neck, B.head, smooth(0.5, 1, u)])
  const paint: Paint = (p) => coat(p, p.y * 40, smooth(0.66, 0.6, p.y) * smooth(0.45, 0.6, p.z))
  return loft(path, [[0.12, 0.13], [0.105, 0.11], [0.09, 0.09]], weigh, paint, 16, 0)
}

function head() {
  const j = new THREE.Vector3(0, 0.8, 0.62)
  const at = (x: number, y: number, z: number) => j.clone().add(new THREE.Vector3(x, y, z))
  const face = rigid(B.head)
  const skull: Paint = (p) => coat(p, p.x * 38, smooth(0.79, 0.74, p.y) * smooth(0.66, 0.74, p.z))
  const muzzle: Paint = (p) => fur.copy(CREAM).lerp(GINGER, smooth(-0.06, 0.04, p.x * p.x * 40 - (p.y - j.y) * 2) * 0.6)
  const eye =
    (cx: number): Paint =>
    (p) => {
      const front = p.z - (j.z + 0.128)
      return fur.copy(AMBER).lerp(PUPIL, smooth(0.004, 0.01, front) * smooth(0.012, 0.006, Math.abs(p.x - cx)))
    }
  return [
    ball(at(0, 0.02, 0.0), new THREE.Vector3(0.125, 0.115, 0.14), face, skull),
    ball(at(0, -0.03, 0.04), new THREE.Vector3(0.135, 0.085, 0.1), face, skull),
    ball(at(0, -0.04, 0.11), new THREE.Vector3(0.07, 0.052, 0.07), face, muzzle),
    ball(at(0, -0.005, 0.172), new THREE.Vector3(0.017, 0.011, 0.01), face, () => NOSE),
    ...[1, -1].flatMap((side) => [
      ball(at(side * 0.052, 0.02, 0.118), new THREE.Vector3(0.027, 0.021, 0.016), rigid(B.eyes), eye(side * 0.052), new THREE.Euler(0, side * 0.35, 0)),
      ...ear(at(side * 0.068, 0.12, -0.015), side),
    ]),
  ]
}

function tail() {
  const start = new THREE.Vector3(0, 0.62, -0.56)
  const path = Array.from({ length: 29 }, (_, k) => start.clone().add(new THREE.Vector3(0, 0, -k * 0.035)))
  const radii = path.map((_, k): [number, number] => {
    const r = 0.052 - 0.014 * (k / 28)
    return [r, r]
  })
  const weigh: Weigh = (p) => {
    const s = (start.z - p.z) / 0.14
    if (s < 0) return [B.hips, B.tail, smooth(-0.4, 0, s)]
    const k = Math.min(TAIL - 1, Math.floor(s))
    return [B.tail + k, B.tail + Math.min(k + 1, TAIL - 1), s - k]
  }
  const paint: Paint = (p) => coat(p, (start.z - p.z) * 26, 0).lerp(STRIPE, smooth(0.85, 1, (start.z - p.z) / 0.98) * 0.5)
  return loft(path, radii, weigh, paint, 12)
}

function leg(top: THREE.Vector3, bones: number[], lengths: number[], radii: [number, number][][], parent: number, sock: number) {
  const parts: THREE.BufferGeometry[] = []
  let y = top.y
  lengths.forEach((length, k) => {
    const path = [new THREE.Vector3(top.x, y, top.z), new THREE.Vector3(top.x, y - length / 2, top.z), new THREE.Vector3(top.x, y - length, top.z)]
    const from = k === 0 ? parent : bones[k - 1]
    const weigh: Weigh = (_, u) => (u < 0.18 ? [from, bones[k], smooth(-0.18, 0.18, u)] : [bones[k], bones[k], 0])
    const depth = lengths.slice(0, k).reduce((sum, l) => sum + l, 0)
    const total = lengths.reduce((sum, l) => sum + l, 0)
    const paint: Paint = (p, u) => coat(p, p.y * 34, smooth(sock - 0.08, sock, (depth + u * length) / total))
    parts.push(loft(path, radii[k], weigh, paint, 12, k === 0 ? 3 : 2))
    y -= length
  })
  const paw = bones[bones.length - 1]
  parts.push(ball(new THREE.Vector3(top.x, y - 0.002, top.z + 0.022), new THREE.Vector3(0.042, 0.028, 0.058), rigid(paw), () => CREAM))
  return parts
}

function legs() {
  return [1, -1].flatMap((side) => {
    const hind = [14, 15, 16, 17].map((k) => k + (side > 0 ? 0 : 4))
    const fore = [22, 23, 24].map((k) => k + (side > 0 ? 0 : 3))
    return [
      ...leg(
        new THREE.Vector3(side * 0.11, 0.5, -0.38),
        hind,
        [HIND.thigh, HIND.shin, HIND.hock],
        [
          [[0.075, 0.1], [0.065, 0.08], [0.048, 0.05]],
          [[0.045, 0.048], [0.036, 0.038], [0.032, 0.033]],
          [[0.03, 0.032], [0.028, 0.03], [0.028, 0.029]],
        ],
        B.hips,
        0.86,
      ),
      ...leg(
        new THREE.Vector3(side * 0.1, 0.46, 0.36),
        fore,
        [FORE.arm, FORE.forearm],
        [
          [[0.062, 0.075], [0.05, 0.055], [0.04, 0.042]],
          [[0.036, 0.038], [0.032, 0.034], [0.03, 0.031]],
        ],
        B.chest,
        0.8,
      ),
    ]
  })
}

const FILE = 'models/cat/cat.glb'
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
let authored: THREE.BufferGeometry | undefined
let loading: Promise<void> | undefined
const UNTURNED = new THREE.Quaternion()

// The authored cat's mesh, its joints renumbered in the order of BONES. Its skeleton must be this one at rest, so
// every pose below drives it as it drives the cat built here.
async function fetchCat() {
  const response = await modelFiles.fetch(FILE)
  if (!response.ok) return undefined
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  const mesh = scene.getObjectByName('Cat')
  if (!(mesh instanceof THREE.SkinnedMesh)) throw new Error(`${FILE} has no skinned cat`)
  const joints = mesh.skeleton.bones.map((bone) =>
    BONES.findIndex(
      ([name, , x, y, z]) => name === bone.name && bone.position.distanceTo(v.set(x, y, z)) < 1e-4 && bone.quaternion.angleTo(UNTURNED) < 1e-4,
    ),
  )
  if (joints.length !== BONES.length || new Set(joints).size !== BONES.length || joints.includes(-1))
    throw new Error(`${FILE} is not rigged on the cat's skeleton`)
  const { array } = mesh.geometry.getAttribute('skinIndex')
  for (let i = 0; i < array.length; i++) array[i] = joints[array[i]]
  return keep(mesh.geometry)
}

// Settles once the authored cat has loaded or could not be. The farm waits for it before its first land, so the cat
// built in code shows only when the file could not be had; then the next cat asks for it again.
export function loadCatModel() {
  loading ??= fetchCat()
    .then((found) => {
      authored = found
    })
    .catch((error: unknown) => console.warn('[catBody] Could not load the cat', error))
    .finally(() => {
      if (!authored) loading = undefined
    })
  return loading
}

function builtGeometry() {
  const parts = [body(), neck(), ...head(), tail(), ...legs()]
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return geometry
}

function skeleton() {
  const bones = BONES.map(([name, , x, y, z]) => {
    const bone = new THREE.Bone()
    bone.name = name
    bone.position.set(x, y, z)
    return bone
  })
  BONES.forEach(([, parent], i) => {
    if (parent >= 0) bones[parent].add(bones[i])
  })
  return bones
}

// The channels a pose sets: the body's height and its turn at each spine bone, the head, the tail, where each paw
// is (forward of its rest spot and up off the ground, in the cat's own frame) and how its foot is set, how open the
// eyes are and how deep it breathes.
const C = {
  height: 0,
  pitch: 1,
  roll: 2,
  hipsYaw: 3,
  spinePitch: 4,
  spineYaw: 5,
  chestPitch: 6,
  chestYaw: 7,
  neckPitch: 8,
  neckYaw: 9,
  headPitch: 10,
  headYaw: 11,
  headRoll: 12,
  eyes: 13,
  breath: 14,
  tailPitch: 15,
  tailYaw: 15 + TAIL,
  paws: 15 + 2 * TAIL,
}
const PAWS = 4
const PAW_CHANNELS = 4
const CHANNELS = C.paws + PAWS * PAW_CHANNELS
const REST: [number, number][] = [
  [0.11, -0.38],
  [-0.11, -0.38],
  [0.1, 0.36],
  [-0.1, 0.36],
]
const pawAt = (paw: number, field: number) => C.paws + paw * PAW_CHANNELS + field
const FORWARD = 0
const UP = 1
const FOOT = 2
const TOE = 3

type Pose = Float32Array

function stand(pose: Pose) {
  pose.fill(0)
  pose[C.eyes] = 1
  for (let k = 0; k < TAIL; k++) pose[C.tailPitch + k] = [0.55, 0.15, -0.05, -0.12, -0.15, -0.1, 0.05][k]
  for (let paw = 0; paw < PAWS; paw++) {
    pose[pawAt(paw, UP)] = PAW
    pose[pawAt(paw, FOOT)] = paw < 2 ? -0.28 : 0
  }
  pose[pawAt(0, FORWARD)] = pose[pawAt(1, FORWARD)] = 0.03
}

// A lateral-sequence walk: hind left, fore left, hind right, fore right, each paw on the ground for 60% of its cycle.
const OFFSETS = [0, 0.5, 0.25, 0.75]
const STRIDE = 0.48
function walk(pose: Pose, phase: number, speed: number, clock: number) {
  stand(pose)
  const reach = STRIDE * 0.3 * Math.min(1, speed * 2.5)
  for (let paw = 0; paw < PAWS; paw++) {
    const p = (phase + OFFSETS[paw]) % 1
    const swing = p >= 0.6 ? (p - 0.6) / 0.4 : -1
    const lift = swing >= 0 ? Math.sin(Math.PI * swing) : 0
    pose[pawAt(paw, FORWARD)] += swing >= 0 ? reach * (smooth(0, 1, swing) * 2 - 1) : reach * (1 - (p / 0.6) * 2)
    pose[pawAt(paw, UP)] = PAW + lift * (paw < 2 ? 0.075 : 0.085) * Math.min(1, speed * 3)
    pose[pawAt(paw, TOE)] = lift * 0.9
    if (paw < 2) pose[pawAt(paw, FOOT)] -= lift * 0.25
  }
  const beat = Math.PI * 2 * phase
  pose[C.height] = -0.008 + 0.01 * Math.cos(beat * 2)
  pose[C.roll] = 0.025 * Math.sin(beat)
  pose[C.hipsYaw] = 0.05 * Math.sin(beat)
  pose[C.chestYaw] = -0.07 * Math.sin(beat + 0.6)
  pose[C.headYaw] = 0.04 * Math.sin(beat + 0.6)
  pose[C.headPitch] = 0.06 - 0.02 * Math.cos(beat * 2)
  for (let k = 0; k < TAIL; k++) {
    pose[C.tailPitch + k] = [0.75, 0.2, 0.05, -0.05, -0.15, -0.3, -0.4][k]
    pose[C.tailYaw + k] = 0.09 * Math.sin(clock * 2.2 - k * 0.55) * (0.4 + k / TAIL)
  }
}

function sit(pose: Pose, clock: number, look: number) {
  pose.fill(0)
  pose[C.eyes] = 1
  pose[C.height] = -0.33
  pose[C.pitch] = -0.78
  pose[C.spinePitch] = 0.12
  pose[C.chestPitch] = 0.1
  pose[C.neckPitch] = 0.22
  pose[C.headPitch] = 0.36
  pose[C.headYaw] = look
  pose[C.headRoll] = -look * 0.12
  pose[C.breath] = 0.4
  const flick = Math.max(0, Math.sin(clock * 0.9)) ** 12
  for (let k = 0; k < TAIL; k++) {
    pose[C.tailPitch + k] = [0.42, 0.12, 0.08, 0.02, 0, 0, 0.04][k]
    pose[C.tailYaw + k] = [0.35, 0.5, 0.5, 0.48, 0.42, 0.36, 0.3][k] + (k >= 5 ? flick * 0.6 * Math.sin(clock * 9) : 0)
  }
  for (let paw = 0; paw < 2; paw++) {
    pose[pawAt(paw, FORWARD)] = 0.36
    pose[pawAt(paw, UP)] = PAW
    pose[pawAt(paw, FOOT)] = -1.35
  }
  for (let paw = 2; paw < 4; paw++) {
    pose[pawAt(paw, FORWARD)] = -0.09
    pose[pawAt(paw, UP)] = PAW
  }
}

function loaf(pose: Pose, look: number) {
  pose.fill(0)
  pose[C.eyes] = 0.45
  pose[C.height] = -0.37
  pose[C.pitch] = 0.02
  pose[C.neckPitch] = -0.12
  pose[C.headPitch] = 0.18
  pose[C.headYaw] = look * 0.6
  pose[C.breath] = 0.7
  for (let k = 0; k < TAIL; k++) {
    pose[C.tailPitch + k] = [0.3, -0.02, 0, 0, 0, 0, 0.03][k]
    pose[C.tailYaw + k] = [0.2, 0.4, 0.45, 0.45, 0.45, 0.4, 0.35][k]
  }
  for (let paw = 0; paw < 2; paw++) {
    pose[pawAt(paw, FORWARD)] = 0.28
    pose[pawAt(paw, UP)] = PAW
    pose[pawAt(paw, FOOT)] = -1.45
  }
  for (let paw = 2; paw < 4; paw++) {
    pose[pawAt(paw, FORWARD)] = -0.2
    pose[pawAt(paw, UP)] = 0.035
    pose[pawAt(paw, TOE)] = 1.4
  }
}

function nap(pose: Pose, clock: number) {
  loaf(pose, 0)
  pose[C.eyes] = 0
  pose[C.height] = -0.4
  pose[C.roll] = 0.3
  pose[C.hipsYaw] = 0.4
  pose[C.spineYaw] = -1.05
  pose[C.chestYaw] = -1.0
  pose[C.neckYaw] = -0.8
  pose[C.neckPitch] = 0.05
  pose[C.headYaw] = -0.5
  pose[C.headPitch] = 0.3
  pose[C.headRoll] = 0.35
  pose[C.breath] = 1
  const twitch = Math.max(0, Math.sin(clock * 0.37)) ** 30
  for (let k = 0; k < TAIL; k++) {
    pose[C.tailPitch + k] = [0.25, -0.05, 0, 0, 0, 0, 0.05][k]
    pose[C.tailYaw + k] = [0.7, 0.65, 0.6, 0.6, 0.55, 0.5, 0.45][k] + (k === TAIL - 1 ? twitch * 0.5 * Math.sin(clock * 11) : 0)
  }
}

function stretch(pose: Pose, time: number) {
  stand(pose)
  const k = smooth(0, 0.5, time) * smooth(STRETCH, STRETCH - 0.5, time)
  pose[C.pitch] += 0.38 * k
  pose[C.height] += 0.0 * k
  pose[C.neckPitch] -= 0.35 * k
  pose[C.headPitch] -= 0.1 * k
  pose[C.eyes] = 1 - 0.8 * k
  pose[pawAt(2, FORWARD)] += 0.3 * k
  pose[pawAt(3, FORWARD)] += 0.3 * k
  for (let j = 0; j < TAIL; j++) pose[C.tailPitch + j] = [0.55, 0.25, 0.1, -0.1, -0.25, -0.35, -0.3][j] * (0.6 + 0.4 * k)
}

const bump = (from: number, to: number, x: number) => (x > from && x < to ? Math.sin((Math.PI * (x - from)) / (to - from)) : 0)
const lowTail = (pose: Pose, clock: number) => {
  for (let k = 0; k < TAIL; k++) {
    pose[C.tailPitch + k] = [0.05, -0.08, -0.04, 0, 0.04, 0.1, 0.18][k]
    pose[C.tailYaw + k] = k >= 4 ? 0.25 * Math.sin(clock * 5 - k) * (k - 3) * 0.4 : 0
  }
}

// Creeping up on a bird: body low, neck out and head level, every step lifted only just clear of the grass.
function stalk(pose: Pose, phase: number, speed: number, clock: number) {
  walk(pose, phase, speed, clock)
  pose[C.height] -= 0.12
  pose[C.pitch] += 0.04
  pose[C.neckPitch] = 0.3
  pose[C.headPitch] = -0.22
  pose[C.headYaw] *= 0.3
  for (let paw = 0; paw < PAWS; paw++) pose[pawAt(paw, UP)] = PAW + (pose[pawAt(paw, UP)] - PAW) * 0.55
  lowTail(pose, clock)
}

// Flattened and still but for its back end, which sways side to side as its hind feet tread, before it springs.
function crouch(pose: Pose, clock: number, time: number) {
  stand(pose)
  const wiggle = smooth(0.2, 0.5, time) * Math.sin(time * 15)
  pose[C.height] = -0.2
  pose[C.pitch] = 0.1
  pose[C.hipsYaw] = 0.12 * wiggle
  pose[C.roll] = 0.04 * wiggle
  pose[C.neckPitch] = 0.2
  pose[C.headPitch] = -0.35
  for (let paw = 0; paw < 2; paw++) {
    pose[pawAt(paw, FORWARD)] = 0.12
    pose[pawAt(paw, UP)] = PAW + 0.02 * Math.max(0, Math.sin(time * 15 + paw * Math.PI))
  }
  for (let paw = 2; paw < 4; paw++) pose[pawAt(paw, FORWARD)] = 0.06
  lowTail(pose, clock)
}

// The spring: up off its hind legs, forepaws reaching out ahead, tail streaming behind.
function pounce(pose: Pose, time: number) {
  stand(pose)
  const p = Math.min(1, time / POUNCE.seconds)
  const air = Math.sin(Math.PI * p)
  pose[C.height] = -0.12 + 0.2 * air
  pose[C.pitch] = 0.22 * (p - 0.45)
  pose[C.neckPitch] = 0.1
  pose[C.headPitch] = -0.15
  for (let paw = 0; paw < 2; paw++) {
    pose[pawAt(paw, FORWARD)] = -0.22 * air
    pose[pawAt(paw, UP)] = PAW + 0.1 * air
  }
  for (let paw = 2; paw < 4; paw++) {
    pose[pawAt(paw, FORWARD)] = 0.26 * air
    pose[pawAt(paw, UP)] = PAW + 0.16 * air
    pose[pawAt(paw, TOE)] = 0.8 * air
  }
  for (let k = 0; k < TAIL; k++) pose[C.tailPitch + k] = [0.2, 0, -0.04, -0.04, -0.02, 0, 0.05][k]
}

// Sitting up, it licks a raised forepaw a while, then wipes the paw over its face.
function groom(pose: Pose, clock: number) {
  sit(pose, clock, 0)
  const wipe = smooth(0.35, 0.65, 0.5 + 0.5 * Math.sin(clock * 0.9))
  pose[C.eyes] = 0.3
  pose[C.neckPitch] = 0.3 + 0.75 * (1 - wipe)
  pose[C.headPitch] = 0.5 + 0.2 * (1 - wipe) + 0.08 * (1 - wipe) * Math.sin(clock * 10)
  pose[C.headYaw] = 0.25 * (1 - wipe)
  pose[C.headRoll] = 0.35 * wipe
  pose[pawAt(2, FORWARD)] = 0.1 + 0.04 * wipe * Math.sin(clock * 6)
  pose[pawAt(2, UP)] = 0.6 + 0.1 * wipe
  pose[pawAt(2, TOE)] = 1.3
}

// Over on its back with its belly up, forepaws curled and hind legs loose, tail swishing on the grass. A rub sets
// its paws kneading the air and its eyes narrowing.
function roll(pose: Pose, clock: number, rub: number) {
  stand(pose)
  const happy = smooth(0, 0.4, rub) * smooth(0, 0.4, RUB - rub + 0.4)
  pose[C.eyes] = 0.6 - 0.45 * happy
  pose[C.height] = -0.42
  pose[C.roll] = 1.95 + 0.1 * Math.sin(clock * 0.8) + 0.12 * happy * Math.sin(clock * 5)
  pose[C.spineYaw] = 0.2
  pose[C.chestYaw] = 0.15
  pose[C.neckYaw] = 0.25
  pose[C.headRoll] = -0.7
  pose[C.headPitch] = 0.2
  pose[C.breath] = 0.8
  for (let paw = 0; paw < PAWS; paw++) {
    const knead = happy * 0.05 * Math.sin(clock * 9 + paw * Math.PI)
    pose[pawAt(paw, FORWARD)] = paw < 2 ? 0.12 : -0.08
    pose[pawAt(paw, UP)] = 0.2 + knead
    pose[pawAt(paw, TOE)] = paw < 2 ? 0.4 : 1.3
  }
  for (let k = 0; k < TAIL; k++) {
    pose[C.tailPitch + k] = 0
    pose[C.tailYaw + k] = 0.18 + 0.12 * Math.sin(clock * 1.3 - k * 0.5)
  }
}

// Sitting and watching a butterfly, it swats twice, reaching up with a forepaw.
function swat(pose: Pose, clock: number, time: number, look: number) {
  sit(pose, clock, look)
  const swipe = Math.max(bump(0.2, 0.7, time), bump(0.95, 1.45, time))
  pose[C.pitch] -= 0.08 * swipe
  pose[C.headPitch] = 0.1 - 0.3 * smooth(0, SWAT.up, time)
  pose[pawAt(2, FORWARD)] = -0.09 + 0.3 * swipe
  pose[pawAt(2, UP)] = PAW + 0.36 * swipe
  pose[pawAt(2, TOE)] = swipe
}

const BLEND = 0.55
const QUICK = 0.15
const S = 0.5

// The farm cat drawn: one skinned, vertex-coloured mesh on one material, the authored one once its file has loaded.
// Poses are channel sets; a change of mode eases from wherever the body is to the new pose, and the legs reach their
// paw targets by two-bone IK each frame.
export function buildCat(coat: THREE.ColorRepresentation = 0xffffff) {
  if (!authored) void loadCatModel()
  const geometry = authored ?? builtGeometry()
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, color: coat })
  const mesh = new THREE.SkinnedMesh(geometry, material)
  const bones = skeleton()
  mesh.add(bones[0])
  mesh.bind(new THREE.Skeleton(bones))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  const object = new THREE.Group()
  object.name = 'cat'
  object.scale.setScalar(S)
  object.add(mesh)

  const target = new Float32Array(CHANNELS)
  const from = new Float32Array(CHANNELS)
  const shown = new Float32Array(CHANNELS)
  let mode: Cat['mode'] | null = null
  let since = 0
  const chest = new THREE.Matrix4()
  const joint = new THREE.Vector3()

  const turn = (bone: number, x: number, y: number, z: number) => bones[bone].rotation.set(x, y, z, 'YXZ')

  const reach = (paw: number, pitch: number) => {
    const hind = paw < 2
    const first = hind ? 14 + paw * 4 : 22 + (paw - 2) * 3
    const parent = hind ? bones[B.hips].matrix : chest
    joint.copy(bones[first].position).applyMatrix4(parent)
    const [, rest] = REST[paw]
    const py = shown[pawAt(paw, UP)]
    const pz = rest + shown[pawAt(paw, FORWARD)]
    const foot = shown[pawAt(paw, FOOT)]
    const [l1, l2] = hind ? [HIND.thigh, HIND.shin] : [FORE.arm, FORE.forearm]
    const ty = hind ? py + HIND.hock * Math.cos(foot) : py
    const tz = hind ? pz + HIND.hock * Math.sin(foot) : pz
    const dy = ty - joint.y
    const dz = tz - joint.z
    const d = THREE.MathUtils.clamp(Math.hypot(dy, dz), Math.abs(l1 - l2) + 1e-3, l1 + l2 - 1e-3)
    const aim = Math.atan2(-dz, -dy)
    const a = Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))
    const b = Math.acos((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d))
    const upper = hind ? aim - a : aim + a
    const lower = hind ? aim + b : aim - b
    const toe = shown[pawAt(paw, TOE)]
    bones[first].rotation.set(upper - pitch, 0, 0)
    bones[first + 1].rotation.set(lower - upper, 0, 0)
    if (hind) {
      bones[first + 2].rotation.set(foot - lower, 0, 0)
      bones[first + 3].rotation.set(toe - foot, 0, 0)
    } else bones[first + 2].rotation.set(toe - lower, 0, 0)
  }

  const apply = (time: number) => {
    const p = shown
    bones[B.hips].position.y = 0.56 + p[C.height]
    turn(B.hips, p[C.pitch], p[C.hipsYaw], p[C.roll])
    turn(B.spine, p[C.spinePitch], p[C.spineYaw], 0)
    const breath = 1 + 0.03 * p[C.breath] * Math.sin(time * 2.4)
    bones[B.spine].scale.set(breath, breath, 1)
    turn(B.chest, p[C.chestPitch], p[C.chestYaw], 0)
    turn(B.neck, p[C.neckPitch], p[C.neckYaw], 0)
    turn(B.head, p[C.headPitch], p[C.headYaw], p[C.headRoll])
    bones[B.eyes].scale.set(1, Math.max(0.08, p[C.eyes]), 1)
    for (let k = 0; k < TAIL; k++) turn(B.tail + k, p[C.tailPitch + k], p[C.tailYaw + k], 0)
    for (const bone of [B.hips, B.spine, B.chest]) bones[bone].updateMatrix()
    chest.multiplyMatrices(bones[B.hips].matrix, bones[B.spine].matrix).multiply(bones[B.chest].matrix)
    const hips = p[C.pitch]
    const front = hips + p[C.spinePitch] + p[C.chestPitch]
    for (let paw = 0; paw < PAWS; paw++) reach(paw, paw < 2 ? hips : front)
  }

  return {
    object,
    // Poses the cat for this frame: `cat` is the flock-style state from createCat, `time` a running clock.
    pose(cat: Cat, dt: number, time: number) {
      if (cat.mode !== mode) {
        from.set(mode === null ? target : shown)
        mode = cat.mode
        since = 0
      }
      since += dt
      const phase = (cat.stride / S / STRIDE) % 1
      if (cat.mode === 'walk') walk(target, phase, cat.speed / S, time)
      else if (cat.mode === 'stalk') stalk(target, phase, cat.speed / S, time)
      else if (cat.mode === 'crouch') crouch(target, time, cat.time)
      else if (cat.mode === 'pounce') pounce(target, cat.time)
      else if (cat.mode === 'swat') swat(target, time, cat.time, cat.look)
      else if (cat.mode === 'groom') groom(target, time)
      else if (cat.mode === 'roll') roll(target, time, cat.rub)
      else if (cat.mode === 'sit') sit(target, time, cat.look)
      else if (cat.mode === 'loaf') loaf(target, cat.look)
      else if (cat.mode === 'nap') nap(target, time)
      else stretch(target, cat.time)
      if (cat.mode === 'sit' || cat.mode === 'loaf') {
        const blink = cat.blink < 0 && cat.blink > -BLINK ? 0.08 : 1
        const slow = cat.slowBlink > 0 ? 1 - Math.sin((Math.PI * cat.slowBlink) / 1.4) * 0.92 : 1
        target[C.eyes] *= Math.min(blink, slow)
      }
      const k = smooth(0, cat.mode === 'pounce' || cat.mode === 'swat' ? QUICK : BLEND, since)
      for (let i = 0; i < CHANNELS; i++) shown[i] = from[i] + (target[i] - from[i]) * k
      object.position.set(cat.x, 0, cat.z)
      object.rotation.y = cat.heading
      apply(time)
    },
    dispose() {
      if (geometry !== authored) geometry.dispose()
      material.dispose()
      mesh.skeleton.dispose()
    },
  }
}

export type CatBody = ReturnType<typeof buildCat>

export interface CatOptions {
  hero: Spot
  sound: () => void
  wild?: Wild | null
  sight?: Sight
  // Which of the farm's cats this is: the first has the authored ginger coat, a second a darker one.
  index?: number
}

export const COATS = [0xffffff, 0x8c8478]

// The cat in the scene, stepped on the shared motion runner from the scene's glow and rain. Under reduced motion it
// lies asleep in its first sunny spot and never moves.
export function addCat(scene: THREE.Object3D, home: CatHome, { hero, sound, wild = null, sight, index = 0 }: CatOptions) {
  const farm = createCat(home, rng(hash(`cat:${home.porch.x},${home.porch.z}${index ? `:${index}` : ''}`)), wild)
  const body = buildCat(COATS[index % COATS.length])
  scene.add(body.object)
  const sky: CatSky = { dark: 0, wet: 0 }
  let last = 0
  if (reducedMotion()) {
    farm.cat.mode = 'nap'
    body.pose(farm.cat, 1, 0)
  }
  const stop = reducedMotion()
    ? () => {}
    : play((t) => {
        const dt = Math.min(0.05, t - last)
        last = t
        sky.dark = Number(scene.userData.glow ?? 0)
        sky.wet = Number(scene.userData.precip ?? 0)
        sight?.look()
        farm.step(dt, sky, hero, sight?.sees(farm.cat.x, 0.2, farm.cat.z) ?? true)
        if (farm.cat.heard) sound()
        body.pose(farm.cat, dt, t)
        return true
      })
  return {
    cat: farm.cat,
    object: body.object,
    // A belly rub, if it is rolled over beside him; it mews.
    rub() {
      if (!farm.rub(hero)) return false
      sound()
      return true
    },
    // Calls it over, if it is awake by day within `reach` of him; it greets him as it arrives.
    call: (reach: number) => farm.call(hero, reach),
    keep: (at: Post | null, already?: boolean) => farm.keep(at, already),
    dispose() {
      stop()
      scene.remove(body.object)
      body.dispose()
    },
  }
}
