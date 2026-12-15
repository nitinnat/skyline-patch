import * as THREE from 'three'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

// Renderers that draw nothing and say what became of them, what they were asked to draw, and at what pixel ratio.
const renderers: { disposed: boolean; lost: boolean }[] = []
const draws: unknown[][] = []
const ratios: number[] = []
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
      setPixelRatio(ratio: number) {
        ratios.push(ratio)
      }
      setSize() {}
      getSize(target: THREE.Vector2) {
        return target.set(400, 300)
      }
      getPixelRatio() {
        return 1
      }
      render(...drawn: unknown[]) {
        draws.push(drawn)
      }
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
const sized = () => {
  const canvas = document.createElement('canvas')
  Object.defineProperties(canvas, { clientWidth: { value: 400 }, clientHeight: { value: 300 } })
  return canvas
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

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

test('a touch lifted from the canvas, on any of its scenes, sends no click on to what a tap opened under it', () => {
  const canvas = document.createElement('canvas')
  const theatre = createTheatre(canvas)
  const lift = () => {
    const end = new TouchEvent('touchend', { bubbles: true, cancelable: true })
    canvas.dispatchEvent(end)
    return end.defaultPrevented
  }

  theatre.stage(PLACE).dispose()
  const cottage = theatre.stage(PLACE)
  expect(lift()).toBe(true)

  cottage.dispose()
  theatre.dispose()
  expect(lift()).toBe(false)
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

test('a lost context stops the drawing; restored, the scene has a fresh environment map and is drawn as before', () => {
  const canvas = sized()
  const heard = { lost: vi.fn(), restored: vi.fn() }
  const theatre = createTheatre(canvas, heard)
  const stage = theatre.stage(PLACE)
  vi.advanceTimersToNextFrame()
  const shown = draws.at(-1)
  const baked = stage.scene.environment

  const lost = new Event('webglcontextlost', { cancelable: true })
  canvas.dispatchEvent(lost)
  const drawn = draws.length
  stage.invalidate()
  vi.advanceTimersToNextFrame()
  expect(lost.defaultPrevented).toBe(true)
  expect(heard.lost).toHaveBeenCalledOnce()
  expect(draws).toHaveLength(drawn)

  canvas.dispatchEvent(new Event('webglcontextrestored'))
  vi.advanceTimersToNextFrame()
  expect(heard.restored).toHaveBeenCalledOnce()
  expect(stage.scene.environment).toBeInstanceOf(THREE.Texture)
  expect(stage.scene.environment).not.toBe(baked)
  expect(draws).toHaveLength(drawn + 1)
  expect(draws.at(-1)).toEqual(shown)

  stage.dispose()
  theatre.dispose()
})

test('a lost context lets go of every geometry, material, texture and shadow map in the scene, which stay to be drawn again', () => {
  const canvas = sized()
  const theatre = createTheatre(canvas)
  const stage = theatre.stage(PLACE)
  const map = new THREE.Texture()
  const material = new THREE.MeshStandardMaterial({ map })
  const geometry = new THREE.BoxGeometry()
  const instanced = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2)
  const lamp = new THREE.SpotLight()
  stage.scene.add(new THREE.Mesh(geometry, material), instanced, lamp)
  const released = [map, material, geometry, instanced, instanced.geometry, lamp.shadow].map((part) => vi.spyOn(part, 'dispose'))

  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))

  for (const dispose of released) expect(dispose).toHaveBeenCalled()
  expect(stage.scene.children).toEqual(expect.arrayContaining([instanced, lamp]))

  stage.dispose()
  theatre.dispose()
})

test('a theatre whose context is already lost is let go without losing it again', () => {
  const made = renderers.length
  const canvas = sized()
  const theatre = createTheatre(canvas)
  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))

  theatre.dispose()

  expect(renderers.slice(made)).toEqual([{ disposed: true, lost: false }])
})

test('a context that is not restored leaves the theatre dark: nothing is drawn, on this stage or the next', () => {
  const canvas = sized()
  const lost = vi.fn()
  const theatre = createTheatre(canvas, { lost })
  const farm = theatre.stage(PLACE)
  vi.advanceTimersToNextFrame()
  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
  const drawn = draws.length

  farm.dispose()
  const cottage = theatre.stage(PLACE)
  cottage.onTick(() => {})
  vi.advanceTimersToNextFrame()

  expect(lost).toHaveBeenCalledOnce()
  expect(draws).toHaveLength(drawn)
  cottage.dispose()
  theatre.dispose()
})

test('a stage that has ended draws nothing more, whatever still asks it to', () => {
  const theatre = createTheatre(sized())
  const stage = theatre.stage(PLACE)
  vi.advanceTimersToNextFrame()
  stage.dispose()
  const drawn = draws.length

  stage.invalidate()
  stage.onTick(() => {})
  stage.setSky({ cloud: 1, fog: 0, flash: 0 })
  vi.advanceTimersToNextFrame()

  expect(draws).toHaveLength(drawn)
  theatre.dispose()
})

test('each stage takes the pixel ratio the window has when it starts, not the one the page loaded with', () => {
  const theatre = createTheatre(sized())
  vi.stubGlobal('devicePixelRatio', 1)
  theatre.stage(PLACE).dispose()
  expect(ratios.at(-1)).toBe(1)

  vi.stubGlobal('devicePixelRatio', 3)
  theatre.stage(PLACE).dispose()
  expect(ratios.at(-1)).toBe(2)

  vi.unstubAllGlobals()
  theatre.dispose()
})

// The 2D copy a snapshot is taken into, every pixel of it as opaque as `copied` says.
let copied = 255
const getContext = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext')!
beforeEach(() =>
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: () => ({
      drawImage() {},
      getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4).fill(copied),
      }),
    }),
  }),
)
afterEach(() => {
  Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', getContext)
  copied = 255
})

test('a snapshot is one frame at the size asked for, after which the stage is drawn again as it was', () => {
  const theatre = createTheatre(sized())
  const stage = theatre.stage(PLACE)
  const view = new THREE.PerspectiveCamera()
  const drawn = draws.length

  const shot = stage.snapshot(view, 4, 3)

  expect(shot).toMatchObject({ width: 4, height: 3 })
  expect(draws.slice(drawn).map(([, camera]) => camera)).toEqual([view, stage.camera])
  stage.dispose()
  theatre.dispose()
})

test('a snapshot is no picture when the context is lost, the stage has ended or the frame came out blank', () => {
  const canvas = sized()
  const theatre = createTheatre(canvas)
  const stage = theatre.stage(PLACE)
  const view = new THREE.PerspectiveCamera()

  copied = 0
  expect(stage.snapshot(view, 4, 3)).toBeNull()

  copied = 255
  canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
  const drawn = draws.length
  expect(stage.snapshot(view, 4, 3)).toBeNull()
  expect(draws).toHaveLength(drawn)

  canvas.dispatchEvent(new Event('webglcontextrestored'))
  expect(stage.snapshot(view, 4, 3)).not.toBeNull()
  stage.dispose()
  expect(stage.snapshot(view, 4, 3)).toBeNull()
  theatre.dispose()
})
