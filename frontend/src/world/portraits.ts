import * as THREE from 'three'
import { pencil } from './pencil'
import { type PlatePose, platePose, type SketchAct } from './sketches'
import { poseVisitor, type VisitorAsset, visitorAsset } from './visitorModels'
import { type Body, type Visitor, VISITORS } from './visitors'

const SIZE = 192

// How each body sits for its plate in the guide: a bird side on and perched, wings folded; a butterfly or moth from
// above with its wings open, as in a field guide; a bee or dragonfly from above and a little to the side; a mammal side
// on, a frog or toad from the front and above, a bat from above and in front, its wings spread, and a firefly from the
// side and behind, its lantern showing.
const POSES: Record<Body, { flap: number; spread: number; eye: [number, number, number]; distance: number }> = {
  bird: { flap: -0.25, spread: 0.32, eye: [2.3, 0.55, 1.45], distance: 1.85 },
  butterfly: { flap: 0.06, spread: 1, eye: [0, 2.6, -0.35], distance: 1.65 },
  moth: { flap: 0.05, spread: 1, eye: [0, 2.6, -0.35], distance: 1.65 },
  bee: { flap: 0.25, spread: 1, eye: [1.1, 2.1, 0.7], distance: 1.65 },
  mammal: { flap: 0, spread: 1, eye: [2.3, 0.75, 1.35], distance: 1.6 },
  amphibian: { flap: 0, spread: 1, eye: [1.5, 1.6, 2], distance: 1.6 },
  bat: { flap: 0.15, spread: 1, eye: [0.9, 1.7, 2.1], distance: 1.7 },
  beetle: { flap: 0, spread: 1, eye: [1.7, 1.1, -1], distance: 1.85 },
}

interface Plate {
  visitor: Visitor
  name: string
  pose: PlatePose
}

let plates: Promise<Map<string, string>> | undefined

// A small picture of every visitor whose model loaded, drawn once from the same models as on the farm, as image URLs by key.
export function portraits() {
  return plates ??= draw(VISITORS.map((visitor) => ({ visitor, name: visitor.key, pose: { ...POSES[visitor.body], throat: 0, tilt: 0, twist: 0 } })))
    .catch((error: unknown) => {
      plates = undefined
      console.warn('[portraits] Could not render the Field guide', error)
      return new Map<string, string>()
    })
}

const sketched = new Map<string, Promise<string | undefined>>()
// One sketch is drawn at a time, so a page of them never holds more than one drawing context beside the farm's.
let drawing: Promise<unknown> = Promise.resolve()

// The pencil plate of a visitor caught in one act, as an image URL, drawn once.
export function sketchPlate(key: string, act: SketchAct) {
  const name = `${key}:${act}`
  const kept = sketched.get(name)
  if (kept) return kept
  const visitor = VISITORS.find((one) => one.key === key)
  const plate = visitor
    ? drawing
        .then(() => draw([{ visitor, name, pose: platePose(POSES[visitor.body], visitor.body, act) }], true))
        .then((made) => made.get(name))
        .catch((error: unknown) => {
          sketched.delete(name)
          console.warn('[portraits] Could not draw a sketch', error)
          return undefined
        })
    : Promise.resolve(undefined)
  drawing = plate
  sketched.set(name, plate)
  return plate
}

async function draw(jobs: Plate[], sketch = false) {
  const assets = await Promise.all(jobs.map(({ visitor }) => visitorAsset(visitor.key)))
  return drawPlates(jobs, assets, sketch)
}

function drawPlates(jobs: Plate[], assets: (VisitorAsset | null)[], sketch: boolean) {
  const canvas = document.createElement('canvas')
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(SIZE, SIZE, false)
  const paper = sketch ? Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }) : null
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
    jobs.forEach(({ visitor, name, pose }, i) => {
      const model = assets[i]?.create()
      if (!model) return
      const { eye, distance } = POSES[visitor.body]
      poseVisitor(model, visitor.body, pose)
      model.body.rotation.set(pose.tilt, pose.twist, 0)
      scene.add(model.body)
      box.setFromObject(model.body, true)
      const [x, y, z] = visitor.key === 'great_horned_owl' ? [0.82, 0.45, 2.3] : eye
      box.getCenter(middle)
      camera.position.set(x, y, z).setLength(box.getSize(size).length() * distance).add(middle)
      camera.lookAt(middle)
      renderer.render(scene, camera)
      model.body.removeFromParent()
      if (!paper) return void made.set(name, canvas.toDataURL('image/png'))
      const context = paper.getContext('2d', { willReadFrequently: true })
      if (!context) return
      context.clearRect(0, 0, SIZE, SIZE)
      context.drawImage(canvas, 0, 0)
      const image = context.getImageData(0, 0, SIZE, SIZE)
      pencil(image.data, SIZE, SIZE)
      context.putImageData(image, 0, 0)
      made.set(name, paper.toDataURL('image/png'))
    })
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return made
}
