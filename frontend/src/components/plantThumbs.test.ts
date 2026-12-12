import * as THREE from 'three'
import { expect, test, vi } from 'vitest'

// Each renderer draws a picture named after it, or a blank one once the browser has taken its context away. While
// `starved`, the browser takes every new context away at once.
const renderers: { lost: boolean }[] = []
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
    render() {}
    dispose() {}
  },
}))

const { modelThumb } = await import('./plantThumbs')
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

  modelThumb('stool', build, free)

  expect(free.mock.calls).toEqual([[built[0]]])

  loseAll()
  starved = true
  modelThumb('bench', build, free)
  starved = false

  expect(built).toHaveLength(3)
  expect(free.mock.calls).toEqual(built.map((model) => [model]))
})
