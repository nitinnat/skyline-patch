import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { server } from '../test/handlers'
import { serveModels } from '../test/models'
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

test.each([
  ['tall and thin', 0.2, 1.4, 0.2],
  ['low and wide', 1.2, 0.3, 0.9],
  ['even', 0.6, 0.6, 0.6],
])('a plant picture fills its frame to the margin, never past it: %s', async (_shape, w, h, d) => {
  const tall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d))
  modelThumb(`snug-${w}`, () => tall, { snug: true })
  const { camera } = shots[shots.length - 1]

  tall.rotation.y = -0.5
  tall.updateMatrixWorld(true)
  camera.updateMatrixWorld(true)
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => new THREE.Vector3((x * w) / 2, (y * h) / 2, (z * d) / 2))))
  const reach = Math.max(
    ...corners.flatMap((corner) => {
      const { x, y } = corner.applyMatrix4(tall.matrixWorld).project(camera)
      return [Math.abs(x), Math.abs(y)]
    }),
  )

  expect(reach).toBeLessThanOrEqual(0.93)
  expect(reach).toBeGreaterThan(0.88)
})
