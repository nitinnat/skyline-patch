import * as THREE from 'three'
import { flash, MOST } from './fireflies'
import { MEET } from './flock'
import { reducedMotion } from './motion'
import type { Spot } from './visitors'

const GLOW = 32
// The flash's yellow (USA-NPN gives it as yellow) and how far a firefly wanders from its patch of grass.
const YELLOW = new THREE.Color(1, 0.92, 0.38)
const WANDER = 0.6
// A flash is a point of light, the same few pixels across however near or far the camera is.
const FLASH_PX = 16

// A soft round glow, bright in the middle and gone at the edge, for every flash.
function glowTexture() {
  const pixels = new Uint8Array(GLOW * GLOW * 4)
  for (let y = 0; y < GLOW; y++)
    for (let x = 0; x < GLOW; x++) {
      const r = Math.hypot(x + 0.5 - GLOW / 2, y + 0.5 - GLOW / 2) / (GLOW / 2)
      const i = (y * GLOW + x) * 4
      pixels.fill(255, i, i + 3)
      pixels[i + 3] = Math.round(255 * Math.max(0, 1 - r) ** 1.8)
    }
  const texture = new THREE.DataTexture(pixels, GLOW, GLOW)
  texture.needsUpdate = true
  return texture
}

// The evening's fireflies as one set of points, one draw call: each low over its patch of grass, flashing on its own
// phase and climbing through the flash's J as it drifts. Reduced motion holds each still in a slow, soft pulse.
export function createFireflySwarm(scale = 1) {
  const positions = new Float32Array(MOST * 3)
  const colors = new Float32Array(MOST * 3)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setDrawRange(0, 0)
  const texture = glowTexture()
  const material = new THREE.PointsMaterial({
    size: FLASH_PX * Math.min(window.devicePixelRatio, 2),
    sizeAttenuation: false,
    // Added light, which fog would only fade to nothing rather than veil.
    fog: false,
    map: texture,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })
  const points = new THREE.Points(geometry, material)
  points.name = 'fireflies'
  points.frustumCulled = false
  points.visible = false
  const homes: Spot[] = []
  const flies = Array.from({ length: MOST }, (_, i) => {
    const seed = (n: number) => {
      const s = Math.sin((i + 1) * n) * 43758.5453
      return s - Math.floor(s)
    }
    return { phase: seed(12.9), lift: 0.35 + 0.4 * seed(78.2), a: seed(39.3) * 6.28, b: seed(17.7) * 6.28, x: 0, y: 0, z: 0, bright: 0 }
  })

  return {
    points,
    count: () => homes.length,
    settle(spots: Spot[]) {
      homes.length = 0
      homes.push(...spots.slice(0, MOST))
      geometry.setDrawRange(0, homes.length)
      points.visible = homes.length > 0
    },
    // Moves every firefly to `time` seconds in a dark of `dark`; true if one shining is within meeting reach of `hero`.
    step(time: number, dark: number, hero: Spot) {
      const still = reducedMotion()
      let near = false
      homes.forEach((home, i) => {
        const fly = flies[i]
        const { bright, climb } = still ? { bright: 0.45 + 0.2 * Math.sin(time * 0.8 + fly.phase * 6.28), climb: 0 } : flash(time, fly.phase)
        const roam = still ? 0 : WANDER
        fly.x = home.x + Math.sin(time * 0.13 + fly.a) * roam
        fly.z = home.z + Math.cos(time * 0.11 + fly.b) * roam
        fly.y = home.y + (fly.lift + 0.25 * climb) * scale
        fly.bright = bright * Math.min(1, dark * 2)
        positions[i * 3] = fly.x
        positions[i * 3 + 1] = fly.y
        positions[i * 3 + 2] = fly.z
        colors[i * 3] = YELLOW.r * fly.bright
        colors[i * 3 + 1] = YELLOW.g * fly.bright
        colors[i * 3 + 2] = YELLOW.b * fly.bright
        if (fly.bright > 0.1 && Math.hypot(fly.x - hero.x, fly.z - hero.z) < MEET) near = true
      })
      geometry.attributes.position.needsUpdate = true
      geometry.attributes.color.needsUpdate = true
      return near
    },
    // The brightest firefly now, for the label over a newly met one.
    brightest(): Spot | null {
      let best: (typeof flies)[number] | null = null
      for (let i = 0; i < homes.length; i++) if (!best || flies[i].bright > best.bright) best = flies[i]
      return best
    },
    dispose() {
      points.removeFromParent()
      geometry.dispose()
      material.dispose()
      texture.dispose()
    },
  }
}

export type FireflySwarm = ReturnType<typeof createFireflySwarm>
