import * as THREE from 'three'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

export const CENTRE = [0, 0.035, -0.012] as const
export const shellRings = (segments: number) => Math.round(segments * 0.78)

export interface Shell {
  segments: number
  radii: Float32Array
}

interface MeshEntry {
  offset: number
  vertices: number
  indices: number
  min: number[]
  max: number[]
}

interface ShellEntry {
  offset: number
  segments: number
  count: number
  min: number
  max: number
}

export interface Manifest {
  meshes: Record<string, MeshEntry>
  shells: Record<string, ShellEntry>
  anchors: Record<string, number>
}

const pad4 = (n: number) => (n + 3) & ~3
const meshBytes = (vertices: number, indices: number) => pad4(vertices * 6) + pad4(vertices * 3) + pad4(indices * 2)
const toInt16 = (v: number, min: number, span: number) => Math.round(((v - min) / span) * 65535 - 32768)
const fromInt16 = (q: number, min: number, span: number) => min + ((q + 32768) / 65535) * span

export function encodeParts(parts: Record<string, THREE.BufferGeometry>, shells: Record<string, Shell>, anchors: Record<string, number>) {
  const meshes = Object.entries(parts).map(([name, source]) => {
    const g = source.index ? source : mergeVertices(source, 1e-5)
    g.computeBoundingBox()
    return { name, g, box: g.boundingBox ?? new THREE.Box3() }
  })
  const manifest: Manifest = { meshes: {}, shells: {}, anchors }
  let size = 0
  for (const { name, g, box } of meshes) {
    const vertices = g.attributes.position.count
    const indices = g.index?.count ?? 0
    if (vertices > 65535) throw new Error(`${name} has ${vertices} vertices, more than 16-bit indices can address`)
    manifest.meshes[name] = { offset: size, vertices, indices, min: box.min.toArray(), max: box.max.toArray() }
    size += meshBytes(vertices, indices)
  }
  for (const [name, { segments, radii }] of Object.entries(shells)) {
    manifest.shells[name] = { offset: size, segments, count: radii.length, min: Math.min(...radii), max: Math.max(...radii) }
    size += pad4(radii.length * 2)
  }
  const buffer = new ArrayBuffer(size)
  for (const { name, g } of meshes) {
    const { offset, vertices, indices, min, max } = manifest.meshes[name]
    const pos = g.attributes.position
    const nor = g.attributes.normal
    const positions = new Int16Array(buffer, offset, vertices * 3)
    const normals = new Int8Array(buffer, offset + pad4(vertices * 6), vertices * 3)
    for (let i = 0; i < vertices; i++)
      for (let axis = 0; axis < 3; axis++) {
        positions[i * 3 + axis] = toInt16(pos.getComponent(i, axis), min[axis], Math.max(max[axis] - min[axis], 1e-6))
        normals[i * 3 + axis] = Math.round(nor.getComponent(i, axis) * 127)
      }
    if (g.index) new Uint16Array(buffer, offset + pad4(vertices * 6) + pad4(vertices * 3), indices).set(g.index.array)
  }
  for (const [name, { radii }] of Object.entries(shells)) {
    const { offset, count, min, max } = manifest.shells[name]
    const out = new Int16Array(buffer, offset, count)
    for (let i = 0; i < count; i++) out[i] = toInt16(radii[i], min, Math.max(max - min, 1e-6))
  }
  return { manifest, buffer }
}

export function shellGeometry(segments: number, radii: ArrayLike<number>) {
  const geometry = new THREE.SphereGeometry(1, segments, shellRings(segments))
  geometry.deleteAttribute('uv')
  const pos = geometry.attributes.position
  const u = new THREE.Vector3()
  for (let i = 0; i < pos.count; i++) {
    u.fromBufferAttribute(pos, i).normalize()
    pos.setXYZ(i, CENTRE[0] + u.x * radii[i], CENTRE[1] + u.y * radii[i], CENTRE[2] + u.z * radii[i])
  }
  geometry.computeVertexNormals()
  return geometry
}

export function decodeParts(manifest: Manifest, buffer: ArrayBuffer) {
  const geometries = new Map<string, THREE.BufferGeometry>()
  for (const [name, { offset, vertices, indices, min, max }] of Object.entries(manifest.meshes)) {
    const quantised = new Int16Array(buffer, offset, vertices * 3)
    const packed = new Int8Array(buffer, offset + pad4(vertices * 6), vertices * 3)
    const positions = new Float32Array(vertices * 3)
    const normals = new Float32Array(vertices * 3)
    for (let i = 0; i < positions.length; i++) {
      const axis = i % 3
      positions[i] = fromInt16(quantised[i], min[axis], max[axis] - min[axis])
      normals[i] = packed[i] / 127
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
    if (indices) g.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, offset + pad4(vertices * 6) + pad4(vertices * 3), indices).slice(), 1))
    geometries.set(name, g)
  }
  for (const [name, { offset, segments, count, min, max }] of Object.entries(manifest.shells)) {
    const quantised = new Int16Array(buffer, offset, count)
    geometries.set(name, shellGeometry(segments, Array.from(quantised, (q) => fromInt16(q, min, max - min))))
  }
  return { geometries, anchors: manifest.anchors }
}
