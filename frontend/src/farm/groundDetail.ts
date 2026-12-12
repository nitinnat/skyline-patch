import * as THREE from 'three'

// Grass-scale detail for the open ground: blade strokes, small clumps and a little bare earth, painted once per page
// as a texture that repeats every two tiles. Each texel is a multiplier around 1, so it lays the same pattern over
// whatever colour a season or a sale lot gives the ground and leaves that colour's average alone.

const PERIOD = 2
const SIZE = 256
const BLADES = 30

type Rgb = [number, number, number]

const STRAW: Rgb = [1.2, 1.12, 0.86]
const FRESH: Rgb = [1.06, 1.14, 0.96]
const SHADOW: Rgb = [0.74, 0.8, 0.76]
const EARTH: Rgb = [0.9, 0.76, 0.6]

const lattice = (x: number, y: number, salt: number) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(salt, 982451653)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
const wrap = (n: number, period: number) => ((n % period) + period) % period
const smooth = (t: number) => t * t * (3 - 2 * t)

function noise(u: number, v: number, cells: number, salt: number) {
  const x = u * cells
  const y = v * cells
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const at = (i: number, j: number) => lattice(wrap(ix + i, cells), wrap(iy + j, cells), salt)
  const sx = smooth(x - ix)
  const sy = smooth(y - iy)
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * sx
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * sx
  return top + (bottom - top) * sy
}

// The blade lying uppermost at a point, if any, and how far up it the point lies: short tapering strokes, one to a
// cell, leaning mostly up the screen as standing grass does from the camera's side, each its own tone.
function bladeAt(u: number, v: number) {
  const x = u * BLADES
  const y = v * BLADES
  let found: { tone: Rgb; up: number } | null = null
  let top = -1
  for (let j = -1; j <= 1; j++)
    for (let i = -1; i <= 1; i++) {
      const cx = wrap(Math.floor(x) + i, BLADES)
      const cy = wrap(Math.floor(y) + j, BLADES)
      const dx = x - (Math.floor(x) + i + lattice(cx, cy, 1))
      const dy = y - (Math.floor(y) + j + lattice(cx, cy, 2))
      const turn = Math.PI / 2 + (lattice(cx, cy, 3) - 0.5) * 1.6
      const along = (dx * Math.cos(turn) + dy * Math.sin(turn)) / 0.8
      const across = (dy * Math.cos(turn) - dx * Math.sin(turn)) / 0.17
      const rank = lattice(cx, cy, 5)
      if (Math.abs(along) >= 1 || Math.abs(across) >= 1 - Math.abs(along) || rank <= top) continue
      top = rank
      const tone = lattice(cx, cy, 4)
      found = { tone: tone < 0.35 ? SHADOW : tone < 0.75 ? FRESH : STRAW, up: (1 - along) / 2 }
    }
  return found
}

function paint(u: number, v: number): Rgb {
  const lift = 1 + 0.08 * (noise(u, v, 12, 5) - 0.5) + 0.1 * (noise(u, v, 64, 6) - 0.5)
  const bare = smooth(THREE.MathUtils.clamp((noise(u, v, 24, 7) - 0.8) / 0.08, 0, 1))
  const blade = bladeAt(u, v)
  const channel = (c: 0 | 1 | 2) => {
    const ground = lift * (0.88 + (EARTH[c] - 0.88) * bare)
    return blade && bare < 0.6 ? lift * blade.tone[c] * (0.86 + 0.24 * blade.up) : ground
  }
  return [channel(0), channel(1), channel(2)]
}

const BAND = 16

// The texels, painted a band of rows at a time with a pause after each, then each channel scaled so it averages 1 and
// stored as half its value.
function* painting(): Generator<void, Uint8Array> {
  const texels = new Float64Array(SIZE * SIZE * 3)
  for (let row = 0; row < SIZE; row++) {
    for (let i = 0; i < SIZE; i++) texels.set(paint((i + 0.5) / SIZE, (row + 0.5) / SIZE), (row * SIZE + i) * 3)
    if (row % BAND === BAND - 1) yield
  }
  const means = [0, 0, 0]
  texels.forEach((value, n) => (means[n % 3] += value / (SIZE * SIZE)))
  const data = new Uint8Array(SIZE * SIZE * 4).fill(255)
  texels.forEach((value, n) => (data[Math.floor(n / 3) * 4 + (n % 3)] = Math.min(255, Math.round((value / means[n % 3]) * 127.5))))
  return data
}

export function paintGrassDetail() {
  const steps = painting()
  for (;;) {
    const step = steps.next()
    if (step.done) return step.value
  }
}

function textureOf(data: Uint8Array) {
  const texture = new THREE.DataTexture(data, SIZE, SIZE)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.magFilter = THREE.LinearFilter
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

let detail: THREE.DataTexture | undefined
let painted: Promise<void> | undefined

// A message yields to the next task without the clamping a hidden tab puts on timers.
const nextTask = () =>
  new Promise<void>((resolve) => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.close()
      resolve()
    }
    port2.postMessage(null)
  })

// Paints the detail while the farm loads, a band between tasks, so neither the loading page nor the first frame stalls
// on it. A ground drawn before it is done paints it there and then.
export function paintGrassDetailSoon() {
  painted ??= (async () => {
    const steps = painting()
    for (let step = steps.next(); ; step = steps.next()) {
      if (step.done) {
        detail ??= textureOf(step.value)
        return
      }
      await nextTask()
    }
  })()
  return painted
}

const grassDetail = () => (detail ??= textureOf(paintGrassDetail()))

// Lays the detail over a ground material's colour by where each point lies in the world, so neighbouring meshes run
// on seamlessly. The texture is shared for the page.
export function grassDetailed<M extends THREE.MeshStandardMaterial>(material: M) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.uGrassDetail = { value: grassDetail() }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGrassAt;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvGrassAt = (modelMatrix * vec4(position, 1.0)).xz / ${PERIOD}.0;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uGrassDetail;\nvarying vec2 vGrassAt;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= texture2D(uGrassDetail, vGrassAt).rgb * 2.0;')
  }
  material.customProgramCacheKey = () => `${key.call(material)}-grass`
  return material
}
