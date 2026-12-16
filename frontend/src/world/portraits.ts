import * as THREE from 'three'
import { poseVisitor, type VisitorAsset, visitorAsset } from './visitorModels'
import { type Body, VISITORS } from './visitors'

const SIZE = 192

// How each body sits for its plate in the guide: a bird side on and perched, wings folded; a butterfly or moth from
// above with its wings open, as in a field guide; a bee or dragonfly from above and a little to the side; a mammal side
// on, a frog or toad from the front and above, and a firefly from the side and behind, its lantern showing.
const POSES: Record<Body, { flap: number; spread: number; eye: [number, number, number]; distance: number }> = {
  bird: { flap: -0.25, spread: 0.32, eye: [2.3, 0.55, 1.45], distance: 1.85 },
  butterfly: { flap: 0.06, spread: 1, eye: [0, 2.6, -0.35], distance: 1.65 },
  moth: { flap: 0.05, spread: 1, eye: [0, 2.6, -0.35], distance: 1.65 },
  bee: { flap: 0.25, spread: 1, eye: [1.1, 2.1, 0.7], distance: 1.65 },
  mammal: { flap: 0, spread: 1, eye: [2.3, 0.75, 1.35], distance: 1.6 },
  amphibian: { flap: 0, spread: 1, eye: [1.5, 1.6, 2], distance: 1.6 },
  beetle: { flap: 0, spread: 1, eye: [1.7, 1.1, -1], distance: 1.85 },
}

let plates: Promise<Map<string, string>> | undefined

// A small picture of every visitor whose model loaded, drawn once from the same models as on the farm, as image URLs by key.
export function portraits() {
  return plates ??= Promise.all(VISITORS.map(({ key }) => visitorAsset(key))).then(drawPortraits).catch((error: unknown) => {
    plates = undefined
    console.warn('[portraits] Could not render the Field guide', error)
    return new Map()
  })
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
  const made = new Map<string, string>()
  const box = new THREE.Box3()
  const size = new THREE.Vector3()
  const middle = new THREE.Vector3()
  try {
    VISITORS.forEach((visitor, i) => {
      const model = assets[i]?.create()
      if (!model) return
      const { flap, spread, eye, distance } = POSES[visitor.body]
      poseVisitor(model, visitor.body, { flap, spread, throat: 0 })
      scene.add(model.body)
      box.setFromObject(model.body, true)
      const [x, y, z] = visitor.key === 'great_horned_owl' ? [0.82, 0.45, 2.3] : eye
      box.getCenter(middle)
      camera.position.set(x, y, z).setLength(box.getSize(size).length() * distance).add(middle)
      camera.lookAt(middle)
      renderer.render(scene, camera)
      made.set(visitor.key, canvas.toDataURL('image/png'))
      model.body.removeFromParent()
    })
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return made
}
