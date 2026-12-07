import * as THREE from 'three'
import { rng } from '../world/plants/kit'

const SIZE = 128

// A tile of soft white marks on clear glass, drawn once into the alpha channel, repeating both ways.
function marks(seed: number, draw: (dot: (x: number, y: number, r: number, a: number) => void, random: () => number) => void) {
  const alpha = new Float32Array(SIZE * SIZE)
  const dot = (cx: number, cy: number, r: number, a: number) => {
    for (let y = Math.floor(cy - r - 1); y <= cy + r + 1; y++)
      for (let x = Math.floor(cx - r - 1); x <= cx + r + 1; x++) {
        const d = Math.hypot(x - cx, y - cy) / r
        if (d >= 1) continue
        const i = ((y + SIZE) % SIZE) * SIZE + ((x + SIZE) % SIZE)
        alpha[i] = Math.min(1, alpha[i] + a * (1 - d * d))
      }
  }
  draw(dot, rng(seed))
  const data = new Uint8Array(SIZE * SIZE * 4)
  alpha.forEach((a, i) => data.set([235, 242, 248, Math.round(a * 255)], i * 4))
  const texture = new THREE.DataTexture(data, SIZE, SIZE)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearFilter
  texture.needsUpdate = true
  return texture
}

// Beads of rain on the glass and runs where they have slid down.
export const rainOnGlass = () =>
  marks(11, (dot, random) => {
    for (let k = 0; k < 70; k++) dot(random() * SIZE, random() * SIZE, 1 + random() * 2.2, 0.95)
    for (let k = 0; k < 14; k++) {
      const x = random() * SIZE
      const top = random() * SIZE
      const length = 14 + random() * 40
      for (let t = 0; t < length; t++) dot(x + Math.sin(t * 0.2 + k) * 0.6, top + t, 0.9 + (t / length) * 0.8, 0.3)
    }
  })

// Flakes drifting past outside.
export const snowPast = () =>
  marks(23, (dot, random) => {
    for (let k = 0; k < 90; k++) dot(random() * SIZE, random() * SIZE, 0.8 + random() * 1.6, 0.9)
  })

// Warm, damp air misting the inside of the glass, beaded with condensation.
export const mistOnGlass = () =>
  marks(37, (dot, random) => {
    for (let k = 0; k < 240; k++) dot(random() * SIZE, random() * SIZE, 6 + random() * 10, 0.07)
    for (let k = 0; k < 160; k++) dot(random() * SIZE, random() * SIZE, 0.7 + random() * 1.3, 0.75)
  })
