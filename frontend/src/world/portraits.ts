import * as THREE from 'three'
import { beeGeometry, birdGeometry, butterflyGeometry, creatureMaterials } from './creatures'
import { acquireVisitor, poseVisitor, type VisitorAsset } from './visitorModels'
import { type Body, coloursOf, VISITORS, type Visitor } from './visitors'

const SIZE = 192

// A kind is drawn at its own size against the largest of its body, so a chickadee plate stays smaller than a blue jay's.
export const plateFill = (visitor: Visitor) =>
  visitor.size / Math.max(...VISITORS.filter(({ body }) => body === visitor.body).map(({ size }) => size))

// How each body sits for its plate in the guide: a bird side on and perched, wings folded; a butterfly or moth from
// above with its wings open, as in a field guide; a bee or dragonfly from above and a little to the side.
const POSES: Record<Body, { geometry: () => THREE.BufferGeometry; flap: number; spread: number; eye: [number, number, number]; distance: number }> = {
  bird: { geometry: birdGeometry, flap: -0.25, spread: 0.32, eye: [2.3, 0.5, 0.9], distance: 1.25 },
  butterfly: { geometry: butterflyGeometry, flap: 0.12, spread: 1, eye: [0, 2.6, -0.35], distance: 1.75 },
  moth: { geometry: butterflyGeometry, flap: 0.05, spread: 1, eye: [0, 2.6, -0.35], distance: 1.75 },
  bee: { geometry: beeGeometry, flap: 0.25, spread: 1, eye: [1.1, 2.1, 0.7], distance: 1.7 },
}

let plates: Promise<Map<string, string>> | undefined

// A small picture of every visitor, drawn once with the same bodies and colours as on the farm, as image URLs by key.
export function portraits() {
  return plates ??= renderPortraits().catch((error: unknown) => {
    plates = undefined
    console.warn('[portraits] Could not render the Field guide', error)
    return new Map()
  })
}

async function renderPortraits() {
  const leases = VISITORS.map(({ key }) => acquireVisitor(key))
  try {
    return drawPortraits(await Promise.all(leases.map(({ ready }) => ready)))
  } finally {
    for (const lease of leases) lease.release()
  }
}

function drawPortraits(assets: (VisitorAsset | null)[]) {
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
  const middle = new THREE.Vector3()
  const point = new THREE.Vector3()
  const geometries = new Map<Body, THREE.BufferGeometry>()
  VISITORS.forEach((visitor, look) => {
    const pose = POSES[visitor.body]
    const model = assets[look]?.create()
    if (model) {
      const { body, wings } = model
      poseVisitor(wings, visitor.body, visitor.body === 'butterfly' ? 0.06 : pose.flap, pose.spread)
      scene.add(body)
      box.setFromObject(body, true)
      const eye = visitor.key === 'great_horned_owl' ? [0.82, 0.45, 2.3]
        : visitor.body === 'bird' ? [2.3, 0.55, 1.45] : pose.eye
      const [x, y, z] = eye
      box.getCenter(middle)
      camera.position.set(x, y, z).setLength(box.getSize(size).length() * (visitor.body === 'bird' ? 1.85 : 1.65)).add(middle)
      camera.lookAt(middle)
      renderer.render(scene, camera)
      made.set(visitor.key, canvas.toDataURL('image/png'))
      body.removeFromParent()
      return
    }
    const geometry = geometries.get(visitor.body) ?? pose.geometry()
    geometries.set(visitor.body, geometry)
    geometry.setAttribute('pose', new THREE.InstancedBufferAttribute(new Float32Array([pose.flap, pose.spread]), 2))
    geometry.setAttribute('look', new THREE.InstancedBufferAttribute(new Float32Array([look]), 1))
    const mesh = new THREE.InstancedMesh(geometry, materials.material, 1)
    mesh.setMatrixAt(0, new THREE.Matrix4())
    mesh.scale.setScalar(plateFill(visitor))
    scene.add(mesh)
    const colours = coloursOf(visitor)
    const { position, zone } = geometry.attributes
    box.makeEmpty()
    for (let i = 0; i < position.count; i++)
      if (colours[zone.getX(i)] !== undefined) box.expandByPoint(point.fromBufferAttribute(position, i))
    const [x, y, z] = pose.eye
    box.getCenter(middle).multiplyScalar(plateFill(visitor))
    camera.position.set(x, y, z).setLength(box.getSize(size).length() * pose.distance).add(middle)
    camera.lookAt(middle)
    renderer.render(scene, camera)
    made.set(visitor.key, canvas.toDataURL('image/png'))
    scene.remove(mesh)
    mesh.dispose()
  })
  geometries.forEach((geometry) => geometry.dispose())
  materials.dispose()
  renderer.dispose()
  renderer.forceContextLoss()
  return made
}
