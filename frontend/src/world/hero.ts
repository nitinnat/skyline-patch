import * as THREE from 'three'
import { ACTION_SECONDS, advance, type AnimState, blendPose, gait, initialAnim, play, type Pose, STROLL, weights } from './heroAnim'
import { type Figure, loadHeroModel, sculptedFigure } from './heroBody'
import { decodeParts, type Manifest } from './heroParts'
import { modelFiles } from './modelFiles'
import type { Outfit } from './types'

const mats = new Map<string, THREE.MeshPhysicalMaterial>()
const mat = (color: number, roughness = 0.8, sheen = 0) => {
  const id = `${color}-${roughness}-${sheen}`
  let found = mats.get(id)
  if (!found) {
    found = new THREE.MeshPhysicalMaterial({
      color,
      roughness,
      metalness: 0,
      envMapIntensity: 0.5,
      sheen,
      sheenRoughness: 0.8,
      sheenColor: 0xffffff,
      side: THREE.DoubleSide,
    })
    mats.set(id, found)
  }
  return found
}
const place = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
  const m = new THREE.Mesh(geometry, material)
  m.position.set(x, y, z)
  m.castShadow = true
  m.receiveShadow = true
  parent.add(m)
  return m
}
const group = (parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}

const SKIN = 0xb47e57
const HAIR = 0x1a1412
const BEARD = 0x231a16

type Parts = ReturnType<typeof decodeParts>
let loading: Promise<Parts> | undefined

export function loadHeroParts() {
  loading ??= Promise.all(
    ['hero.json', 'hero.bin'].map((file) =>
      modelFiles.fetch(`models/hero/${file}`).then((response) => {
        if (!response.ok) throw new Error(`Could not load the hero (${response.status}).`)
        return response
      }),
    ),
  )
    .then(async ([manifest, buffer]): Promise<[Manifest, ArrayBuffer]> => [await manifest.json(), await buffer.arrayBuffer()])
    .then(([manifest, buffer]) => decodeParts(manifest, buffer))
    .catch((error: unknown) => {
      loading = undefined
      throw error
    })
  return loading
}

const geo = new Map<string, THREE.BufferGeometry>()
function cached(key: string, make: () => THREE.BufferGeometry) {
  let found = geo.get(key)
  if (!found) {
    found = make()
    geo.set(key, found)
  }
  return found
}


function eyes(head: THREE.Object3D, eyeZ: number) {
  const out: THREE.Group[] = []
  for (const s of [-1, 1]) {
    const x = s * 0.083
    const y = 0.012
    const eye = group(head, x, y, eyeZ - 0.012)
    eye.rotation.y = s * 0.22
    place(eye, cached('eye-ball', () => new THREE.SphereGeometry(1, 32, 20)), mat(0xf3eee7, 0.25)).scale.set(0.034, 0.028, 0.02)
    place(eye, cached('eye-ball', () => new THREE.SphereGeometry(1, 32, 20)), mat(0x3b2416, 0.2), 0, -0.001, 0.012).scale.set(
      0.019,
      0.02,
      0.012,
    )
    place(eye, cached('eye-pupil', () => new THREE.SphereGeometry(1, 24, 16)), mat(0x0d0907, 0.15), 0, -0.001, 0.019).scale.set(
      0.009,
      0.0095,
      0.006,
    )
    place(eye, cached('eye-glint', () => new THREE.SphereGeometry(0.0045, 12, 8)), mat(0xffffff, 0.05), -0.006, 0.007, 0.024)
    const lash = place(
      eye,
      cached('eye-lash', () => new THREE.TorusGeometry(0.031, 0.0045, 8, 32, Math.PI * 0.92)),
      mat(0x161110, 0.6),
      0,
      -0.001,
      0.009,
    )
    lash.rotation.z = Math.PI * 0.04
    out.push(eye)
  }
  return out
}

function mouth(head: THREE.Object3D, mouthZ: number) {
  const y = -0.106
  const m = place(head, cached('mouth', () => new THREE.TorusGeometry(0.036, 0.0045, 8, 28, 1.75)), mat(0x5a2e24, 0.6), 0, y + 0.033, mouthZ - 0.005)
  m.rotation.set(-0.22, 0, -Math.PI / 2 - 0.875)
  m.castShadow = false
}

interface OutfitSpec {
  top: number
  pants: number
  sleeveColor?: number
  feet: [string, number, number][]
  cargo?: boolean
  overColor?: number
  buttons?: { count: number; y: number; z: number; step: number; tilt: number; size: number; color: number }
}

const OUTFITS: Record<Outfit, OutfitSpec> = {
  everyday: {
    top: 0x6b7550,
    pants: 0x2e3a55,
    feet: [
      ['sneaker', 0xf2f0eb, 0.6],
      ['sole', 0xd3cdc3, 0.85],
    ],
    buttons: { count: 3, y: 0.81, z: 0.126, step: 0.032, tilt: 0.002, size: 0.009, color: 0xe3dccb },
  },
  weekend: {
    top: 0x34497a,
    pants: 0xc9b48d,
    feet: [
      ['foot', SKIN, 0.55],
      ['sandal', 0x744b2d, 0.6],
    ],
    buttons: { count: 4, y: 0.82, z: 0.124, step: 0.04, tilt: 0.003, size: 0.008, color: 0xe8dcc1 },
  },
  gardening: {
    top: 0x9b9d9f,
    pants: 0x5d5a47,
    sleeveColor: 0x8a4334,
    feet: [
      ['boot', 0x6e482d, 0.7],
      ['sole', 0x2f241d, 0.9],
    ],
    cargo: true,
    overColor: 0x8a4334,
  },
}

function builtFigure(key: Outfit, beard: boolean, { geometries, anchors }: Parts): Figure {
  const part = (name: string) => {
    const found = geometries.get(name)
    if (!found) throw new Error(`The baked hero has no ${name}.`)
    return found
  }
  const o = OUTFITS[key]
  const root = new THREE.Group()
  const body = group(root)
  place(body, part(`torso-${key}`), mat(o.top, 0.92, 0.4))
  if (o.overColor) place(body, part(`over-${key}`), mat(o.overColor, 0.95, 0.5))
  if (o.buttons) {
    const { count, y, z, step, tilt, size, color } = o.buttons
    for (let k = 0; k < count; k++)
      place(body, cached(`button-${size}`, () => new THREE.SphereGeometry(size, 12, 8)), mat(color, 0.3), 0, y - k * step, z - k * tilt)
  }
  place(body, part('pelvis'), mat(o.pants, 0.95, 0.3))

  const neck = group(body, 0, 0.86, 0)
  const head = group(neck, 0, 0.27, 0)
  const face = place(head, part('face'), mat(SKIN, 0.55, 0.15))
  place(head, part('hair'), mat(HAIR, 0.42))
  const beardMesh = place(head, part('beard'), mat(BEARD, 0.9))
  place(head, part('brows'), mat(HAIR, 0.7))
  const eyeGroups = eyes(head, anchors.eyeZ)
  mouth(head, anchors.mouthZ)

  const arms = [-1, 1].map((s) => {
    const shoulder = group(body, s * 0.205, 0.775, 0)
    shoulder.rotation.z = s * 0.1
    place(shoulder, part(`sleeve-${key}`), mat(o.sleeveColor ?? o.top, 0.92, 0.4))
    place(shoulder, part('arm'), mat(SKIN, 0.55, 0.15))
    return { shoulder, hand: group(shoulder, 0, -0.39, 0.03) }
  })
  const watch = place(arms[1].shoulder, cached('watch', () => new THREE.TorusGeometry(0.046, 0.009, 10, 32)), mat(0x2b2724, 0.35), 0, -0.29, 0)
  watch.rotation.x = Math.PI / 2
  place(arms[1].shoulder, cached('watch-face', () => new THREE.CylinderGeometry(0.018, 0.018, 0.008, 24)), mat(0xd9d4cb, 0.2), 0.045, -0.29, 0).rotation.z =
    Math.PI / 2

  const legs = [-1, 1].map((s) => {
    const hip = group(root, s * 0.085, 0.41, 0)
    place(hip, part(`leg-${o.cargo ? s : 0}`), mat(o.pants, 0.95, 0.3))
    for (const [name, color, roughness] of o.feet) place(hip, part(name), mat(color, roughness, name === 'foot' ? 0.15 : 0))
    return hip
  })

  const can = group(arms[0].hand, 0, -0.02, 0.06)
  place(can, cached('can-body', () => new THREE.CylinderGeometry(0.07, 0.078, 0.15, 32)), mat(0x5d8f7b, 0.35), 0, -0.07, 0.02)
  place(can, cached('can-handle', () => new THREE.TorusGeometry(0.055, 0.011, 10, 28, Math.PI)), mat(0x4c7a68, 0.35), 0, 0.02, 0.02)
  place(can, cached('can-spout', () => new THREE.CylinderGeometry(0.009, 0.018, 0.2, 14)), mat(0x5d8f7b, 0.35), 0, -0.05, 0.13).rotation.x = 1.05

  beardMesh.visible = beard

  return {
    root,
    face,
    faceAt: new THREE.Vector3(0, 1.13, 0),
    pose(j) {
      body.position.y = j.bodyY
      body.rotation.x = j.bodyX
      neck.rotation.set(j.neckX, j.neckY, j.neckZ)
      legs[0].rotation.x = j.legL
      legs[1].rotation.x = j.legR
      arms[0].shoulder.rotation.x = j.armLX
      arms[0].shoulder.rotation.z = j.armLZ
      arms[1].shoulder.rotation.x = j.armRX
      // With no elbow to bend, his free arm goes up over his head to wave.
      arms[1].shoulder.rotation.z = 0.1 + j.armRZ * 1.2 + j.foreRZ
      can.rotation.x = j.canX
    },
    blink(shut) {
      for (const eye of eyeGroups) eye.scale.y = shut ? 0.1 : 1
    },
    seeThrough() {},
    spout: (into) => can.localToWorld(into.set(0, -0.12, 0.23)),
  }
}

const FILL = 1.2
const dropGeo = new THREE.SphereGeometry(0.011, 8, 6)
const dropMat = new THREE.MeshStandardMaterial({ color: 0x9ad3ff, roughness: 0.2, transparent: true, opacity: 0.85 })

export interface HeroOptions {
  outfit: Outfit
  beard: boolean
}

export interface Hero {
  object: THREE.Object3D
  play(pose: Pose): void
  // `pace` is the ground he covers a second as he walks, in the world's lengths: a stroll's when it is not given.
  update(dt: number, pace?: number): void
}

// The sculpted gardener, or the one built in code when his file could not be had.
export async function buildHero({ outfit, beard }: HeroOptions): Promise<Hero> {
  const model = await loadHeroModel()
  const figure = model ? sculptedFigure(model, outfit, beard) : builtFigure(outfit, beard, await loadHeroParts())
  const { root, faceAt } = figure
  const fill = new THREE.PointLight(0xffd6ae, 0, 2, 2)
  root.add(fill)
  const viewer = new THREE.Vector3(0, faceAt.y, 1)
  const size = new THREE.Vector3()
  let dark = 0
  figure.face.onBeforeRender = (_renderer, scene, camera) => {
    root.worldToLocal(viewer.setFromMatrixPosition(camera.matrixWorld))
    dark = Number(scene.userData.glow ?? 0)
    figure.seeThrough(Boolean(scene.userData.behind))
  }
  let state: AnimState = initialAnim()
  let t = 0
  let cycle = 0
  let blinkAt = 1 + Math.random() * 3
  const drops: { mesh: THREE.Mesh; v: THREE.Vector3 }[] = []
  const spout = new THREE.Vector3()

  return {
    object: root,
    play(pose: Pose) {
      state = play(state, pose)
    },
    update(dt: number, pace?: number) {
      t += dt
      const scale = root.getWorldScale(size).x
      const speed = pace === undefined ? STROLL : pace / scale
      cycle = (cycle + (dt * gait(speed).cadence) / 2) % 1
      fill.position.copy(viewer).setY(Math.max(viewer.y, faceAt.y)).sub(faceAt).setLength(0.8).add(faceAt)
      fill.distance = 2 * scale
      fill.intensity = FILL * dark * scale * scale
      state = advance(state, dt)
      const mix = weights(state)
      figure.pose(blendPose(mix, t, { cycle, speed, since: state.action ? ACTION_SECONDS[state.action] - state.actionLeft : 0 }))

      const since = t - blinkAt
      if (since > 0.13) blinkAt = t + 2.5 + Math.random() * 3
      figure.blink(since > 0 && since < 0.13)

      if ((mix.water ?? 0) > 0.7 && Math.random() < dt * 25) {
        const mesh = new THREE.Mesh(dropGeo, dropMat)
        root.updateMatrixWorld()
        root.worldToLocal(mesh.position.copy(figure.spout(spout)))
        root.add(mesh)
        drops.push({ mesh, v: new THREE.Vector3(0, -0.2, 0.5) })
      }
      for (let i = drops.length - 1; i >= 0; i--) {
        const drop = drops[i]
        drop.v.y -= 3 * dt
        drop.mesh.position.addScaledVector(drop.v, dt)
        if (drop.mesh.position.y < 0.01) {
          root.remove(drop.mesh)
          drops.splice(i, 1)
        }
      }
    },
  }
}
