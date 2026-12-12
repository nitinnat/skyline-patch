import * as THREE from 'three'
import { expect, test, vi } from 'vitest'

// Renderers that draw nothing and say what became of them.
const renderers: { disposed: boolean; lost: boolean }[] = []
vi.mock('three', async (actual) => {
  const three = await actual<typeof THREE>()
  return {
    ...three,
    WebGLRenderer: class {
      state = { disposed: false, lost: false }
      shadowMap = {}
      info = { render: { calls: 0, triangles: 0 } }
      constructor() {
        renderers.push(this.state)
      }
      setPixelRatio() {}
      setSize() {}
      render() {}
      dispose() {
        this.state.disposed = true
      }
      forceContextLoss() {
        this.state.lost = true
      }
    },
    PMREMGenerator: class {
      fromScene = () => new three.WebGLRenderTarget(1, 1)
      dispose() {}
    },
  }
})

const { createStage, createTheatre } = await import('./stage')
const PLACE = { latitude: 40, longitude: -100 }

test('the scenes of one theatre play on its one renderer, which a stage that ends leaves running', () => {
  const theatre = createTheatre(document.createElement('canvas'))
  const farm = theatre.stage(PLACE)
  farm.dispose()
  const cottage = theatre.stage(PLACE)

  expect(renderers).toEqual([{ disposed: false, lost: false }])
  expect(cottage.scene).not.toBe(farm.scene)
  expect(cottage.scene.environment).toBe(farm.scene.environment)

  cottage.dispose()
  theatre.dispose()
  expect(renderers).toEqual([{ disposed: true, lost: true }])
})

test('a stage that ends frees the shadow map its sun drew', () => {
  const theatre = createTheatre(document.createElement('canvas'))
  const stage = theatre.stage(PLACE)
  const sun = stage.scene.children.find((child) => child instanceof THREE.DirectionalLight)
  const map = new THREE.WebGLRenderTarget(1, 1)
  const freed = vi.fn()
  map.addEventListener('dispose', freed)
  sun!.shadow.map = map

  stage.dispose()

  expect(freed).toHaveBeenCalledOnce()
})

test('a stage made on its own takes its renderer with it', () => {
  const made = renderers.length
  const stage = createStage(document.createElement('canvas'), PLACE)
  expect(renderers.slice(made)).toEqual([{ disposed: false, lost: false }])

  stage.dispose()

  expect(renderers.slice(made)).toEqual([{ disposed: true, lost: true }])
})
