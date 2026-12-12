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

// The texels, each channel scaled so it averages 1 and stored as half its value.
export function paintGrassDetail() {
  const texels = Array.from({ length: SIZE * SIZE }, (_, n) => paint(((n % SIZE) + 0.5) / SIZE, (Math.floor(n / SIZE) + 0.5) / SIZE))
  const means = [0, 1, 2].map((c) => texels.reduce((sum, texel) => sum + texel[c], 0) / texels.length)
  const data = new Uint8Array(SIZE * SIZE * 4)
  texels.forEach((texel, n) => data.set([...texel.map((value, c) => Math.min(255, Math.round((value / means[c]) * 127.5))), 255], n * 4))
  return data
}

let detail: THREE.DataTexture | undefined
const grassDetail = () => {
  if (detail) return detail
  detail = new THREE.DataTexture(paintGrassDetail(), SIZE, SIZE)
  detail.wrapS = detail.wrapT = THREE.RepeatWrapping
  detail.magFilter = THREE.LinearFilter
  detail.minFilter = THREE.LinearMipmapLinearFilter
  detail.generateMipmaps = true
  detail.anisotropy = 4
  detail.needsUpdate = true
  return detail
}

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
