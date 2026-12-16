import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FarmOut } from '../api/types'
import { at, Builder, finishMaterial, leaf, sphereGeo, tube, v3 } from '../world/plants/kit'
import type { Season } from '../world/season'
import { isShared } from '../world/shared'
import { type Glow, paint, TINT } from './farmModels'
import type { FarmPlan } from './farmPlan'
import { type GroundsKit, groundsKit } from './groundsModels'

const POST_TOP = 0.76
const SAG = 0.07
const BULBS = 2

interface DoorLook {
  leaves: number[]
  accents: number[]
  bow: number | null
  blooms: number[]
  conifer: boolean
}

const DOOR: Record<Season, DoorLook> = {
  spring: { leaves: [0x6fa84a, 0x86bc58], accents: [0xf29bb8, 0xfaf4ea, 0xf6d04d], bow: null, blooms: [0xf28fae, 0xf6d04d, 0xfaf4ea], conifer: false },
  summer: { leaves: [0x4f8f3e, 0x62a24a], accents: [0xf6d04d, 0xfaf4ea], bow: null, blooms: [0xd9473f, 0xe8645a], conifer: false },
  autumn: { leaves: [0xc9772e, 0xa64b24, 0xd9a23a, 0x8a8a2a], accents: [0xe07b26, 0x7a2a1e], bow: null, blooms: [0xe8892e, 0xd9a23a, 0xb8462a], conifer: false },
  winter: { leaves: [0x2f5e3e, 0x3c6e48], accents: [0xc0392b], bow: 0xb3262a, blooms: [0xc0392b], conifer: true },
}

// The front of the cottage: where its door is and how far its wall stands forward.
export function doorOf(plan: FarmPlan) {
  const cottage = plan.buildings.find(({ name }) => name === 'cottage')
  if (!cottage) return null
  return { x: cottage.x + cottage.door, front: cottage.z + (cottage.d - 0.6) / 2 }
}

// Fairy lights strung post to post along the long fences of every yard, a little slack between posts, glowing with
// the evening.
function stringLights(plan: FarmPlan, farm: FarmOut, glow: Glow) {
  const runs = farm.layout.yards.flatMap((yard) => [
    { z: yard.y - 1.5, out: -1 },
    { z: yard.y + yard.h + 1.5, out: 1 },
  ])
  const spans = plan.rails.flatMap((rail) => {
    const run = rail.along === 'x' && runs.find(({ z }) => Math.abs(z - rail.z) < 0.01)
    return run ? [{ x: rail.x, z: rail.z + run.out * 0.075 }] : []
  })
  const sag = (t: number) => POST_TOP - SAG * 4 * t * (1 - t)
  const group = new THREE.Group()
  if (!spans.length) return group
  const halos = new THREE.InstancedMesh(new THREE.SphereGeometry(0.075, 12, 8), glow.halo, spans.length * BULBS)
  const place = new THREE.Matrix4()
  spans.forEach(({ x, z }, i) => {
    for (let k = 0; k < BULBS; k++) {
      const t = (k + 0.5) / BULBS
      halos.setMatrixAt(i * BULBS + k, place.makeTranslation(x - 0.5 + t, sag(t) - 0.04, z))
    }
  })
  const kit = groundsKit('door')
  if (kit) {
    const strung = (part: string) => mergeGeometries(spans.map(({ x, z }) => kit('Lights', part).clone().translate(x, 0, z)))
    return group.add(new THREE.Mesh(strung('Body'), TINT), new THREE.Mesh(strung('Lamp'), glow.bulb), halos)
  }
  const wires = spans.map(({ x, z }) =>
    tube(Array.from({ length: 7 }, (_, k) => v3(x - 0.5 + k / 6, sag(k / 6), z)), 0.006, 0.006, 4, 10),
  )
  const wire = new THREE.Mesh(mergeGeometries(wires), paint(0x3b3430, 0.6))
  wires.forEach((part) => part.dispose())
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 10, 8).scale(1, 1.3, 1), glow.bulb, spans.length * BULBS)
  for (let i = 0; i < bulbs.count; i++) {
    halos.getMatrixAt(i, place)
    bulbs.setMatrixAt(i, place)
  }
  group.add(wire, bulbs, halos)
  return group
}

// A wreath of leaves and small berries or flowers on the door, in the season's colours, with a bow in winter.
function wreath(look: DoorLook) {
  const b = new Builder()
  b.add(new THREE.TorusGeometry(0.18, 0.038, 8, 32), at(v3(0, 0, 0.01)), 'matte', look.leaves[0])
  const count = 54
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2
    const r = 0.15 + (i % 3) * 0.03
    const color = look.leaves[i % look.leaves.length]
    const shape = leaf({ color, profile: look.conifer ? 'lance' : 'ovate', aspect: look.conifer ? 0.35 : 0.6, fold: 0.2, curl: 0.1 })
    const tilt = new THREE.Matrix4().makeRotationY(a + Math.PI / 2 + (i % 2 ? 0.5 : -0.5))
    b.add(shape, at(v3(Math.cos(a) * r, Math.sin(a) * r, 0.03 + (i % 3) * 0.01), 0.13, 0, -Math.PI / 2 + 0.35, 0).multiply(tilt), 'matte')
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3
    const r = 0.18 + (i % 2 ? 0.015 : -0.01)
    const big = look.accents.length > 2 && i % 3 === 0
    b.add(sphereGeo(10), at(v3(Math.cos(a) * r, Math.sin(a) * r, 0.05), big ? 0.03 : 0.022), 'waxy', look.accents[i % look.accents.length])
  }
  if (look.bow !== null) {
    for (const side of [-1, 1]) {
      b.add(sphereGeo(10), at(v3(side * 0.055, -0.19, 0.06), v3(0.05, 0.03, 0.015), 0, 0, side * 0.4), 'waxy', look.bow)
      b.add(sphereGeo(8), at(v3(side * 0.04, -0.26, 0.055), v3(0.015, 0.05, 0.01), 0, 0, side * -0.3), 'waxy', look.bow)
    }
    b.add(sphereGeo(8), at(v3(0, -0.19, 0.065), 0.022), 'waxy', look.bow)
  }
  return b
}

// A wooden planter of the season's flowers by the door, or a little evergreen with berries in winter.
function planter(look: DoorLook) {
  const box = new Builder()
  box.add(new RoundedBoxGeometry(0.42, 0.26, 0.26, 2, 0.03), at(v3(0, 0.13, 0)), 'matte', 0x8f6238)
  box.add(new RoundedBoxGeometry(0.46, 0.04, 0.3, 2, 0.015), at(v3(0, 0.26, 0)), 'matte', 0x7a512d)
  box.add(new RoundedBoxGeometry(0.38, 0.02, 0.22, 1, 0.01), at(v3(0, 0.265, 0)), 'matte', 0x4a3426)
  const green = new Builder()
  if (look.conifer) {
    for (const [r, h, y] of [[0.14, 0.26, 0.13], [0.11, 0.22, 0.27], [0.07, 0.16, 0.38]])
      green.add(new THREE.ConeGeometry(r, h, 12).translate(0, y, 0), at(v3()), 'matte', 0x2f5e3e)
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4
      green.add(sphereGeo(8), at(v3(Math.cos(a) * 0.06, 0.07 + i * 0.04, Math.sin(a) * 0.06 + 0.03), 0.016), 'waxy', look.blooms[0])
    }
    return { box, green }
  }
  for (let i = 0; i < 7; i++) {
    const x = -0.15 + (i % 4) * 0.1 + (i >= 4 ? 0.05 : 0)
    const z = i >= 4 ? 0.04 : -0.04
    const height = 0.12 + ((i * 37) % 5) * 0.015
    green.add(tube([v3(x, 0, z), v3(x * 1.1, height * 0.6, z), v3(x * 1.15, height, z)], 0.008, 0.006, 4), at(v3()), 'matte', 0x4f8a3a)
    green.add(leaf({ color: 0x5a9a44, profile: 'ovate', aspect: 0.6 }), at(v3(x, 0.03, z), 0.1, i * 1.3, -0.9, 0), 'matte')
    green.add(sphereGeo(10), at(v3(x * 1.15, height + 0.02, z), v3(0.045, 0.032, 0.045)), 'petal', look.blooms[i % look.blooms.length])
  }
  return { box, green }
}

function mesh(builder: Builder, sway: boolean) {
  const group = new THREE.Group()
  for (const [finish, geometry] of builder.geometries()) {
    const part = new THREE.Mesh(geometry, finishMaterial(finish, { sway }))
    part.castShadow = true
    part.receiveShadow = true
    group.add(part)
  }
  return group
}

// The authored wreath, doormat and planter at the door, placed where the built ones stand. The wreath is the dried one
// he made at the workshop when this season's hangs on the door.
function authoredDoor(kit: GroundsKit, door: { x: number; front: number }, season: Season, made: boolean) {
  const named = season[0].toUpperCase() + season.slice(1)
  const piece = (name: string, material: THREE.Material, x: number, z: number) => {
    const mesh = new THREE.Mesh(kit(name), material)
    mesh.position.set(x, 0, z)
    mesh.castShadow = name !== 'Mat'
    mesh.receiveShadow = true
    return mesh
  }
  const planter = piece('Planter', TINT, door.x - 0.82, door.front + 0.2)
  planter.add(piece(`Green${named}`, finishMaterial('matte', { sway: true }), 0, 0).translateY(0.27))
  return [piece(made ? 'WreathDried' : `Wreath${named}`, TINT, door.x, door.front + 0.07), piece('Mat', TINT, door.x, door.front + 0.72), planter]
}

// The lived-in touches about the home: fairy lights on the yard fences, and at the cottage door a seasonal wreath, a
// doormat and a planter, authored once their file has loaded and built in code until then. Everything here is owned by
// this group except the shared paints, plant finishes, glow and authored pieces.
export function buildHomestead(plan: FarmPlan, farm: FarmOut, glow: Glow, season: Season) {
  const group = Object.assign(new THREE.Group(), { name: 'homestead' })
  group.add(stringLights(plan, farm, glow))
  const door = doorOf(plan)
  const kit = groundsKit('door')
  if (door && kit) group.add(...authoredDoor(kit, door, season, farm.door_wreath))
  else if (door) {
    const look = DOOR[season]
    const ring = mesh(wreath(look), false)
    ring.position.set(door.x, 1.2, door.front + 0.07)
    const mat = new THREE.Mesh(new RoundedBoxGeometry(0.72, 0.025, 0.4, 2, 0.01), paint(0xb08a55, 1))
    mat.position.set(door.x, 0.013, door.front + 0.72)
    mat.receiveShadow = true
    const { box, green } = planter(look)
    const pot = mesh(box, false)
    const plants = mesh(green, true)
    plants.position.y = 0.27
    const stand = new THREE.Group().add(pot, plants)
    stand.position.set(door.x - 0.82, 0, door.front + 0.2)
    group.add(ring, mat, stand)
  }
  return {
    group,
    dispose() {
      group.removeFromParent()
      group.traverse((part) => {
        if (part instanceof THREE.InstancedMesh) part.dispose()
        if (part instanceof THREE.Mesh && !isShared(part.geometry)) part.geometry.dispose()
      })
    },
  }
}
