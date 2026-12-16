import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
import { potFiles } from '../test/pots'
import { buildPlant } from '../world'
import { only } from '../world/season'

// Each renderer draws a picture named after it, or a blank one once the browser has taken its context away. While
// `starved`, the browser takes every new context away at once.
const renderers: { lost: boolean }[] = []
const shots: { model: THREE.Object3D; camera: THREE.PerspectiveCamera }[] = []
let starved = false
vi.mock('three', async (actual) => ({
  ...(await actual<typeof THREE>()),
  WebGLRenderer: class {
    state = { lost: starved }
    domElement = { addEventListener() {}, toDataURL: () => (this.state.lost ? 'blank' : `drawn-${renderers.indexOf(this.state)}`) }
    constructor() {
      renderers.push(this.state)
    }
    getContext = () => ({ isContextLost: () => this.state.lost })
    setSize() {}
    render(scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
      shots.push({ model: scene.children[scene.children.length - 1], camera })
    }
    dispose() {}
  },
}))

const { modelThumb, plantThumb } = await import('./plantThumbs')
const box = () => new THREE.Mesh(new THREE.BoxGeometry())
const loseAll = () => renderers.forEach((renderer) => (renderer.lost = true))

test('a picture asked for after the browser took the context away is drawn on a fresh one and kept', () => {
  modelThumb('warm', box)
  loseAll()

  const lamp = modelThumb('lamp', box)

  expect(lamp).toBe(`drawn-${renderers.length - 1}`)
  loseAll()
  expect(modelThumb('lamp', box)).toBe(lamp)
})

test('a blank picture is never kept, so the next ask draws it', () => {
  loseAll()
  starved = true

  expect(modelThumb('chair', box)).toBeNull()

  starved = false
  expect(modelThumb('chair', box)).toBe(`drawn-${renderers.length - 1}`)
})

test('a picture frees its model once drawn, the blank one a lost context left as well', () => {
  const free = vi.fn()
  const built: THREE.Object3D[] = []
  const build = () => built[built.push(box()) - 1]

  modelThumb('stool', build, { free })

  expect(free.mock.calls).toEqual([[built[0]]])

  loseAll()
  starved = true
  modelThumb('bench', build, { free })
  starved = false

  expect(built).toHaveLength(3)
  expect(free.mock.calls).toEqual(built.map((model) => [model]))
})

const geometriesOf = (root: THREE.Object3D) => {
  const found: THREE.BufferGeometry[] = []
  root.traverse((part) => part instanceof THREE.Mesh && found.push(part.geometry))
  return found
}

test('a plant with its season is pictured as the farm draws it: the cherry bare in winter, in leaf in summer', async () => {
  const file = (name: string) => new Uint8Array(readFileSync(`public/models/plants/sweet-cherry/${name}.glb`)).buffer
  serveModels('models/plants/sweet-cherry/')
  server.use(...['dormant', 'growing'].map((name) => http.get(`*/models/plants/sweet-cherry/${name}.glb`, () => HttpResponse.arrayBuffer(file(name)))))
  const cherry = { id: 7, model: null, form: 'small_tree', catalogue_key: 'sweet-cherry', deciduous: true, stage: 'growing' as const }
  const winter = { season: 'winter' as const, progress: 0.5, mix: only('winter') }

  const bare = await plantThumb([cherry], null, 0, { season: winter })
  const [wintry] = shots.slice(-1)
  const leafy = await plantThumb([cherry], null, 0, { season: { season: 'summer', progress: 0.5, mix: only('summer') } })
  const [summery] = shots.slice(-1)

  expect(geometriesOf(wintry.model)).toEqual(geometriesOf(buildPlant(cherry, 'growing', 'bare')))
  expect(geometriesOf(summery.model)).toEqual(geometriesOf(buildPlant(cherry, 'growing', 'leaf')))
  expect(geometriesOf(wintry.model)[0]).not.toBe(geometriesOf(summery.model)[0])
  expect(summery).not.toBe(wintry)
  expect(leafy).not.toBeNull()
  expect(bare).not.toBeNull()
})

test('a pot pictured while its file could not be had is pictured again once the file comes', async () => {
  serveModels('models/pots/')
  server.use(http.get('*/models/pots/:file', () => new HttpResponse(null, { status: 404 })))
  const finishOf = () => {
    const [vessel] = shots[shots.length - 1].model.children
    return vessel.children.some((part) => part instanceof THREE.Mesh && part.material.vertexColors)
  }

  const built = await plantThumb([], 'M')
  expect(finishOf()).toBe(false)
  server.use(potFiles())
  const authored = await plantThumb([], 'M')

  expect(finishOf()).toBe(true)
  expect(authored).not.toBeNull()
  expect(built).not.toBeNull()
})

const BED_VIEW = { aspect: 1.5, toward: new THREE.Vector3(0, 0.62, 0.8).normalize() }

// How far out of its middle the box's farthest corner is drawn, on either axis of the picture, and how deep.
function reachOf(w: number, h: number, d: number, model: THREE.Object3D) {
  const { camera } = shots[shots.length - 1]
  model.rotation.y = -0.5
  model.updateMatrixWorld(true)
  camera.updateMatrixWorld(true)
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3((x * w) / 2, (y * h) / 2, (z * d) / 2))))
  const drawn = corners.map((corner) => corner.applyMatrix4(model.matrixWorld).project(camera))
  return { across: Math.max(...drawn.flatMap(({ x, y }) => [Math.abs(x), Math.abs(y)])), deep: Math.max(...drawn.map(({ z }) => z)) }
}

test.each([
  ['tall and thin', 0.2, 1.4, 0.2, {} as Partial<typeof BED_VIEW>],
  ['low and wide', 1.2, 0.3, 0.9, {}],
  ['even', 0.6, 0.6, 0.6, {}],
  ['a bed in a wide picture', 4, 0.5, 4, BED_VIEW],
  ['a plot in a wide picture', 16, 0.5, 16, BED_VIEW],
])('a snug picture fills its frame to the margin, never past it: %s', async (_shape, w, h, d, view) => {
  const model = new THREE.Mesh(new THREE.BoxGeometry(w, h, d))
  modelThumb(`snug-${w}-${h}`, () => model, { snug: true, ...view })

  const { across } = reachOf(w, h, d, model)

  expect(shots[shots.length - 1].camera.aspect).toBe(view.aspect ?? 1)
  expect(across).toBeLessThanOrEqual(0.93)
  expect(across).toBeGreaterThan(0.88)
})

test('a snug picture framed below a height fills its frame with what stands under it, and what rises above runs off the top', () => {
  const stove = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1, 0.5))
  const flue = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2).translate(0, 1.5, 0))
  const model = new THREE.Group().add(stove, flue)
  modelThumb('stove-and-flue', () => model, { snug: true, fill: 0.78, below: 0.5 })

  const { across } = reachOf(0.6, 1, 0.5, model)

  expect(across).toBeLessThanOrEqual(0.79)
  expect(across).toBeGreaterThan(0.74)
})

test.each([
  ['framed by its box', {}],
  ['framed snugly', { snug: true, ...BED_VIEW }],
])('a model however large is drawn whole, never cut off behind: %s', (_framing, options) => {
  const plot = new THREE.Mesh(new THREE.BoxGeometry(40, 0.5, 40))
  modelThumb(`plot-${JSON.stringify(options)}`, () => plot, options)

  expect(reachOf(40, 0.5, 40, plot).deep).toBeLessThan(1)
})
