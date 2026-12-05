import * as THREE from 'three'
import { beeGeometry, birdGeometry, butterflyGeometry, creatureMaterials } from './creatures'
import { type Body, VISITORS } from './visitors'

const SIZE = 192

// How each body sits for its plate in the guide: a bird side on and perched, wings folded; a butterfly or moth from
// above with its wings open, as in a field guide; a bee or dragonfly from above and a little to the side.
const POSES: Record<Body, { geometry: () => THREE.BufferGeometry; flap: number; spread: number; eye: [number, number, number] }> = {
  bird: { geometry: birdGeometry, flap: -0.25, spread: 0.32, eye: [2.3, 0.5, 0.9] },
  butterfly: { geometry: butterflyGeometry, flap: 0.12, spread: 1, eye: [0, 2.6, -0.35] },
  moth: { geometry: butterflyGeometry, flap: 0.05, spread: 1, eye: [0, 2.6, -0.35] },
  bee: { geometry: beeGeometry, flap: 0.25, spread: 1, eye: [1.1, 2.1, 0.7] },
}

let plates: Map<string, string> | null = null

// A small picture of every visitor, drawn once with the same bodies and colours as on the farm, as image URLs by key.
export function portraits() {
  if (plates) return plates
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(SIZE, SIZE, false)
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.4)
  sun.position.set(1.5, 3, 2)
  scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x8a7a64, 1.6), sun)
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 20)
  const materials = creatureMaterials()
  const made = new Map<string, string>()
  const box = new THREE.Box3()
  const size = new THREE.Vector3()
  const geometries = new Map<Body, THREE.BufferGeometry>()
  VISITORS.forEach((visitor, look) => {
    const pose = POSES[visitor.body]
    const geometry = geometries.get(visitor.body) ?? pose.geometry()
    geometries.set(visitor.body, geometry)
    geometry.setAttribute('pose', new THREE.InstancedBufferAttribute(new Float32Array([pose.flap, pose.spread]), 2))
    geometry.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array([look]), 1))
    const mesh = new THREE.InstancedMesh(geometry, materials.material, 1)
    mesh.setMatrixAt(0, new THREE.Matrix4())
    scene.add(mesh)
    const [x, y, z] = pose.eye
    const reach = box.setFromObject(mesh).getSize(size).length()
    camera.position.set(x, y, z).setLength(reach * 1.75)
    camera.lookAt(0, visitor.body === 'bird' ? -0.05 : 0, 0)
    renderer.render(scene, camera)
    made.set(visitor.key, canvas.toDataURL('image/png'))
    scene.remove(mesh)
    mesh.dispose()
  })
  geometries.forEach((geometry) => geometry.dispose())
  materials.dispose()
  renderer.dispose()
  renderer.forceContextLoss()
  plates = made
  return made
}
