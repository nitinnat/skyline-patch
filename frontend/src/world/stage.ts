import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createLightRig, lightFor } from './light'
import { now as clockNow, onMotion, runMotion } from './motion'
import { type LightTone, SUMMER_LIGHT } from './palette'
import { sunPhase } from './sun'

export class NoWebGL extends Error {
  constructor() {
    super('This device cannot show the 3D view.')
    this.name = 'NoWebGL'
  }
}

export interface Place {
  latitude: number
  longitude: number
}

export interface StageOptions {
  when?: () => Date
  tone?: LightTone
}

const TILT = 0.95

export interface Snapshot {
  hide?: THREE.Object3D[]
  fogFrom?: [number, number]
}

// A canvas with its renderer and environment map, which outlive the scenes shown on it. Each scene plays on a stage of
// its own, with its own lights, camera and ticks, and one stage is live at a time. What a scene leaves undisposed
// stays in the context until the theatre goes.
export function createTheatre(canvas: HTMLCanvasElement) {
  let renderer: THREE.WebGLRenderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  } catch {
    throw new NoWebGL()
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const pmrem = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const environment = pmrem.fromScene(room, 0.04)
  pmrem.dispose()
  room.dispose()
  return {
    canvas,
    stage: (place: Place, options?: StageOptions) => stageOn(canvas, renderer, environment.texture, place, options),
    dispose() {
      environment.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

export type Theatre = ReturnType<typeof createTheatre>

// A stage on a theatre of its own, for a view that shows one scene.
export function createStage(canvas: HTMLCanvasElement, place: Place, options?: StageOptions): Stage {
  const theatre = createTheatre(canvas)
  const stage = theatre.stage(place, options)
  return {
    ...stage,
    dispose() {
      stage.dispose()
      theatre.dispose()
    },
  }
}

function stageOn(
  canvas: HTMLCanvasElement,
  renderer: THREE.WebGLRenderer,
  environment: THREE.Texture,
  place: Place,
  { when = () => new Date(), tone = SUMMER_LIGHT }: StageOptions = {},
) {
  const scene = new THREE.Scene()
  scene.environment = environment
  const fog = new THREE.Fog(tone.day.fog, 60, 160)
  scene.fog = fog

  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 400)
  const rig = createLightRig(scene)
  const sky = { cloud: 0, flash: 0, fog: 0, gloom: 0 }
  const relight = () => {
    const sun = sunPhase(place.latitude, place.longitude, when())
    scene.userData.sun = sun
    rig.apply(lightFor(sun, sky, tone))
  }
  const draw = (view: THREE.Camera = camera) => {
    const { near, far } = fog
    fog.near = near * (1 - 0.85 * sky.fog)
    fog.far = far * (1 - 0.68 * sky.fog)
    renderer.render(scene, view)
    fog.near = near
    fog.far = far
  }
  relight()

  const tickers = new Set<(dt: number) => void>()
  let last = 0
  let frameId = 0
  let dirty = true
  let paused = false

  const loop = () => {
    frameId = 0
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    const moving = runMotion(clockNow())
    for (const tick of tickers) tick(dt)
    if (dirty || tickers.size || moving) draw()
    dirty = false
    if (tickers.size || moving) schedule()
  }
  const schedule = () => {
    if (frameId || paused || document.hidden) return
    if (!tickers.size || performance.now() - last > 100) last = performance.now()
    frameId = requestAnimationFrame(loop)
  }
  const stop = () => {
    if (frameId) cancelAnimationFrame(frameId)
    frameId = 0
  }
  const invalidate = () => {
    dirty = true
    schedule()
  }
  const onVisibility = () => (document.hidden ? stop() : invalidate())
  const stopMotion = onMotion(invalidate)
  document.addEventListener('visibilitychange', onVisibility)

  const resize = () => {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    invalidate()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(canvas)
  resize()
  const relightTimer = window.setInterval(() => {
    relight()
    invalidate()
  }, 60000)

  const raycaster = new THREE.Raycaster()
  const pointer = new THREE.Vector2()

  return {
    scene,
    camera,
    frame(box: THREE.Box3, angle = 0) {
      const center = box.getCenter(new THREE.Vector3())
      const radius = Math.max(0.5, box.getSize(new THREE.Vector3()).length() / 2)
      const vertical = (camera.fov * Math.PI) / 360
      const horizontal = Math.atan(Math.tan(vertical) * camera.aspect)
      const distance = (radius / Math.sin(Math.min(vertical, horizontal))) * 0.82
      camera.position.set(
        center.x + distance * Math.sin(TILT) * Math.sin(angle),
        center.y + distance * Math.cos(TILT),
        center.z + distance * Math.sin(TILT) * Math.cos(angle),
      )
      camera.lookAt(center)
      camera.near = Math.max(0.05, distance - radius * 3)
      camera.far = distance + radius * 4
      camera.updateProjectionMatrix()
      fog.near = distance + radius
      fog.far = distance + radius * 6
      rig.fit(center, radius * 1.2)
      relight()
      invalidate()
    },
    pick(clientX: number, clientY: number, targets: THREE.Object3D[]) {
      const rect = canvas.getBoundingClientRect()
      pointer.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1)
      raycaster.setFromCamera(pointer, camera)
      const hit = raycaster.intersectObjects(targets, true)[0]
      if (!hit) return null
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (targets.includes(o)) return o
      return null
    },
    onTick(fn: (dt: number) => void) {
      tickers.add(fn)
      schedule()
      return () => {
        tickers.delete(fn)
      }
    },
    invalidate,
    setSky(next: { cloud: number; fog: number; flash: number; gloom?: number }) {
      Object.assign(sky, next)
      relight()
      invalidate()
    },
    pause(on: boolean) {
      paused = on
      if (on) stop()
      else invalidate()
    },
    // One frame from `view` at a fixed size, copied off the canvas before the browser can show or clear it, then the
    // canvas is drawn again at its own size, all in one task, so the screen never sees the snapshot frame.
    snapshot(view: THREE.Camera, width: number, height: number, { hide = [], fogFrom }: Snapshot = {}) {
      const shown = renderer.getSize(new THREE.Vector2())
      const ratio = renderer.getPixelRatio()
      const { near, far } = fog
      renderer.setPixelRatio(1)
      renderer.setSize(width, height, false)
      hide.forEach((object) => (object.visible = false))
      if (fogFrom) [fog.near, fog.far] = fogFrom
      draw(view)
      hide.forEach((object) => (object.visible = true))
      fog.near = near
      fog.far = far
      const shot = document.createElement('canvas')
      shot.width = width
      shot.height = height
      const context = shot.getContext('2d')
      if (!context) throw new Error('This browser cannot copy the farm into a picture.')
      context.drawImage(canvas, 0, 0)
      renderer.setPixelRatio(ratio)
      renderer.setSize(shown.x, shown.y, false)
      draw()
      return shot
    },
    drawn: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }),
    dispose() {
      observer.disconnect()
      stopMotion()
      window.clearInterval(relightTimer)
      document.removeEventListener('visibilitychange', onVisibility)
      stop()
      tickers.clear()
      rig.dispose()
    },
  }
}

export type Stage = ReturnType<typeof stageOn>
