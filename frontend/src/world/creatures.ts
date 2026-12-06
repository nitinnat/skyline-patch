import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { coloursOf, PARTS, VISITORS, ZONES } from './visitors'

const CREATURE = `attribute float wing;
attribute float zone;
attribute float look;
attribute vec2 pose;
uniform sampler2D paints;
vec4 paintOf() {
  return texelFetch(paints, ivec2(int(zone + 0.5), int(look + 0.5)), 0);
}
vec3 turned(vec3 p) {
  float a = pose.x * wing;
  return vec3(p.x * cos(a) - p.y * sin(a), p.x * sin(a) + p.y * cos(a), p.z);
}
vec3 flapped(vec3 p) {
  p.x *= mix(1.0, pose.y, abs(wing));
  return turned(p);
}`

// One row for each visitor and one column for each part of its body: the part's colour, and alpha 0 for a part the
// visitor lacks, which the shader folds away to nothing.
function paintTable() {
  const data = new Uint8Array(ZONES * VISITORS.length * 4)
  VISITORS.forEach((visitor, row) =>
    coloursOf(visitor).forEach((hex, column) => {
      if (hex !== undefined) data.set([hex >> 16, (hex >> 8) & 255, hex & 255, 255], (row * ZONES + column) * 4)
    }),
  )
  const texture = new THREE.DataTexture(data, ZONES, VISITORS.length)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.needsUpdate = true
  return texture
}

// The creatures' material: wings hinge on the body's long axis by each instance's pose (wing angle, spread), and each
// part takes its visitor's colour from the paint table, by the instance's `look`.
export function creatureMaterials() {
  const paints = { value: paintTable() }
  const patch = <T extends THREE.Material>(material: T) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.paints = paints
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\n${CREATURE}`)
        .replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= paintOf().rgb;')
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = turned(objectNormal);')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = flapped(transformed) * paintOf().a;')
    }
    material.customProgramCacheKey = () => 'creature-paint'
    return material
  }
  const material = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }))
  const depth = patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }))
  return {
    material,
    depth,
    dispose() {
      material.dispose()
      depth.dispose()
      paints.value.dispose()
    },
  }
}

type Shade = number | ((p: THREE.Vector3) => number)
type Zone = number | ((p: THREE.Vector3) => number)

const point = new THREE.Vector3()
const smoothstep = (low: number, high: number, v: number) => THREE.MathUtils.smoothstep(v, low, high)
const at = (value: Shade, p: THREE.Vector3) => (typeof value === 'number' ? value : value(p))

// A piece of a body: its light and shade (the visitor gives the colour), which part of the body each vertex is, and
// whether it is a wing.
function piece(geometry: THREE.BufferGeometry, shade: Shade, zone: Zone, wing = 0) {
  const position = geometry.attributes.position
  const colors = new Float32Array(position.count * 3)
  const zones = new Float32Array(position.count)
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i)
    colors.fill(at(shade, point), i * 3, i * 3 + 3)
    zones[i] = at(zone, point)
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  geometry.setAttribute('zone', new THREE.BufferAttribute(zones, 1))
  geometry.setAttribute('wing', new THREE.BufferAttribute(new Float32Array(position.count).fill(wing), 1))
  geometry.deleteAttribute('uv')
  return geometry
}

function outline(points: number[][]) {
  const shape = new THREE.Shape()
  shape.moveTo(points[0][0], points[0][1])
  for (const [cx, cy, x, y] of points.slice(1)) shape.quadraticCurveTo(cx, cy, x, y)
  return shape
}

// A right wing lying flat from the hinge along +x, and its mirror with the winding turned back so both face up.
function wings(points: number[][], shade: Shade, zone: Zone, lift = 0, forward = 0) {
  const right = piece(new THREE.ShapeGeometry(outline(points), 8).rotateX(-Math.PI / 2).translate(0, lift, forward), shade, zone, 1)
  const left = right.clone().scale(-1, 1, 1)
  left.setAttribute('wing', new THREE.BufferAttribute(new Float32Array(left.attributes.position.count).fill(-1), 1))
  const { index } = left
  if (index)
    for (let i = 0; i < index.count; i += 3) {
      const first = index.getX(i)
      index.setX(i, index.getX(i + 2))
      index.setX(i + 2, first)
    }
  return [right, left]
}

function merged(parts: THREE.BufferGeometry[]) {
  const geometry = mergeGeometries(parts)
  parts.forEach((part) => part.dispose())
  return geometry
}

export function butterflyGeometry() {
  const z = (part: (typeof PARTS)['butterfly'][number]) => PARTS.butterfly.indexOf(part)
  const reach = (p: THREE.Vector3) => Math.hypot(p.x, p.z)
  const soft = (p: THREE.Vector3) => 1 - 0.22 * smoothstep(0.15, 0.85, reach(p))
  const fore = (p: THREE.Vector3) => (reach(p) < 0.42 ? z('base') : reach(p) < 0.72 ? z('band') : z('tip'))
  const hind = (p: THREE.Vector3) => (reach(p) < 0.5 ? z('hind') : z('edge'))
  return merged([
    piece(new THREE.CapsuleGeometry(0.045, 0.42, 3, 8).rotateX(Math.PI / 2).translate(0, -0.02, 0.02), 1, z('body')),
    ...wings([[0, -0.04], [0.35, -0.5, 0.92, -0.42], [0.85, -0.05, 0.5, 0.06], [0.2, 0.08, 0, 0.06]], soft, fore),
    ...wings([[0, 0.02], [0.55, 0, 0.55, 0.32], [0.45, 0.62, 0.12, 0.42], [0.02, 0.3, 0, 0.02]], soft, hind, -0.005),
    ...wings([[0.2, 0.36], [0.3, 0.62, 0.3, 0.9], [0.36, 0.62, 0.34, 0.38]], 0.9, z('tails'), -0.006),
  ])
}

// A bee, and the head, thorax, abdomen and blades of a dragonfly sharing its head: each visitor shows one or the other.
export function beeGeometry() {
  const z = (part: (typeof PARTS)['bee'][number]) => PARTS.bee.indexOf(part)
  const stripes = (p: THREE.Vector3) => (p.z < -0.42 || Math.floor((p.z + 0.6) * 7) % 2 ? z('dark') : z('light'))
  const fuzz = (p: THREE.Vector3) => 0.82 + 0.18 * smoothstep(-0.3, 0.05, p.y)
  return merged([
    piece(new THREE.SphereGeometry(0.5, 12, 8).scale(0.32, 0.3, 0.5).translate(0, -0.14, -0.08), fuzz, stripes),
    piece(new THREE.SphereGeometry(0.12, 10, 8).translate(0, -0.1, 0.27), 1, z('head')),
    ...wings([[0.02, 0.02], [0.2, -0.16, 0.5, 0.08], [0.45, 0.32, 0.02, 0.12]], 1, z('wings')),
    piece(new THREE.SphereGeometry(0.14, 10, 8).scale(0.9, 0.9, 1.2).translate(0, -0.1, 0.14), fuzz, z('thorax')),
    piece(new THREE.CapsuleGeometry(0.045, 0.95, 3, 8).rotateX(Math.PI / 2).translate(0, -0.1, -0.42), fuzz, z('abdomen')),
    ...wings([[0, 0.03], [0.4, -0.05, 0.8, 0.0], [0.4, 0.1, 0, 0.08]], 1, z('blades'), -0.02, 0.18),
    ...wings([[0, 0.03], [0.4, -0.04, 0.76, 0.02], [0.4, 0.12, 0, 0.09]], 0.95, z('blades'), -0.025, 0.05),
  ])
}

export function birdGeometry() {
  const z = (part: (typeof PARTS)['bird'][number]) => PARTS.bird.indexOf(part)
  const breast = (p: THREE.Vector3) => (p.y < -0.13 + 0.12 * smoothstep(-0.1, 0.25, p.z) ? z('belly') : z('back'))
  const rounded = (p: THREE.Vector3) => 0.85 + 0.15 * smoothstep(-0.3, 0.1, p.y)
  const head = (p: THREE.Vector3) => (p.y > 0.09 ? z('crown') : p.z > 0.47 ? z('mask') : z('cheek'))
  const tipped = (p: THREE.Vector3) => 1 - 0.25 * smoothstep(0.2, 0.6, p.x)
  return merged([
    piece(new THREE.SphereGeometry(0.5, 14, 10).scale(0.44, 0.38, 0.6).translate(0, -0.12, -0.02), rounded, breast),
    piece(new THREE.SphereGeometry(0.19, 12, 8).translate(0, 0.04, 0.37), 1, head),
    piece(new THREE.ConeGeometry(0.055, 0.17, 6).rotateX(Math.PI / 2).translate(0, 0.02, 0.6), 1, z('beak')),
    piece(new THREE.BoxGeometry(0.2, 0.035, 0.36).rotateX(0.35).translate(0, -0.06, -0.5), 1, z('tail')),
    piece(new THREE.ConeGeometry(0.075, 0.24, 6).rotateX(-0.55).translate(0, 0.26, 0.32), 1, z('crest')),
    piece(new THREE.SphereGeometry(0.27, 14, 10).scale(1, 0.95, 0.9).translate(0, 0.07, 0.33), rounded, z('hood')),
    piece(new THREE.SphereGeometry(0.2, 12, 8).scale(1, 0.9, 0.3).translate(0, 0.06, 0.56), 1, z('disc')),
    ...[-0.075, 0.075].map((x) =>
      piece(new THREE.SphereGeometry(0.05, 10, 8).translate(x, 0.09, 0.6), 1, (p: THREE.Vector3) => (p.z > 0.63 ? z('pupils') : z('eyes'))),
    ),
    ...[-1, 1].map((side) =>
      piece(new THREE.ConeGeometry(0.05, 0.16, 5).rotateZ(-0.35 * side).translate(0.13 * side, 0.32, 0.38), 1, z('tufts')),
    ),
    ...[-0.08, 0.08].map((x) => piece(new THREE.CylinderGeometry(0.018, 0.018, 0.24, 4).translate(x, -0.31, 0.04), 1, z('legs'))),
    ...wings([[0, -0.16], [0.45, -0.08, 0.66, 0.4], [0.4, 0.3, 0.38, 0.32], [0.2, 0.36, 0, 0.3]], tipped, z('wing'), 0.02),
  ])
}
