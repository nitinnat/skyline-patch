import * as THREE from 'three'
import { clock, now, play, reducedMotion } from './motion'
import { LITTER, PETALS } from './palette'
import type { Season } from './season'

export interface Area {
  x: number
  z: number
  w: number
  d: number
}

interface Look {
  count: number
  shape: () => THREE.BufferGeometry
  colors: number[]
  fall: number
  sway: number
  spin: number
  gust: number
  // Fireflies and glints glow near the grass, coming out from this part of the moment on.
  glow?: { from: number }
}

// A season's turn, or one of the garden's firsts of the year: the first frost glinting on the grass, or warm motes over
// the first harvest. The first snow and the first flower borrow winter's snow and spring's petals.
export type Flourish = Season | 'frost' | 'harvest'

const LOOKS: Record<Flourish, Look> = {
  spring: { count: 240, shape: () => new THREE.PlaneGeometry(0.15, 0.1), colors: PETALS, fall: 0.5, sway: 0.5, spin: 2.2, gust: 0.25 },
  summer: {
    count: 110,
    shape: () => new THREE.SphereGeometry(0.06, 6, 4),
    colors: [0xfff3a6, 0xdcff8f, 0xffe27a],
    fall: -0.22,
    sway: 0.4,
    spin: 0,
    gust: 0,
    glow: { from: 0.45 },
  },
  autumn: { count: 180, shape: () => new THREE.PlaneGeometry(0.22, 0.13), colors: LITTER, fall: 0.85, sway: 0.9, spin: 3.4, gust: 2.4 },
  winter: {
    count: 460,
    shape: () => new THREE.IcosahedronGeometry(0.045, 0),
    colors: [0xffffff, 0xeef4ff],
    fall: 0.42,
    sway: 0.25,
    spin: 0,
    gust: 0.15,
  },
  frost: {
    count: 320,
    shape: () => new THREE.OctahedronGeometry(0.07, 0),
    colors: [0xffffff, 0xdff1ff, 0xc4e4ff],
    fall: -0.03,
    sway: 0.08,
    spin: 1.6,
    gust: 0,
    glow: { from: 0 },
  },
  harvest: {
    count: 260,
    shape: () => new THREE.SphereGeometry(0.09, 6, 4),
    colors: [0xffc23d, 0xff9f1c, 0xffe08a],
    fall: -0.3,
    sway: 0.35,
    spin: 0,
    gust: 0,
    glow: { from: 0 },
  },
}

export const FLOURISH_SECONDS = 10
const HEIGHT = 7
const FADE_IN = 1
const FADE_OUT = 1.5
const CUT = 0.8

const rand = (seed: number) => {
  const n = Math.sin(seed * 78.233) * 43758.5453
  return n - Math.floor(n)
}
const wrap = (at: number, size: number) => ((at % size) + size) % size

const matrix = new THREE.Matrix4()
const at = new THREE.Vector3()
const turn = new THREE.Quaternion()
const tumble = new THREE.Euler()
const size = new THREE.Vector3()

// The season arriving over the yards: blossom petals drifting, fireflies rising, a gust of leaves or the first snow; or a
// first of the year, the same way.
// One instanced mesh, gone once it has faded out; `end` fades it out early.
export function playSeasonFlourish(parent: THREE.Object3D, flourish: Flourish, area: Area) {
  const look = LOOKS[flourish]
  const reduced = reducedMotion()
  const count = Math.round(look.count * (reduced ? 0.35 : 1))
  const pace = reduced ? 0.5 : 1
  const geometry = look.shape()
  const material = look.glow
    ? new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
    : new THREE.MeshLambertMaterial({ transparent: true, side: THREE.DoubleSide, depthWrite: false })
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.name = 'season-flourish'
  mesh.frustumCulled = false
  const seeds = Array.from({ length: count }, (_, i) => ({
    x: rand(i + 1) * (area.w + 4) - 2,
    z: rand(i + 2) * (area.d + 4) - 2,
    y: rand(i + 3) * HEIGHT,
    phase: rand(i + 4) * Math.PI * 2,
    speed: 0.7 + rand(i + 5) * 0.6,
    scale: 0.8 + rand(i + 6) * 0.5,
    delay: look.glow ? FLOURISH_SECONDS * (look.glow.from + rand(i + 7) * 0.3) : rand(i + 7) * 1.5,
  }))
  const color = new THREE.Color()
  seeds.forEach((_, i) => mesh.setColorAt(i, color.setHex(look.colors[i % look.colors.length])))
  parent.add(mesh)
  let until = FLOURISH_SECONDS

  const stop = play((t) => {
    if (t >= until) {
      finish()
      return false
    }
    material.opacity = Math.min(1, t / FADE_IN, (until - t) / (until === FLOURISH_SECONDS ? FADE_OUT : CUT))
    const gust = look.gust * pace * Math.sin(Math.min(1, t / FLOURISH_SECONDS) * Math.PI) ** 2
    seeds.forEach((seed, i) => {
      const life = t - seed.delay
      if (life < 0) {
        mesh.setMatrixAt(i, matrix.makeScale(0, 0, 0))
        return
      }
      const drift = seed.phase + life * 1.3 * pace
      const height = look.glow
        ? 0.2 + seed.y * 0.25 - look.fall * pace * seed.speed * life
        : HEIGHT - wrap(HEIGHT - seed.y + look.fall * pace * seed.speed * life, HEIGHT)
      at.set(
        area.x + wrap(seed.x + look.sway * Math.sin(drift) + gust * life, area.w + 4) - 2,
        height,
        area.z + seed.z + look.sway * Math.cos(drift * 0.8),
      )
      const blink = look.glow ? Math.max(0, Math.sin(life * 2.4 + seed.phase)) * Math.min(1, life) : 1
      tumble.set(drift * look.spin * pace, drift * 0.7, drift * look.spin * 0.6 * pace)
      size.setScalar(seed.scale * blink)
      mesh.setMatrixAt(i, matrix.compose(at, turn.setFromEuler(tumble), size))
    })
    mesh.instanceMatrix.needsUpdate = true
    return true
  })

  function finish() {
    stop()
    parent.remove(mesh)
    mesh.dispose()
    geometry.dispose()
    material.dispose()
  }

  const started = now()
  return {
    end() {
      until = Math.min(until, clock.value - started + CUT)
    },
    dispose: finish,
  }
}
