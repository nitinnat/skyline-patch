import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { afterEach, assert, expect, test, vi } from 'vitest'
import type { FarmOut, Stage as Growth } from '../api/types'
import { sfx } from '../audio'
import { demoFarm, demoGarden, demoLandFarm, server, withGreenhouse } from '../test/handlers'
import { serveModels } from '../test/models'
import { serveTrees } from '../test/trees'
import { drawnFreed, freedUnder } from '../test/resources'
import { buildPlant, type Stage } from '../world'
import { beatReducer, type Spot } from './beat'
import { bridge } from './bridge'
import { createInput } from './farmInput'
import { FarmCamera } from './farmCamera'
import { planFarm } from './farmPlan'
import { walkMap } from './treeShade'
import { loadTreeModels } from './treeModels'
import { FarmScene3D, startFarm } from './FarmScene3D'
import { disposeOwned, TREE } from './farmModels'
import { BUILDINGS, blockedTiles, findPath, placeable, type Point, pointOf, visitRoute } from './grid'
import { FACING, fadesIn } from './heroWalker'
import { potLabel } from './interact'
import { tendAt } from './tendAt'
import { touching } from './visits'
import { screenOf } from './follow'
import { FADE_MS } from './world'
import { now, runMotion } from '../world/motion'
import { textureDecoder } from '../world/modelFiles'
import { authoredParts, plantModelReady } from '../world/plantModels'
import { KEPT_LOOKS } from '../world/plants/kit'
import { MODEL_DEFAULTS } from '../world/plants/looks'
import { sizeMarker } from '../world/pots'
import { only, type Season } from '../world/season'
import { SHADOW_ONLY } from '../world/light'
import { plantedBeds, plantOf, planting } from '../test/beds'

vi.mock('../world/hero', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../world/hero')>()),
  buildHero: () => new Promise(() => {}),
}))

const [first] = demoFarm.pots

function fakeStage(): Stage {
  return {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(35, 800 / 600, 0.05, 400),
    frame() {},
    pick: () => null,
    onTick: () => () => {},
    invalidate() {},
    setSky() {},
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: vi.fn((_view: THREE.Camera, width: number, height: number) => Object.assign(document.createElement('canvas'), { width, height })),
    dispose() {},
  }
}

const scenes: FarmScene3D[] = []
const views = new Map<FarmScene3D, { camera: THREE.Camera; canvas: HTMLCanvasElement }>()
const offs: (() => void)[] = []
afterEach(() => {
  views.clear()
  scenes.splice(0).forEach((scene) => scene.dispose())
  offs.splice(0).forEach((off) => off())
})

function mount(farm: FarmOut = structuredClone(demoFarm), season: Season = 'summer', [width, height] = [800, 600]) {
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, width, height)
  canvas.setPointerCapture = () => {}
  const stage = fakeStage()
  stage.camera.aspect = width / height
  const scene = new FarmScene3D(stage, canvas, farm, { season, progress: 0.5, mix: only(season) })
  scenes.push(scene)
  views.set(scene, { camera: stage.camera, canvas })
  scene.frameHome()
  scene.tick(1 / 60)
  stage.camera.updateMatrixWorld()
  return { scene, stage, canvas }
}

// Where the middle of a tile shows on the canvas right now, so a pointer there goes through the scene's own raycast.
function over(scene: FarmScene3D, { x, y }: Point): [number, number] {
  const view = views.get(scene)
  if (!view) throw new Error('over() needs a scene from mount()')
  view.camera.updateMatrixWorld()
  const { width, height } = view.canvas.getBoundingClientRect()
  const seen = new THREE.Vector3(x + 0.5, 0, y + 0.5).project(view.camera)
  return [((seen.x + 1) / 2) * width, ((1 - seen.y) / 2) * height]
}

const everything = (root: THREE.Object3D) => {
  const found: THREE.Object3D[] = []
  root.traverse((object) => found.push(object))
  return found
}

const staged = (growth: Growth) => {
  const farm = structuredClone(demoFarm)
  farm.pots[0].plants[0].stage = growth
  return farm
}

const glows = (root: THREE.Object3D) =>
  everything(root).filter(
    (object) => object instanceof THREE.Mesh && [object.material].flat().some(({ blending }) => blending === THREE.AdditiveBlending),
  ).length

const geometries = (root: THREE.Object3D) =>
  new Set(
    everything(root).flatMap((object) => (object instanceof THREE.Mesh || object instanceof THREE.LineSegments ? [object.geometry] : [])),
  )

test('a pot held through a refresh that leaves it where it was stays in the hand', () => {
  const { scene } = mount()
  const lost = vi.fn()
  scene.onLost = lost

  expect(scene.lift({ kind: 'pot', id: first.id }, 400, 300)).toBe(true)
  scene.setFarm(structuredClone(demoFarm))
  scene.dragLift(780, 590)

  expect(lost).not.toHaveBeenCalled()
  expect(scene.drop(true).kind).not.toBe('cancelled')
})

test('a pot that moved during a refresh is let go, the controller is told and the page says why', () => {
  const { scene } = mount()
  const lost = vi.fn()
  const refused = vi.fn()
  scene.onLost = lost
  offs.push(bridge.on('move-pot-refused', refused))
  const moved = structuredClone(demoFarm)
  const pot = moved.pots[0]
  pot.tile_x += 1
  pot.tiles = [[pot.tile_x, pot.tile_y]]

  scene.lift({ kind: 'pot', id: first.id }, 400, 300)
  scene.setFarm(moved)

  expect(lost).toHaveBeenCalledOnce()
  expect(refused).toHaveBeenCalledExactlyOnceWith({ potId: first.id, reason: 'changed' })
  expect(scene.drop(true)).toEqual({ kind: 'cancelled' })
})

test.each([
  [
    'its yard moved along the map',
    (farm: FarmOut) => {
      const yard = farm.layout.yards[0]
      yard.x += 1
      for (const pot of farm.pots.filter((pot) => pot.tile_y >= yard.y && pot.tile_y < yard.y + yard.h && pot.tile_x < 12)) {
        pot.tile_x += 1
        pot.tiles = pot.tiles.map(([x, y]) => [x + 1, y])
      }
    },
  ],
  [
    'its footprint grew',
    (farm: FarmOut) => {
      const pot = farm.pots[0]
      pot.w = 2
      pot.tiles = [...pot.tiles, [pot.tile_x + 1, pot.tile_y]]
    },
  ],
])('a pot held through a refresh in which %s is let go', (_case, change) => {
  const { scene } = mount()
  const lost = vi.fn()
  scene.onLost = lost
  const changed = structuredClone(demoFarm)
  change(changed)

  scene.lift({ kind: 'pot', id: first.id }, 400, 300)
  scene.setFarm(changed)

  expect(lost).toHaveBeenCalledOnce()
  expect(scene.drop(true)).toEqual({ kind: 'cancelled' })
})

test('a selection whose yard moved during a refresh is let go', () => {
  const { scene } = mount()
  const lost = vi.fn()
  scene.onLost = lost
  const [yard] = demoFarm.layout.yards
  const moved = structuredClone(demoFarm)
  moved.layout.yards[0].x += 1

  scene.setEditMode(true)
  scene.beginSelect({ x: yard.x + 4, y: yard.y + 3 })
  scene.setFarm(moved)

  expect(lost).toHaveBeenCalledOnce()
  expect(scene.endSelect(true)).toBeNull()
})

test('a selection whose yard is gone after a refresh is let go', () => {
  const { scene } = mount()
  const lost = vi.fn()
  scene.onLost = lost
  const [yard] = demoFarm.layout.yards
  const without = structuredClone(demoFarm)
  without.layout.yards = without.layout.yards.slice(1)
  without.pots = without.pots.filter((pot) => pot.tile_x >= without.layout.yards[0].x)

  scene.setEditMode(true)
  scene.beginSelect({ x: yard.x, y: yard.y })
  scene.setFarm(without)

  expect(lost).toHaveBeenCalledOnce()
  expect(scene.endSelect(true)).toBeNull()
})

test('arranging on and off and refreshing the farm adds nothing to the scene', () => {
  const { scene, stage } = mount()
  scene.setEditMode(true)
  scene.setEditMode(false)
  const before = everything(stage.scene).length

  for (let round = 0; round < 5; round++) {
    scene.setEditMode(true)
    scene.setFarm(structuredClone(demoFarm))
    scene.setEditMode(false)
  }

  expect(everything(stage.scene).length).toBe(before)
})

test('the pot whose sheet is open in Arrange is ringed on the ground until the sheet closes', () => {
  const { scene, stage } = mount()
  const [first] = demoFarm.pots
  const ringed = () =>
    everything(stage.scene).filter(
      (object) =>
        object instanceof THREE.Mesh &&
        object.geometry instanceof THREE.RingGeometry &&
        object.geometry.parameters.innerRadius === 0.42 &&
        object.visible,
    )

  scene.noteSheet(first.id)
  expect(ringed()).toHaveLength(1)
  scene.noteSheet(null)

  expect(ringed()).toHaveLength(0)
})

test('a tap on the sheet\'s pot through the see-through pot in front of it opens the sheet\'s pot', () => {
  const farm = structuredClone(demoFarm)
  const [behind, front] = farm.pots
  Object.assign(front, { tile_x: behind.tile_x, tile_y: behind.tile_y + 1, tiles: [[behind.tile_x, behind.tile_y + 1]] })
  const { scene, stage } = mount(farm)
  // The ray meets the pot in front first, then the one behind it.
  stage.pick = (_x, _y, targets) =>
    [front.id, behind.id].flatMap((id) => targets.filter(({ userData }) => Number(userData.potId) === id))[0] ?? null
  expect(scene.thingUnder(400, 300)).toEqual({ kind: 'pot', id: front.id })

  scene.noteSheet(behind.id)
  scene.tick(1 / 60)

  expect(scene.thingUnder(400, 300)).toEqual({ kind: 'pot', id: behind.id })
})

test('a new layout frees everything the old land made for itself and keeps what is shared', () => {
  const { scene, stage } = mount()
  const old = geometries(stage.scene)
  const freed = new Set<THREE.BufferGeometry>()
  for (const geometry of old) geometry.addEventListener('dispose', () => freed.add(geometry))
  const renamed = structuredClone(demoFarm)
  renamed.layout.yards[0].name = 'Back step'

  scene.setFarm(renamed)

  const now = geometries(stage.scene)
  const replaced = [...old].filter((geometry) => !now.has(geometry))
  expect(replaced.length).toBeGreaterThan(10)
  expect(replaced.filter((geometry) => !freed.has(geometry))).toEqual([])
  expect(freed.has(TREE.trunk())).toBe(false)
  expect(now.has(TREE.trunk())).toBe(true)
})

test('disposing the scene frees its land and overlays', () => {
  const { scene, stage } = mount()
  const old = geometries(stage.scene)
  const freed = new Set<THREE.BufferGeometry>()
  for (const geometry of old) geometry.addEventListener('dispose', () => freed.add(geometry))

  scene.dispose()
  scenes.splice(scenes.indexOf(scene), 1)

  expect(freed.size).toBeGreaterThan(10)
  expect(freed.has(TREE.trunk())).toBe(false)
})

test('a movement key pressed during a right-button pan does not take the camera away from the pointer', () => {
  const { scene, stage } = mount()
  const input = createInput(scene)
  const pointer = (type: string, x: number) =>
    new PointerEvent(type, { clientX: x, clientY: 300, pointerId: 1, button: 2, pointerType: 'mouse' })
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) scene.tick(1 / 60)
  }
  const start = stage.camera.position.x

  input.down(pointer('pointerdown', 400))
  input.move(pointer('pointermove', 300))
  input.keyDown(new KeyboardEvent('keydown', { key: 'ArrowUp', cancelable: true }))
  input.move(pointer('pointermove', 200))
  run(0.5)
  input.keyUp(new KeyboardEvent('keyup', { key: 'ArrowUp' }))
  input.up(pointer('pointerup', 200))
  run(0.5)

  expect(stage.camera.position.x).toBeGreaterThan(start + 1)
})

test('a walk key held as the window loses focus is let go there, and its release is not waited for after', () => {
  const release = vi.spyOn(FarmScene3D.prototype, 'release')
  offs.push(() => release.mockRestore())
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  const theatre = { canvas, stage: fakeStage, dispose() {} }
  const season = { season: 'summer' as const, progress: 0.5, mix: only('summer') }
  offs.push(startFarm(theatre, structuredClone(demoFarm), { latitude: 40, longitude: -100, timezone: 'America/Chicago' }, { editing: false, placing: null, season }))

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', code: 'ArrowUp', cancelable: true }))
  window.dispatchEvent(new Event('blur'))
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', cancelable: true }))
  window.dispatchEvent(new KeyboardEvent('keyup', { key: '\u2211', code: 'KeyW' }))

  expect(release.mock.calls).toEqual([[], ['up']])
})

test('a new layout frees each resource the old land owned exactly once, textures and materials included', () => {
  const { scene, stage } = mount()
  const counts = new Map<{ addEventListener(type: 'dispose', listener: () => void): void }, number>()
  const watch = (resource: { addEventListener(type: 'dispose', listener: () => void): void }) => {
    if (counts.has(resource)) return
    counts.set(resource, 0)
    resource.addEventListener('dispose', () => counts.set(resource, (counts.get(resource) ?? 0) + 1))
  }
  stage.scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return
    watch(object.geometry)
    for (const material of [object.material].flat()) {
      watch(material)
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) watch(value)
    }
  })
  const renamed = structuredClone(demoFarm)
  renamed.layout.yards[0].name = 'Back step'

  scene.setFarm(renamed)

  expect([...counts.values()].filter((count) => count > 1)).toEqual([])
  expect([...counts.values()].filter((count) => count === 1).length).toBeGreaterThan(10)
  expect(counts.get(TREE.trunk())).toBe(0)
})

test('choosing a yard during a pan leaves the camera with the pointer and keeps the switch on the yard in view', () => {
  const { scene, stage } = mount()
  const input = createInput(scene)
  const focused = vi.fn()
  offs.push(bridge.on('yard-focused', focused))
  const pointer = (type: string, x: number) =>
    new PointerEvent(type, { clientX: x, clientY: 300, pointerId: 1, button: 2, pointerType: 'mouse' })
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) scene.tick(1 / 60)
  }
  const [near, far] = demoFarm.layout.yards
  scene.focusYard(near.area_id)
  run(1)
  focused.mockClear()
  const start = stage.camera.position.x

  input.down(pointer('pointerdown', 400))
  input.move(pointer('pointermove', 350))
  scene.focusYard(far.area_id)
  input.move(pointer('pointermove', 300))
  run(0.3)
  const during = stage.camera.position.x
  input.up(pointer('pointerup', 300))

  expect(during).toBeGreaterThan(start + 0.5)
  expect(focused).toHaveBeenCalledWith(near.area_id)
  expect(focused).not.toHaveBeenCalledWith(far.area_id)
})

test('a plant moving on to a later stage offers one growth moment, which plays on its pot and cleans up after itself', () => {
  const grew = vi.fn()
  offs.push(bridge.on('plant-grew', grew))
  const { scene, stage, canvas } = mount(staged('seedling'))
  document.elementFromPoint = () => canvas
  const before = glows(stage.scene)

  scene.setFarm(staged('growing'))
  scene.tick(1 / 60)

  const [{ id: plantId, name }] = first.plants
  expect(grew).toHaveBeenCalledExactlyOnceWith({ potId: first.id, plantId, name, stage: 'growing' })
  expect(glows(stage.scene)).toBe(before)
  const at = vi.fn()
  offs.push(bridge.on('growth-at', at))
  scene.showGrowth(first.id, plantId)
  scene.tick(1 / 60)
  expect(glows(stage.scene)).toBe(before + 3)
  expect(at).toHaveBeenCalledTimes(1)
  runMotion(now() + 3)
  expect(glows(stage.scene)).toBe(before)

  for (const growth of ['dormant', 'dormant', 'blooming', 'growing'] as const) {
    scene.setFarm(staged(growth))
    scene.tick(1 / 60)
  }
  expect(grew.mock.calls.map(([{ stage }]) => stage)).toEqual(['growing', 'blooming'])
})

test('a growth moment waits while a sheet covers its pot and is offered once the pot shows', () => {
  const grew = vi.fn()
  offs.push(bridge.on('plant-grew', grew))
  const { scene, canvas } = mount(staged('seedling'))
  const sheet = document.createElement('div')
  document.elementFromPoint = () => sheet

  scene.setFarm(staged('blooming'))
  for (let i = 0; i < 30; i++) scene.tick(1 / 60)
  expect(grew).not.toHaveBeenCalled()

  document.elementFromPoint = () => canvas
  scene.tick(1 / 60)
  scene.tick(1 / 60)
  expect(grew).toHaveBeenCalledOnce()
  expect(grew.mock.calls[0][0]).toMatchObject({ potId: first.id, stage: 'blooming' })
})

test('a first fruit, which changes nothing drawn, waits for its pot to show, then plays and cleans up', () => {
  const grew = vi.fn()
  offs.push(bridge.on('plant-grew', grew))
  const { scene, stage, canvas } = mount(staged('growing'))
  const sheet = document.createElement('div')
  document.elementFromPoint = () => sheet
  const [{ id: plantId }] = first.plants

  scene.offerPlant(first.id, plantId)
  scene.offerPlant(first.id, plantId)
  scene.tick(1 / 60)
  expect(grew).not.toHaveBeenCalled()
  document.elementFromPoint = () => canvas
  scene.tick(1 / 60)
  expect(grew).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ potId: first.id, plantId, stage: 'growing' }))

  const before = glows(stage.scene)
  const at = vi.fn()
  offs.push(bridge.on('growth-at', at))
  scene.showMilestone(first.id, plantId, 'first_fruit')
  scene.tick(1 / 60)
  expect(at).toHaveBeenCalled()
  expect(glows(stage.scene)).toBe(before + 1)
  runMotion(now() + 3)
  expect(glows(stage.scene)).toBe(before)
})

test('a milestone postcard frames its pot close up, without the quest marks', () => {
  const { scene, stage } = mount(staged('growing'))

  scene.postcard()
  scene.postcard(first.id)

  const [[farm, , , farmOptions], [close, , , closeOptions]] = vi.mocked(stage.snapshot).mock.calls
  const pot = new THREE.Vector3(first.tile_x, 0, first.tile_y)
  expect(close.position.distanceTo(pot)).toBeLessThan(farm.position.distanceTo(pot))
  expect(close.position.y).toBeLessThan(farm.position.y / 2)
  expect(farmOptions?.hide).toHaveLength(1)
  expect(closeOptions?.hide?.length).toBeGreaterThan(1)
})

const run = (scene: FarmScene3D, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) scene.tick(1 / 30)
}

const CHICAGO = demoGarden.timezone
const farmBoxes = (farm: FarmOut) => [...farm.layout.yards, ...BUILDINGS.map((name) => farm.layout[name])]
const corners = (boxes: { x: number; y: number; w: number; h: number }[]) =>
  boxes.flatMap(({ x, y, w, h }) => [
    [x, y],
    [x + w, y],
    [x, y + h],
    [x + w, y + h],
  ])
const onScreen = (stage: Stage, boxes: { x: number; y: number; w: number; h: number }[]) =>
  corners(boxes).every(([x, z]) => {
    const ndc = new THREE.Vector3(x, 0, z).project(stage.camera)
    return Math.abs(ndc.x) <= 1 && Math.abs(ndc.y) <= 1
  })
const viewAt = (stage: Stage) => stage.camera.position.clone()
const pointer = (type: string, button: number) =>
  new PointerEvent(type, { clientX: 400, clientY: 300, pointerId: 1, button, pointerType: 'mouse' })
const reduceMotion = () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => ({ ...original(query), matches: query.includes('reduce') })
  return () => {
    window.matchMedia = original
  }
}

test('the opening shot starts on the whole farm and eases down to the home view', () => {
  localStorage.clear()
  const { scene, stage } = mount()
  const home = viewAt(stage)

  scene.open(CHICAGO)
  scene.tick(1 / 30)
  expect(onScreen(stage, farmBoxes(demoFarm))).toBe(true)
  expect(viewAt(stage).distanceTo(home)).toBeGreaterThan(1)

  run(scene, 5)
  expect(viewAt(stage).distanceTo(home)).toBeLessThan(0.01)
})

test('a tap during the opening shot lands on the home view at once', () => {
  localStorage.clear()
  const { scene, stage } = mount()
  const home = viewAt(stage)
  const input = createInput(scene)
  scene.open(CHICAGO)
  run(scene, 0.5)

  input.down(pointer('pointerdown', 0))
  scene.tick(1 / 30)
  input.cancel(pointer('pointercancel', 0))

  expect(viewAt(stage).distanceTo(home)).toBeLessThan(0.01)
})

test('a drag during the opening shot lands on the home view at once', () => {
  localStorage.clear()
  const { scene, stage } = mount()
  const home = viewAt(stage)
  const input = createInput(scene)
  scene.open(CHICAGO)
  run(scene, 0.5)

  input.down(pointer('pointerdown', 2))
  scene.tick(1 / 30)
  input.up(pointer('pointerup', 2))

  expect(viewAt(stage).distanceTo(home)).toBeLessThan(0.01)
})

test.each([
  ['laptop', [800, 600]],
  ['phone', [390, 844]],
] as const)('a yard chosen during the opening shot stays in view after it at %s size', (_, size) => {
  localStorage.clear()
  const heard: number[] = []
  offs.push(bridge.on('yard-focused', (areaId) => heard.push(areaId)))
  const { scene, stage } = mount(structuredClone(demoFarm), 'summer', [...size])
  scene.open(CHICAGO)
  const yard = demoFarm.layout.yards.find(({ area_id }) => area_id !== heard.at(-1))
  if (!yard) throw new Error('the farm has one yard')
  run(scene, 0.5)

  scene.focusYard(yard.area_id)
  run(scene, 8)

  const chosen = mount(structuredClone(demoFarm), 'summer', [...size])
  chosen.scene.focusYard(yard.area_id)
  run(chosen.scene, 8)
  expect(viewAt(stage).distanceTo(viewAt(chosen.stage))).toBeLessThan(0.05)
  expect(heard.at(-1)).toBe(yard.area_id)
})

test('a yard picked before the HUD first says what it covers stays picked once it does', () => {
  const heard: number[] = []
  offs.push(bridge.on('yard-focused', (areaId) => heard.push(areaId)))
  const { scene, stage } = mount(structuredClone(demoFarm), 'summer', [390, 844])
  scene.frameHome()
  const yard = demoFarm.layout.yards.find(({ area_id }) => area_id !== heard.at(-1))
  if (!yard) throw new Error('the farm has one yard')
  scene.focusYard(yard.area_id)
  run(scene, 8)

  scene.setInset({ left: 0, right: 0, top: 110, bottom: 160 })
  run(scene, 8)

  const chosen = mount(structuredClone(demoFarm), 'summer', [390, 844])
  chosen.scene.setInset({ left: 0, right: 0, top: 110, bottom: 160 })
  chosen.scene.focusYard(yard.area_id)
  run(chosen.scene, 8)
  expect(viewAt(stage).distanceTo(viewAt(chosen.stage))).toBeLessThan(0.05)
})

test.each([
  ['Overview', (scene: FarmScene3D) => scene.overview()],
  ['Find me', (scene: FarmScene3D) => scene.findHero()],
])('%s during the opening shot is not undone by it', (_, choose) => {
  localStorage.clear()
  const { scene, stage } = mount(structuredClone(demoFarm), 'summer', [390, 844])
  scene.open(CHICAGO)
  run(scene, 0.5)
  choose(scene)
  run(scene, 8)

  const chosen = mount(structuredClone(demoFarm), 'summer', [390, 844])
  choose(chosen.scene)
  run(chosen.scene, 8)
  expect(viewAt(stage).distanceTo(viewAt(chosen.stage))).toBeLessThan(0.05)
})

test('the opening shot plays once a garden day', () => {
  localStorage.clear()
  const first = mount()
  first.scene.open(CHICAGO)
  run(first.scene, 5)

  const second = mount()
  const home = viewAt(second.stage)
  second.scene.open(CHICAGO)
  second.scene.tick(1 / 30)
  expect(viewAt(second.stage).distanceTo(home)).toBeLessThan(0.01)
})

test('with reduced motion the farm opens at the home view, with no shot', () => {
  localStorage.clear()
  const restore = reduceMotion()
  try {
    const { scene, stage } = mount()
    const home = viewAt(stage)
    scene.open(CHICAGO)
    scene.tick(1 / 30)
    expect(viewAt(stage).distanceTo(home)).toBeLessThan(0.01)
  } finally {
    restore()
  }
})

test('Overview frames every yard and building, Overview again or Find me brings the gardener back', () => {
  const { scene, stage } = mount()
  scene.overview()
  run(scene, 5)
  expect(onScreen(stage, farmBoxes(demoFarm))).toBe(true)
  const overviewed = viewAt(stage)

  scene.overview()
  run(scene, 5)
  expect(viewAt(stage).distanceTo(overviewed)).toBeGreaterThan(1)

  const back = mount()
  back.scene.findHero()
  run(back.scene, 5)
  expect(viewAt(stage).distanceTo(viewAt(back.stage))).toBeLessThan(0.01)
})

test('with reduced motion Overview cuts to the whole farm', () => {
  const restore = reduceMotion()
  try {
    const { scene, stage } = mount()
    scene.overview()
    scene.tick(1 / 30)
    expect(onScreen(stage, farmBoxes(demoFarm))).toBe(true)
  } finally {
    restore()
  }
})

test('an answered water quest splashes only once the hero has walked over and tipped the can', () => {
  const { scene } = mount()
  const splash = vi.spyOn(scene, 'splash')

  scene.visit(first.id, 'water', 'watered')
  run(scene, 1)
  expect(splash).not.toHaveBeenCalled()
  run(scene, 11)

  expect(splash).toHaveBeenCalledOnce()
  expect(splash).toHaveBeenCalledWith(first.id)
})

test('each tile he walks plays a footstep for the ground under him, by keys and on a quest visit', () => {
  const play = vi.spyOn(sfx, 'play').mockImplementation(() => {})
  const { scene } = mount()
  const steps = () => play.mock.calls.filter(([name]) => name === 'step').map(([, options]) => options?.surface)
  const tread = (key: 'up' | 'left') => {
    scene.press(key)
    run(scene, 0.1)
    scene.release()
    run(scene, 0.5)
  }

  tread('up')
  tread('left')
  expect(steps()).toEqual(['path', 'grass'])

  scene.visit(first.id, 'water', 'watered')
  run(scene, 12)
  expect(steps().length).toBeGreaterThan(4)
  play.mockRestore()
})

test('answered quests are visited in the order answered', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const splash = vi.spyOn(scene, 'splash')

  scene.visit(second.id, 'water', 'watered')
  scene.visit(first.id, 'water', 'watered')
  run(scene, 30)

  expect(splash.mock.calls).toEqual([[second.id], [first.id]])
})

test("a round's stop names its pot, rings it once he is there, and ending the round stops him and lets the ring go", () => {
  const { scene, stage } = mount()
  const [, second] = demoFarm.pots
  const heading: number[] = []
  const arrived: number[] = []
  offs.push(bridge.on('round-next', (potId) => heading.push(potId)), bridge.on('round-at', (potId) => arrived.push(potId)))
  const ring = () => stage.scene.getObjectByName('round-mark')

  scene.stopAt([second.id])
  expect(heading).toEqual([second.id])
  expect(ring()?.visible).toBe(false)
  run(scene, 30)
  expect(arrived).toEqual([second.id])
  expect(ring()?.visible).toBe(true)
  expect(ring()?.position.x).toBe(second.tile_x + second.w / 2)

  scene.stopAt([first.id])
  expect(ring()?.visible).toBe(false)
  scene.endRound()
  run(scene, 30)
  expect(arrived).toEqual([second.id])
  expect(ring()?.visible).toBe(false)
})

const TRAY = 301
const trayFarm = () => withGreenhouse(structuredClone(demoFarm), [{ id: TRAY, slot: 0, sowings: [] }])

test("a round's stop for a seed tray walks him from the last pot to the greenhouse door and rings it, with no hint left over", () => {
  const farm = trayFarm()
  const { scene, stage } = mount(farm)
  const arrived: number[] = []
  offs.push(bridge.on('round-at', (potId) => arrived.push(potId)))
  const heard = reachOf()
  const ring = () => stage.scene.getObjectByName('round-mark')

  scene.stopAt([first.id])
  run(scene, 30)
  scene.stopAt([TRAY])
  run(scene, 30)

  expect(arrived).toEqual([first.id, TRAY])
  const [x, y] = farm.layout.greenhouse?.door ?? [0, 0]
  expect(Math.abs(scene['walker'].tile.x - x) + Math.abs(scene['walker'].tile.y - y)).toBe(1)
  expect(ring()?.visible).toBe(true)
  expect([ring()?.position.x, ring()?.position.z]).toEqual([x + 0.5, y + 0.5])
  expect(heard.at(-1)).toBeNull()
})

test("a round's stop for a seed tray with every side of the greenhouse door planted over walks him as near as he can get", () => {
  const farm = trayFarm()
  const [x, y] = farm.layout.greenhouse?.door ?? [0, 0]
  farm.landscape = [
    ...farm.landscape,
    ...[-1, 1].map((dx) => ({ x: x + dx, y, layer: 'plant' as const, kind: 'box_shrub' })),
    { x, y: y + 1, layer: 'plant' as const, kind: 'box_shrub' },
  ]
  const { scene, stage } = mount(farm)
  const arrived: number[] = []
  offs.push(bridge.on('round-at', (potId) => arrived.push(potId)))
  const ring = () => stage.scene.getObjectByName('round-mark')
  const start = { ...scene['walker'].tile }
  const away = ({ x: tx, y: ty }: Point) => Math.hypot(tx - x, ty - y)

  scene.stopAt([TRAY])
  run(scene, 30)

  expect(arrived).toEqual([TRAY])
  expect(away(scene['walker'].tile)).toBeLessThan(away(start))
  expect(away(scene['walker'].tile)).toBeLessThanOrEqual(Math.SQRT2)
  expect([ring()?.position.x, ring()?.position.z]).toEqual([x + 0.5, y + 0.5])
})

test('at every stop of a round the ring and the hint are on the pot the round asks about, and he stands at it', () => {
  const farm = trayFarm()
  const { scene, stage } = mount(farm)
  const arrived: number[] = []
  offs.push(bridge.on('round-at', (potId) => arrived.push(potId)))
  const heard = reachOf()
  const ring = () => stage.scene.getObjectByName('round-mark')

  for (const potId of [...farm.pots.map(({ id }) => id), TRAY]) {
    scene.stopAt([potId])
    run(scene, 30)
    const at = tendAt(farm, potId)
    assert(at)
    const { spot } = at
    expect(arrived.at(-1)).toBe(potId)
    expect(touching(scene['walker'].tile, spot)).toBeDefined()
    expect([ring()?.position.x, ring()?.position.z]).toEqual([spot.tile_x + spot.w / 2, spot.tile_y + spot.h / 2])
    const pot = farm.pots.find(({ id }) => id === potId)
    const hint = heard.at(-1)
    if (hint) expect(pot && hint.label).toBe(pot && potLabel(farm, pot))
  }
  expect(arrived).toHaveLength(farm.pots.length + 1)
})

test('tapping the ground cancels the queued visits', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const splash = vi.spyOn(scene, 'splash')

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'water', 'watered')
  scene.tap(400, 300)
  run(scene, 30)

  expect(splash).not.toHaveBeenCalled()
})

test('with reduced motion the splash lands at once, with no walk', () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => ({ ...original(query), matches: query.includes('reduce') })
  try {
    const { scene } = mount()
    const splash = vi.spyOn(scene, 'splash')

    scene.visit(first.id, 'water', 'watered')

    expect(splash).toHaveBeenCalledWith(first.id)
  } finally {
    window.matchMedia = original
  }
})

const cloches = (stage: Stage) => everything(stage.scene).filter(({ name }) => name === 'cloche').length

test('a sheltered pot keeps its cloche off until the wave ends, then keeps it on while the refetch is slow', () => {
  const { scene, stage } = mount()
  const before = cloches(stage)

  scene.visit(first.id, 'protect', 'sheltered')
  run(scene, 1)
  expect(cloches(stage)).toBe(before)
  run(scene, 12)
  expect(cloches(stage)).toBe(before + 1)

  const refreshed = structuredClone(demoFarm)
  refreshed.pots[0].sheltered = true
  scene.setFarm(refreshed)
  expect(cloches(stage)).toBe(before + 1)
})

test('cancelling the visits shows every answered cloche at once', () => {
  const { scene, stage } = mount()
  const before = cloches(stage)

  scene.visit(first.id, 'protect', 'sheltered')
  expect(cloches(stage)).toBe(before)
  scene.tap(400, 300)

  expect(cloches(stage)).toBe(before + 1)
})

test('a refresh that takes away the visited pot moves on to the next visit', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const splash = vi.spyOn(scene, 'splash')

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'water', 'watered')
  run(scene, 0.05)
  const without = structuredClone(demoFarm)
  without.pots = without.pots.filter(({ id }) => id !== first.id)
  scene.setFarm(without)
  run(scene, 30)

  expect(splash).toHaveBeenLastCalledWith(second.id)
})

test('placing a decoration regrows the meadow and frees the old detail, and disposing frees the rest', () => {
  const bought = { ...structuredClone(demoFarm), land: [] }
  const { scene, stage } = mount(bought)
  const detail = () =>
    everything(stage.scene).filter(
      (object) => object instanceof THREE.InstancedMesh && object.material.customProgramCacheKey() === 'plant-sway-frost',
    )
  const freed = new Set<THREE.Object3D>()
  const old = detail()
  for (const mesh of old) mesh.addEventListener('dispose', () => freed.add(mesh))
  const moved = structuredClone(bought)
  moved.decorations[0] = { ...moved.decorations[0], x: 20, y: 22 }

  scene.setFarm(structuredClone(bought))
  expect(freed.size).toBe(0)
  scene.setFarm(moved)
  const now = detail()
  for (const mesh of now) mesh.addEventListener('dispose', () => freed.add(mesh))
  scene.dispose()
  scenes.splice(scenes.indexOf(scene), 1)

  expect(old).toHaveLength(6)
  expect(now.every((mesh) => !old.includes(mesh))).toBe(true)
  expect(freed.size).toBe(12)
})

test('a key held against a fence while an answer saves does not hold up the answers after it', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const splash = vi.spyOn(scene, 'splash')

  scene.press('down')
  scene.visit(first.id, 'water', 'watered')
  run(scene, 1 / 30)
  scene.release('down')
  scene.visit(second.id, 'water', 'watered')
  run(scene, 30)

  expect(splash.mock.calls).toEqual([[first.id], [second.id]])
})

test.each([
  ['before his first step', 0],
  ['during a step', 0.3],
])('a refresh that takes away the only visited pot %s stops him once the step under way ends', (_case, walked) => {
  const { scene, stage } = mount()
  const hero = stage.scene.getObjectByName('hero')
  if (!hero) throw new Error('the hero is not in the scene')
  const without = structuredClone(demoFarm)
  without.pots = without.pots.filter(({ id }) => id !== first.id)

  scene.visit(first.id, 'water', 'watered')
  run(scene, walked)
  const removedAt = hero.position.clone()
  scene.setFarm(without)
  run(scene, 0.25)
  const rested = hero.position.clone()
  run(scene, 3)

  expect(rested.distanceTo(removedAt)).toBeLessThanOrEqual(1)
  expect(hero.position).toEqual(rested)
})

test('raising the sheet over a visit lands every answered splash at once and walks no further', () => {
  const { scene, stage } = mount()
  const [, second] = demoFarm.pots
  const hero = stage.scene.getObjectByName('hero')
  if (!hero) throw new Error('the hero is not in the scene')
  const splash = vi.spyOn(scene, 'splash')

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'water', 'watered')
  run(scene, 0.5)
  scene.resolveVisits()
  expect(splash.mock.calls).toEqual([[first.id], [second.id]])
  run(scene, 0.4)
  const rested = hero.position.clone()
  run(scene, 20)

  expect(splash).toHaveBeenCalledTimes(2)
  expect(hero.position).toEqual(rested)
})

test('raising the sheet after the can has tipped does not splash that pot twice', () => {
  const { scene } = mount()
  const splash = vi.spyOn(scene, 'splash')

  scene.visit(first.id, 'water', 'watered')
  while (!splash.mock.calls.length) run(scene, 1 / 30)
  scene.resolveVisits()

  expect(splash).toHaveBeenCalledOnce()
})

test('the page hears where each pot is on screen the moment its visit lands, never before', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const order: string[] = []
  vi.spyOn(scene, 'splash').mockImplementation((potId) => void order.push(`splash ${potId}`))
  const spots: { x: number; y: number }[] = []
  offs.push(
    bridge.on('visit-landed', ({ potId, at }) => {
      order.push(`landed ${potId}`)
      if (at) spots.push(at)
    }),
  )

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'protect', 'sheltered')
  run(scene, 1)
  expect(order).toEqual([])
  run(scene, 30)

  expect(order).toEqual([`landed ${first.id}`, `splash ${first.id}`, `landed ${second.id}`])
  expect(spots).toHaveLength(2)
  for (const { x, y } of spots) {
    expect(x).toBeGreaterThanOrEqual(0)
    expect(x).toBeLessThanOrEqual(800)
    expect(y).toBeGreaterThanOrEqual(0)
    expect(y).toBeLessThanOrEqual(600)
  }
})

test('sheltering them all covers each pot in turn in walking order, then the coins fly once from the last', () => {
  const ids = demoFarm.pots.filter(({ sheltered }) => !sheltered).map(({ id }) => id)
  const button = { x: 300, y: 700 }
  const landings = (potIds: number[]) => {
    const { scene, stage } = mount()
    const covered = () => everything(stage.scene).filter(({ name }) => name === 'cloche').length
    const before = covered()
    const landed: { potId: number; at: Spot | null }[] = []
    const off = bridge.on('visit-landed', (landing) => landed.push(landing))
    scene.visitAll(potIds, 'protect', 'sheltered')
    run(scene, 90)
    off()
    return { landed, covered: covered() - before }
  }

  const { landed, covered } = landings(ids)
  const beats = landed.reduce(
    (state, { potId, at }) => beatReducer(state, { type: 'landed', potId, at }),
    beatReducer([], { type: 'paid', id: 1, pots: ids, care: 'watered', from: button }),
  )

  expect(ids).toEqual([1, 2, 3, 6])
  expect(landed.map(({ potId }) => potId)).toEqual([2, 1, 3, 6])
  expect(landings([...ids].reverse()).landed).toEqual(landed)
  expect(covered).toBe(ids.length)
  expect(beats).toEqual([{ id: 1, phase: 'flying', from: landed.at(-1)?.at ?? button }])
})

test('an undo stops him short of the undone pots: no splash, no landing, and he says he is done', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const splash = vi.spyOn(scene, 'splash')
  const landed: number[] = []
  const pending: boolean[] = []
  offs.push(
    bridge.on('visit-landed', ({ potId }) => landed.push(potId)),
    bridge.on('visits-pending', (now) => pending.push(now)),
  )

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'water', 'watered')
  run(scene, 0.5)
  scene.withdrawVisits({ potIds: [first.id, second.id], care: 'watered' })
  run(scene, 30)

  expect(splash).not.toHaveBeenCalled()
  expect(landed).toEqual([])
  expect(pending).toEqual([true, false])
})

test('an undo of one pot leaves the visit to the other to play out', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const splash = vi.spyOn(scene, 'splash')

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'water', 'watered')
  run(scene, 0.5)
  scene.withdrawVisits({ potIds: [first.id], care: 'watered' })
  run(scene, 30)

  expect(splash.mock.calls).toEqual([[second.id]])
})

test("an undo at a pot leaves another answer's visit there to play out", () => {
  const { scene } = mount()
  const splash = vi.spyOn(scene, 'splash')

  scene.visit(first.id, 'water', 'watered')
  scene.visit(first.id, 'protect', 'sheltered')
  run(scene, 0.5)
  scene.withdrawVisits({ potIds: [first.id], care: 'sheltered' })
  run(scene, 30)

  expect(splash.mock.calls).toEqual([[first.id]])
})

test('cancelled visits land at once, but a pot whose can has already tipped does not land twice', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const splash = vi.spyOn(scene, 'splash')
  const landed: number[] = []
  offs.push(bridge.on('visit-landed', ({ potId }) => landed.push(potId)))

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'water', 'watered')
  while (!splash.mock.calls.length) run(scene, 1 / 30)
  scene.tap(400, 300)

  expect(landed).toEqual([first.id, second.id])
})

test('the page hears when visits start and when the last one has played out', () => {
  const { scene } = mount()
  const [, second] = demoFarm.pots
  const heard: boolean[] = []
  offs.push(bridge.on('visits-pending', (pending) => heard.push(pending)))

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'water', 'watered')
  run(scene, 30)

  expect(heard).toEqual([true, false])
})

test('on a phone, a long visit keeps the hero and the pot above the sheet as it dips, through the splash', () => {
  const [width, height] = [390, 844]
  const { scene, stage } = mount(structuredClone(demoFarm), 'summer', [width, height])
  const far = demoFarm.pots.at(-1)
  const hero = stage.scene.getObjectByName('hero')
  if (!far || !hero) throw new Error('the farm has no far pot or no hero')
  const splash = vi.spyOn(scene, 'splash')
  const inset = { left: 0, right: 0, top: 90, bottom: 0.62 * height }
  const shown = ({ x, z }: { x: number; z: number }) => {
    stage.camera.updateMatrixWorld()
    const at = new THREE.Vector3(x, 0, z).project(stage.camera)
    const [px, py] = [((at.x + 1) / 2) * width, ((1 - at.y) / 2) * height]
    return px >= 0 && px <= width && py >= inset.top && py <= height - inset.bottom
  }
  const pot = { x: far.tile_x + 0.5, z: far.tile_y + 0.5 }
  scene.setInset(inset)

  scene.visit(far.id, 'water', 'watered')
  run(scene, 0.1)
  inset.bottom = 0.34 * height
  scene.setInset({ ...inset })
  run(scene, 1.5)
  let seconds = 1.6
  while (!splash.mock.calls.length) {
    expect(shown(pot)).toBe(true)
    expect(shown(hero.position)).toBe(true)
    scene.tick(1 / 30)
    seconds += 1 / 30
  }

  expect(seconds).toBeGreaterThan(1.7)
  expect(shown(pot)).toBe(true)
  expect(shown(hero.position)).toBe(true)
})

test('a visit to another yard moves the yard switch once he gets there, and the view goes back to the player\'s at the end', () => {
  const { scene, stage } = mount()
  const far = demoFarm.pots.at(-1)
  const yard = demoFarm.layout.yards.find(({ x, y, w, h }) => far && far.tile_x >= x && far.tile_x < x + w && far.tile_y >= y && far.tile_y < y + h)
  if (!far || !yard) throw new Error('the farm has no far pot in a yard')
  const heard: number[] = []
  offs.push(bridge.on('yard-focused', (areaId) => heard.push(areaId)))
  scene.focusYard(demoFarm.layout.yards[0].area_id)
  run(scene, 5)
  const before = stage.camera.position.clone()

  scene.visit(far.id, 'water', 'watered')
  run(scene, 0.5)
  expect(heard).not.toContain(yard.area_id)
  let away = 0
  for (let t = 0; t < 30; t += 1 / 30) {
    scene.tick(1 / 30)
    away = Math.max(away, before.distanceTo(stage.camera.position))
  }
  expect(heard).toContain(yard.area_id)
  run(scene, 5)

  expect(away).toBeGreaterThan(2)
  expect(before.distanceTo(stage.camera.position)).toBeLessThan(0.05)
})

test('a queue of visits returns to the view from before the first once the last is done', () => {
  const { scene, stage } = mount()
  const [, second] = demoFarm.pots
  const far = demoFarm.pots.at(-1)
  if (!far) throw new Error('the farm has no far pot')
  scene.focusYard(demoFarm.layout.yards[0].area_id)
  run(scene, 5)
  const before = stage.camera.position.clone()

  scene.visit(first.id, 'water', 'watered')
  scene.visit(second.id, 'water', 'watered')
  scene.visit(far.id, 'water', 'watered')
  run(scene, 60)

  expect(before.distanceTo(stage.camera.position)).toBeLessThan(0.05)
})

test('zooming during a visit keeps the player\'s view after it instead of going back', () => {
  const { scene, stage } = mount()
  const far = demoFarm.pots.at(-1)
  if (!far) throw new Error('the farm has no far pot')
  scene.focusYard(demoFarm.layout.yards[0].area_id)
  run(scene, 5)
  const before = stage.camera.position.clone()

  scene.visit(far.id, 'water', 'watered')
  run(scene, 2)
  scene.zoomAt(400, 300, 0.8)
  run(scene, 35)

  expect(before.distanceTo(stage.camera.position)).toBeGreaterThan(1)
})

test('the scene tells its quest markers how far the view has drawn back, so they are smaller zoomed in than zoomed out', () => {
  const { scene, stage } = mount()
  const markers: THREE.Object3D[] = []
  stage.scene.traverse((part) => part.userData.marker && markers.push(part.userData.marker))
  const [marker] = markers
  assert(marker)
  const drawnTall = (ratio: number) => {
    for (let k = 0; k < 40; k++) scene.zoomAt(400, 300, ratio)
    run(scene, 5)
    sizeMarker(marker, Number(stage.scene.userData.zoom))
    return new THREE.Box3().setFromObject(marker).getSize(new THREE.Vector3()).y
  }

  expect(drawnTall(0.8)).toBeLessThan(drawnTall(1.25) * 0.8)
})

const instanced = (root: THREE.Object3D) =>
  everything(root).filter((object): object is THREE.InstancedMesh => object instanceof THREE.InstancedMesh)
const drifts = (scene: THREE.Scene) =>
  scene.children.filter((object): object is THREE.InstancedMesh => object instanceof THREE.InstancedMesh)

test('autumn sheds leaves, spring petals, winter strips the trees and the woods bare, and summer adds nothing', () => {
  const touches = (season: Season) => {
    const { stage } = mount(structuredClone(demoFarm), season)
    return {
      drifts: drifts(stage.scene).length,
      bare: instanced(stage.scene).filter((mesh) => mesh.geometry === TREE.bare()).length,
    }
  }

  expect(touches('summer')).toEqual({ drifts: 0, bare: 0 })
  expect(touches('autumn')).toEqual({ drifts: 1, bare: 0 })
  expect(touches('spring')).toEqual({ drifts: 1, bare: 0 })
  expect(touches('winter')).toEqual({ drifts: 0, bare: 3 })
})

test('tree colours are the same after a reload', () => {
  const crowns = () =>
    instanced(mount(structuredClone(demoFarm), 'autumn').stage.scene)
      .filter((mesh) => TREE.round().includes(mesh.geometry))
      .map((mesh) => Array.from(mesh.instanceColor?.array ?? []))

  expect(crowns()).toEqual(crowns())
  expect(crowns()[0].length).toBeGreaterThan(0)
})

test('the woods off the map are drawn with light trees that cast no shadow, and the map keeps its full trees, casting from coarser outlines', () => {
  const triangles = (geometries: THREE.BufferGeometry[]) =>
    geometries.reduce((sum, geometry) => sum + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0)
  const meshes = instanced(mount().stage.scene)
  const light = meshes.filter((mesh) => TREE.round(true).includes(mesh.geometry))
  const full = meshes.filter((mesh) => TREE.round().includes(mesh.geometry))

  expect(light.length).toBeGreaterThan(0)
  expect(light.every((mesh) => !mesh.castShadow)).toBe(true)
  expect(full.every((mesh) => !mesh.castShadow)).toBe(true)
  const twins = full.map((mesh) => meshes.find((twin) => twin !== mesh && twin.instanceMatrix === mesh.instanceMatrix))
  expect(twins.every((twin) => twin?.castShadow && twin.layers.mask === 1 << SHADOW_ONLY)).toBe(true)
  expect(triangles(twins.flatMap((twin) => (twin ? [twin.geometry] : [])))).toBeLessThan(triangles(full.map(({ geometry }) => geometry)))
  expect(triangles(TREE.round(true))).toBeLessThan(triangles(TREE.round()) * 0.4)
  expect(triangles(TREE.pine(true))).toBeLessThan(triangles(TREE.pine()) * 0.6)
})

test('a new layout in autumn frees the old leaves and sheds new ones', () => {
  const { scene, stage } = mount(structuredClone(demoFarm), 'autumn')
  const [leaves] = drifts(stage.scene)
  const freed = vi.fn()
  leaves.geometry.addEventListener('dispose', freed)
  const renamed = structuredClone(demoFarm)
  renamed.layout.yards[0].name = 'Back step'

  scene.setFarm(renamed)

  expect(freed).toHaveBeenCalledOnce()
  expect(leaves.parent).toBeNull()
  expect(drifts(stage.scene)).toHaveLength(1)
})

const withPond = () => {
  const farm = structuredClone(demoFarm)
  farm.decorations.push({ id: 50, item_key: 'pond', x: null, y: null, turns: 0, lit: true })
  return farm
}

const listen = (event: 'place-aim' | 'interact') => {
  const listener = vi.fn()
  offs.push(bridge.on(event, listener))
  return listener
}

const added = (stage: Stage, before: THREE.Object3D[]) => stage.scene.children.filter((child) => !before.includes(child))

test('a bought pond hovers over a free two by two near the view, lands where it was saved, then the farm draws it', () => {
  const farm = withPond()
  const { scene, stage } = mount(farm)
  const aim = listen('place-aim')
  const play = vi.spyOn(sfx, 'play').mockImplementation(() => {})
  const before = [...stage.scene.children]
  const water = () => everything(stage.scene).filter(({ name }) => name === 'living-water')

  scene.setPlaceMode({ id: 50, at: null, turns: 0 })

  const [ghost] = added(stage, before)
  const [[{ at: spot, fits }]] = aim.mock.calls
  expect(fits).toBe(true)
  expect(placeable(farm, pointOf(farm.layout.spawn), spot, 50)).toBe(true)
  run(scene, 1)
  expect(ghost.position.x).toBeCloseTo(spot.x + 1, 1)
  expect(ghost.position.z).toBeCloseTo(spot.y + 1, 1)

  scene.setPlaceMode({ id: 50, at: spot, turns: 0 })
  scene.setPlaceMode(null)
  const saved = structuredClone(farm)
  saved.decorations[2] = { ...saved.decorations[2], ...spot }
  scene.setFarm(saved)

  expect(water()).toHaveLength(0)
  expect(play).not.toHaveBeenCalledWith('place')
  run(scene, 1)

  expect(play).toHaveBeenCalledWith('place')
  expect(play.mock.calls.filter(([name]) => name === 'place')).toHaveLength(1)
  expect(ghost.parent).toBeNull()
  expect(water()).toHaveLength(1)
})

test('a decoration placed from inside a building is previewed in the view he walks back out to', () => {
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  const theatre = { canvas, stage: fakeStage, dispose() {} }
  const season = { season: 'summer' as const, progress: 0.5, mix: only('summer') }
  const aim = listen('place-aim')
  const door = pointOf(demoFarm.layout.shop.door)
  const where = { latitude: 40, longitude: -100, timezone: 'America/Chicago' }
  const view = { current: { focus: { x: door.x + 0.5, z: door.y + 2 }, distance: 14, inset: { left: 0, right: 0, top: 0, bottom: 0 } } }
  offs.push(startFarm(theatre, structuredClone(demoFarm), where, { editing: false, placing: { id: 2, at: null, turns: 0 }, season, at: door, view }))

  const [[{ at }]] = aim.mock.calls
  expect(Math.hypot(at.x - door.x, at.y - door.y)).toBeLessThan(6)
})

test('a tap moves the ghost to that spot and says whether it fits there; it never walks and never saves', () => {
  const { scene } = mount()
  const aim = listen('place-aim')
  const interact = listen('interact')
  scene.setPlaceMode({ id: 2, at: null, turns: 0 })

  scene.tap(...over(scene, { x: 12, y: 15 }))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 12, y: 15 }, fits: true })

  scene.tap(...over(scene, { x: 8, y: 16 }))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 8, y: 16 }, fits: false })
  expect(interact).not.toHaveBeenCalled()
})

test('a gazebo follows the finger centred on it, for every size, and its footprint stays on the farm', () => {
  const farm = structuredClone(demoFarm)
  farm.decorations.push({ id: 60, item_key: 'gazebo', x: null, y: null, turns: 0, lit: true })
  const { scene } = mount(farm)
  const aim = listen('place-aim')
  scene.setPlaceMode({ id: 60, at: null, turns: 0 })

  scene.tap(...over(scene, { x: 20, y: 18 }))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 19, y: 17 }, fits: true })

  scene.tap(...over(scene, { x: 9, y: 16 }))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 8, y: 15 }, fits: false })

  scene.tap(...over(scene, { x: 0, y: 0 }))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 0, y: 0 }, fits: false })
})

test('a finger that grabs the ghost drags it from where it took hold, and a press beside it does not grab', () => {
  const { scene } = mount()
  const aim = listen('place-aim')
  scene.setPlaceMode({ id: 2, at: null, turns: 0 })
  scene.tap(...over(scene, { x: 12, y: 15 }))

  expect(scene.grabPreview(...over(scene, { x: 20, y: 20 }))).toBe(false)
  expect(scene.grabPreview(...over(scene, { x: 13, y: 15 }))).toBe(true)
  scene.steer(...over(scene, { x: 16, y: 18 }))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 15, y: 18 }, fits: true })

  scene.steer(...over(scene, { x: 9, y: 16 }))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 8, y: 16 }, fits: false })
})

const gesture = (type: string, [clientX, clientY]: [number, number], pointerType: 'mouse' | 'touch') =>
  new PointerEvent(type, { clientX, clientY, pointerId: 1, button: 0, pointerType })

test('with the mouse, a click locks the preview: moving to Place leaves it, and only a drag from it moves it', () => {
  const { scene } = mount()
  const input = createInput(scene)
  const aim = listen('place-aim')
  scene.setPlaceMode({ id: 2, at: null, turns: 0 })
  const row = (x: number) => over(scene, { x, y: 15 })

  input.down(gesture('pointerdown', row(12), 'mouse'))
  input.up(gesture('pointerup', row(12), 'mouse'))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 12, y: 15 }, fits: true })

  for (const x of [15, 21, 28, 35]) input.move(gesture('pointermove', row(x), 'mouse'))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 12, y: 15 }, fits: true })

  input.down(gesture('pointerdown', row(12), 'mouse'))
  for (const x of [13, 14, 16]) input.move(gesture('pointermove', row(x), 'mouse'))
  input.up(gesture('pointerup', row(16), 'mouse'))
  expect(aim).toHaveBeenLastCalledWith({ at: { x: 16, y: 15 }, fits: true })
})

test('with a finger, a drag that starts away from the preview pans the view and leaves the preview where it is', () => {
  const { scene, stage } = mount()
  const input = createInput(scene)
  const aim = listen('place-aim')
  scene.setPlaceMode({ id: 2, at: null, turns: 0 })
  const row = (x: number) => over(scene, { x, y: 15 })
  input.down(gesture('pointerdown', row(12), 'touch'))
  input.up(gesture('pointerup', row(12), 'touch'))
  const camera = stage.camera.position.clone()

  const [from, ...drag] = [30, 28, 25, 22].map(row)
  input.down(gesture('pointerdown', from, 'touch'))
  for (const point of drag) input.move(gesture('pointermove', point, 'touch'))
  input.up(gesture('pointerup', drag[2], 'touch'))
  for (let t = 0; t < 0.5; t += 1 / 60) scene.tick(1 / 60)

  expect(aim).toHaveBeenLastCalledWith({ at: { x: 12, y: 15 }, fits: true })
  expect(stage.camera.position.distanceTo(camera)).toBeGreaterThan(0.1)
})

test('a bought piece starts clear of the gardener, never under him or behind his head', () => {
  const farm = withPond()
  const { scene } = mount(farm)
  const aim = listen('place-aim')

  scene.setPlaceMode({ id: 50, at: null, turns: 0 })

  const [[{ at }]] = aim.mock.calls
  const hero = pointOf(farm.layout.spawn)
  const tiles = [0, 1].flatMap((dx) => [0, 1].map((dy) => ({ x: at.x + dx, y: at.y + dy })))
  expect(tiles.some(({ x, y }) => Math.abs(x - hero.x) <= 1 && y <= hero.y && y >= hero.y - 2)).toBe(false)
})

test('a turn keeps the ghost where it is and says again whether it fits', () => {
  const farm = structuredClone(demoFarm)
  farm.decorations.push({ id: 60, item_key: 'hammock', x: null, y: null, turns: 0, lit: true })
  const { scene } = mount(farm)
  const aim = listen('place-aim')
  const besideTheBench = { x: 8, y: 15 }
  scene.setPlaceMode({ id: 60, at: null, turns: 0 })
  scene.tap(...over(scene, besideTheBench))
  expect(aim).toHaveBeenLastCalledWith({ at: besideTheBench, fits: true })

  scene.setPlaceMode({ id: 60, at: null, turns: 1 })
  expect(aim).toHaveBeenLastCalledWith({ at: besideTheBench, fits: false })

  scene.setPlaceMode({ id: 60, at: null, turns: 2 })
  expect(aim).toHaveBeenLastCalledWith({ at: besideTheBench, fits: true })
})

test('a tap on any tile of a plot for sale opens its sheet', () => {
  const { scene } = mount()
  const interact = vi.fn()
  offs.push(bridge.on('interact', interact))

  scene.tap(...over(scene, { x: 45, y: 15 }))

  expect(interact).toHaveBeenCalledExactlyOnceWith({ kind: 'land', key: 'east_meadow' })
})

test('each plot for sale tells the page where its price tag sits while the plot is on screen, and nowhere while it is not', () => {
  const { scene } = mount()
  const tags = vi.fn()
  offs.push(bridge.on('land-at', tags))
  const meadow = () => tags.mock.calls.filter(([{ key }]) => key === 'east_meadow').at(-1)?.[0]

  scene.tick(1 / 60)
  expect(meadow()).toEqual({ key: 'east_meadow', at: null })

  scene.tap(...over(scene, { x: 45, y: 15 }))
  run(scene, 30)
  expect(meadow()).toEqual({ key: 'east_meadow', at: { x: expect.any(Number), y: expect.any(Number) } })
  expect(new Set(tags.mock.calls.map(([{ key }]) => key))).toEqual(new Set(['east_meadow', 'south_orchard', 'brook_clearing']))
})

test('a placement ended before saving sends the ghost away', () => {
  const { scene, stage } = mount()
  const before = [...stage.scene.children]
  scene.setPlaceMode({ id: 2, at: null, turns: 0 })
  const [ghost] = added(stage, before)

  scene.setPlaceMode(null)
  expect(ghost.parent).toBe(stage.scene)
  run(scene, 0.5)

  expect(ghost.parent).toBeNull()
  expect(added(stage, before)).toEqual([])
})

test('a held ghost whose save was refused aims again, and one whose placement ends unsaved leaves', () => {
  const { scene, stage } = mount()
  const before = [...stage.scene.children]
  scene.setPlaceMode({ id: 2, at: null, turns: 0 })
  const [ghost] = added(stage, before)
  scene.setPlaceMode({ id: 2, at: { x: 12, y: 15 }, turns: 0 })

  scene.setPlaceMode({ id: 2, at: null, turns: 0 })
  scene.setPlaceMode({ id: 2, at: { x: 12, y: 15 }, turns: 0 })
  scene.setPlaceMode(null)
  run(scene, 0.5)
  expect(ghost.parent).toBe(stage.scene)

  scene.setFarm(structuredClone(demoFarm))
  run(scene, 0.5)
  expect(ghost.parent).toBeNull()
})

const BENCH = { kind: 'decoration', id: 1 } as const
const benches = (stage: Stage) => everything(stage.scene).filter(({ userData }) => userData.decorationId === BENCH.id)

const carryBench = (to: { x: number; y: number }) => {
  const mounted = mount()
  const { scene, stage } = mounted
  scene.setEditMode(true)
  const before = [...stage.scene.children]
  expect(scene.thingUnder(...over(scene, { x: 8, y: 16 }))).toEqual(BENCH)
  expect(scene.lift(BENCH, ...over(scene, { x: 8, y: 16 }))).toBe(true)
  const [ghost] = added(stage, before)
  scene.dragLift(...over(scene, to))
  return { ...mounted, ghost }
}

test('a decoration whose sheet is open is kept in view by its turned footprint', () => {
  const farm = structuredClone(demoFarm)
  farm.decorations.push({ id: 60, item_key: 'hammock', x: 12, y: 15, turns: 1, lit: true })
  const { scene } = mount(farm)
  const framed = vi.spyOn(FarmCamera.prototype, 'noteSheet')

  scene.noteDecorationSheet(60)
  scene.noteDecorationSheet(null)

  expect(framed.mock.calls).toEqual([[{ x: 12, y: 15, w: 1, h: 2 }], [null]])
})

test('outside Arrange a decoration is never picked up', () => {
  const { scene } = mount()

  expect(scene.thingUnder(...over(scene, { x: 8, y: 16 }))).toBeNull()
  scene.setEditMode(true)
  expect(scene.thingUnder(...over(scene, { x: 8, y: 16 }))).toEqual(BENCH)
})

test('a decoration lifted in Arrange leaves its spot, and dropped on blocked tiles is refused and settles back', () => {
  const { scene, stage, ghost } = carryBench({ x: first.tile_x, y: first.tile_y })

  expect(benches(stage)).toHaveLength(0)
  expect(scene.drop(true)).toEqual({ kind: 'refused', thing: BENCH, reason: 'occupied' })
  run(scene, 2)

  expect(ghost.parent).toBeNull()
  expect(benches(stage)).toHaveLength(1)
})

test('a decoration dropped on free grass is held there until the farm saves it, then drawn there', () => {
  const { scene, stage, ghost } = carryBench({ x: 12, y: 15 })

  expect(scene.drop(true)).toEqual({ kind: 'moved', thing: BENCH, x: 12, y: 15 })
  run(scene, 1)
  expect(ghost.parent).toBe(stage.scene)
  const saved = structuredClone(demoFarm)
  saved.decorations[0] = { ...saved.decorations[0], x: 12, y: 15 }
  scene.setFarm(saved)
  run(scene, 1)

  expect(ghost.parent).toBeNull()
  expect(benches(stage).map(({ userData }) => userData.tile)).toEqual([{ x: 12, y: 15 }])
})

test('a decoration move the server refuses glides back to where it stood', () => {
  const { scene, stage, ghost } = carryBench({ x: 12, y: 15 })
  scene.drop(true)

  scene.decorationResult(BENCH.id, false)
  run(scene, 2)

  expect(ghost.parent).toBeNull()
  expect(benches(stage).map(({ userData }) => userData.tile)).toEqual([{ x: 8, y: 16 }])
})

const touring = () => {
  const { scene, stage, canvas } = mount()
  const ended = vi.fn()
  offs.push(bridge.on('tour-ended', ended))
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) scene.tick(1 / 60)
  }
  return { scene, stage, canvas, ended, run }
}

test('the season tour pans for nine seconds, then hands over a postcard of the farm with nothing of the game in it', () => {
  const { scene, stage, ended, run } = touring()
  const before = stage.camera.position.clone()

  scene.seasonTour()
  run(4)
  expect(ended).not.toHaveBeenCalled()
  expect(stage.camera.position.distanceTo(before)).toBeGreaterThan(0.5)
  run(5.1)

  expect(ended).toHaveBeenCalledOnce()
  const [shot] = ended.mock.calls[0]
  expect([shot.width, shot.height]).toEqual([1440, 960])
  const [view, , , options] = vi.mocked(stage.snapshot).mock.calls[0]
  expect(view).toBeInstanceOf(THREE.PerspectiveCamera)
  expect((view as THREE.PerspectiveCamera).aspect).toBe(1.5)
  expect(options?.hide).toHaveLength(1)
  expect(stage.scene.children.some((child) => child instanceof THREE.InstancedMesh && child.count > 100)).toBe(true)
})

test('skipping the tour lands on the closing view at once and still takes the postcard', () => {
  const { scene, stage, ended, run } = touring()
  const closing = stage.camera.position.clone()
  scene.seasonTour()
  run(2)

  scene.skipTour()
  run(0.05)

  expect(ended).toHaveBeenCalledOnce()
  expect(stage.camera.position.distanceTo(closing)).toBeLessThan(0.01)
  run(10)
  expect(ended).toHaveBeenCalledOnce()
})

test('a scene built after the tour began still answers a skip with the postcard', () => {
  const { scene, ended, run } = touring()

  scene.skipTour()
  run(10)

  expect(ended).toHaveBeenCalledOnce()
  expect([ended.mock.calls[0][0].width, ended.mock.calls[0][0].height]).toEqual([1440, 960])
})

test('with reduced motion the closing view crossfades in over the old one instead of a pan', () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => ({ ...original(query), matches: query.includes('reduce') })
  try {
    const { scene, stage, canvas, ended, run } = touring()
    const holder = document.createElement('div')
    holder.append(canvas)
    const closing = stage.camera.position.clone()

    scene.seasonTour()
    run(0.05)

    expect(holder.querySelectorAll('canvas')).toHaveLength(2)
    expect(stage.camera.position.distanceTo(closing)).toBeLessThan(0.01)
    run(1.3)
    expect(ended).toHaveBeenCalledOnce()
    expect(holder.querySelectorAll('canvas')).toHaveLength(1)
  } finally {
    window.matchMedia = original
  }
})

test('with no picture to take, a reduced-motion turn lays no veil and its tour ends handing over no postcard', () => {
  const original = window.matchMedia
  window.matchMedia = (query: string) => ({ ...original(query), matches: query.includes('reduce') })
  try {
    const { scene, stage, canvas, ended, run } = touring()
    vi.mocked(stage.snapshot).mockReturnValue(null)
    const holder = document.createElement('div')
    holder.append(canvas)

    scene.seasonTour()
    run(0.05)
    expect(holder.querySelectorAll('canvas')).toHaveLength(1)
    run(1.3)

    expect(ended).toHaveBeenCalledExactlyOnceWith(null)
  } finally {
    window.matchMedia = original
  }
})

test('a postcard frames the cottage and every yard whole and filling the picture, on any screen and from any view', () => {
  const sizes: [number, number][] = [[800, 600], [390, 844], [1400, 500]]
  const views = sizes.map((size) => {
    const { scene, stage } = mount(structuredClone(demoFarm), 'summer', size)
    scene.zoomBy(3)
    scene.tick(1)
    expect(scene.postcard()).toMatchObject({ width: 1440, height: 960 })
    const [[view]] = vi.mocked(stage.snapshot).mock.calls
    return view
  })

  const { cottage, yards } = demoFarm.layout
  const shown = [cottage, ...yards]
    .flatMap(({ x, y, w, h }) => [[x, y], [x + w, y], [x, y + h], [x + w, y + h]])
    .map(([x, z]) => new THREE.Vector3(x, 0, z).project(views[0]))
  expect(shown.every(({ x, y }) => Math.abs(x) <= 1 && Math.abs(y) <= 1)).toBe(true)
  const spread = (axis: 'x' | 'y') => Math.max(...shown.map((at) => at[axis])) - Math.min(...shown.map((at) => at[axis]))
  expect(Math.max(spread('x'), spread('y'))).toBeGreaterThan(1.5)
  for (const view of views) expect(view.matrixWorld.equals(views[0].matrixWorld)).toBe(true)
})

test('bought land clears in the world before the farm it was bought in is drawn, then the page is told', () => {
  const { scene, stage } = mount()
  const cleared = vi.fn()
  const off = bridge.on('land-cleared', cleared)
  const stakes = () => everything(stage.scene).filter(({ userData }) => userData.tile?.x === 37 && userData.tile?.y === 6)
  const start = now()

  scene.clearLand('east_meadow')
  scene.setFarm(structuredClone(demoLandFarm))
  runMotion(start + 1)
  expect(cleared).not.toHaveBeenCalled()
  expect(stakes()).toHaveLength(1)
  runMotion(start + 5)
  off()

  expect(cleared).toHaveBeenCalledExactlyOnceWith('east_meadow')
  expect(stakes()).toEqual([])
})

test('leaving while bought land clears tells the page at once, and the clearing never draws into the scene left behind', () => {
  const { scene, stage } = mount()
  const cleared = vi.fn()
  offs.push(bridge.on('land-cleared', cleared))
  const start = now()
  scene.clearLand('east_meadow')
  scene.setFarm(structuredClone(demoLandFarm))
  runMotion(start + 1)

  scene.dispose()
  scenes.splice(0)

  expect(cleared).toHaveBeenCalledExactlyOnceWith('east_meadow')
  const left = everything(stage.scene).length
  runMotion(start + 5)
  expect(cleared).toHaveBeenCalledOnce()
  expect(everything(stage.scene)).toHaveLength(left)
})

test('leaving while an upgrade is raised frees it, and the cottage is never rebuilt in the scene left behind', () => {
  const { scene, stage } = mount({ ...structuredClone(demoFarm), home_level: 1 })
  const start = now()
  scene.showUpgrade(2)
  runMotion(start + 0.5)
  const raised = stage.scene.children[stage.scene.children.length - 1]
  const freed = freedUnder(raised)

  scene.dispose()
  scenes.splice(0)

  expect(freed.size).toBeGreaterThan(0)
  expect(raised.parent).toBeNull()
  const left = everything(stage.scene).length
  runMotion(start + 9)
  expect(everything(stage.scene).length).toBeLessThanOrEqual(left)
})

const glb = (path: string) => new Uint8Array(readFileSync(`public/models/plants/${path}`)).buffer
const serve = (...paths: string[]) => {
  serveModels('models/plants/')
  server.use(...paths.map((path) => http.get(`*/models/plants/${path}`, () => HttpResponse.arrayBuffer(glb(path)))))
}
// How many times the farm's pots and beds have been drawn again since.
const redrawsOf = (stage: Stage) => {
  const removed = vi.spyOn(stage.scene, 'remove')
  return () => removed.mock.calls.filter(([group]) => group.children.some(({ name }) => name.startsWith('pot-'))).length
}

test('plant models that load redraw the farm once, on the next frame, and only when a pot on it is drawn from one', async () => {
  serve('lemon/dormant.glb', 'sweet-cherry/growing.glb', 'pumpkin/growing.glb')
  const farm = structuredClone(demoFarm)
  Object.assign(farm.pots[0].plants[0], { catalogue_key: 'lemon', stage: 'dormant' })
  Object.assign(farm.pots[1].plants[0], { catalogue_key: 'sweet-cherry', stage: 'growing' })
  const { scene, stage } = mount(farm)
  const redraws = redrawsOf(stage)

  await Promise.all(farm.pots.slice(0, 2).map(({ plants: [plant] }) => plantModelReady(plant, plant.stage)))
  expect(redraws()).toBe(0)
  scene.tick(1 / 60)
  expect(redraws()).toBe(1)

  await plantModelReady({ model: null, form: 'staked_vine', catalogue_key: 'pumpkin' }, 'growing')
  scene.tick(1 / 60)
  expect(redraws()).toBe(1)
}, 30_000)

test("a bed drawn before its crop's model has loaded is drawn from the model in one redraw, and its stand-in crops are freed", async () => {
  serve('kale/growing.glb')
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const kale = { ...plantOf(1, 'lettuce'), catalogue_key: 'kale' }
  farm.beds[0] = { ...bed, plantings: [planting(1, 'lettuce', 0, 0, 8, 4)] }
  farm.pots = farm.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, plants: [kale] } : pot))
  const { scene, stage } = mount(farm)
  const redraws = redrawsOf(stage)
  const crops = () => stage.scene.getObjectByName(`bed-${bed.pot_id}`)?.getObjectByName('bed-crops')
  const points = () => crops()?.children.map((child) => (child instanceof THREE.Mesh ? child.geometry.attributes.position.count : 0))
  const standIn = points()
  const freed = freedUnder(crops() ?? stage.scene)

  await plantModelReady(kale, 'growing')
  scene.tick(1 / 60)
  scene.tick(1 / 60)

  expect(redraws()).toBe(1)
  expect(points()).not.toEqual(standIn)
  expect(freed.size).toBeGreaterThan(0)
  expect(drawnFreed(stage.scene, freed)).toEqual([])
}, 30_000)

test('a pot whose species model fails to load is drawn from its form model, loaded before it, in one redraw', async () => {
  serve('forms/palm/growing.glb')
  vi.spyOn(textureDecoder, 'decode').mockResolvedValue(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1))
  server.use(http.get('*/models/plants/okra/growing.glb', () => new HttpResponse(null, { status: 500 })))
  await plantModelReady({ model: null, form: 'palm' }, 'growing')
  const farm = structuredClone(demoFarm)
  const [plant] = farm.pots[0].plants
  Object.assign(plant, { model: null, form: 'palm', catalogue_key: 'okra', stage: 'growing' })
  const { scene, stage } = mount(farm)
  const redraws = redrawsOf(stage)
  const drawn = () => everything(stage.scene.getObjectByName(`pot-${farm.pots[0].id}`)?.getObjectByName('plant-okra') ?? stage.scene)
  const authored = () => authoredParts(plant, 'growing', 'leaf')?.parts[0][1]
  expect(authored()).toBeUndefined()

  await plantModelReady(plant, 'growing')
  scene.tick(1 / 60)
  scene.tick(1 / 60)

  expect(redraws()).toBe(1)
  expect(drawn().map((part) => part instanceof THREE.Mesh && part.geometry)).toContain(authored())
}, 30_000)

test('the plants a redraw replaces are let go of, so their parts can be freed once unused, and the drawn ones never are', () => {
  const { scene, stage } = mount()
  const freed = everything(stage.scene)
    .filter(({ userData }) => userData.plantId !== undefined)
    .map((plant) => freedUnder(plant))

  scene.setFarm(staged('blooming'))
  const { form, look } = MODEL_DEFAULTS.basil
  for (let k = 0; k <= KEPT_LOOKS; k++) disposeOwned(buildPlant({ model: 'basil', form, look: { ...look, height_in: 1 + k / 64 } }, 'growing'))

  const all = new Set(freed.flatMap((set) => [...set]))
  expect(all.size).toBeGreaterThan(0)
  expect(drawnFreed(stage.scene, all)).toEqual([])
})

test('walking onto the cottage door takes him inside instead of opening a panel', () => {
  const { scene } = mount()
  const enter = vi.fn()
  const interact = vi.fn()
  offs.push(bridge.on('enter-building', enter), bridge.on('interact', interact))

  scene.press('up')
  run(scene, 0.1)
  scene.release()
  run(scene, 0.5)

  expect(enter).toHaveBeenCalledExactlyOnceWith('cottage')
  expect(interact).not.toHaveBeenCalledWith({ kind: 'home' })
})

test('a tap on the cottage walks him to its door and in', () => {
  const { scene } = mount()
  const enter = vi.fn()
  offs.push(bridge.on('enter-building', enter))
  scene.press('right')
  run(scene, 0.25)
  scene.release()
  run(scene, 0.5)

  scene.tap(...over(scene, { x: 4, y: 3 }))
  expect(enter).not.toHaveBeenCalled()
  run(scene, 2)

  expect(enter).toHaveBeenCalledExactlyOnceWith('cottage')
})

test('coming back out, he stands on the cottage doorstep facing out, and nothing opens', () => {
  const { scene, stage } = mount()
  const enter = vi.fn()
  offs.push(bridge.on('enter-building', enter))

  scene.arriveAt({ x: 5, y: 5 })
  run(scene, 1)

  const hero = stage.scene.getObjectByName('hero')
  expect(hero?.position.x).toBeCloseTo(5.5)
  expect(hero?.position.z).toBeCloseTo(5.5)
  expect(hero?.rotation.y).toBeCloseTo(0)
  expect(enter).not.toHaveBeenCalled()
})

test('a door tap takes him inside within 3 s from anywhere on the farm: a quick hurry when near, a fade on the way when far', () => {
  const farm = structuredClone(demoLandFarm)
  const { scene } = mount(farm)
  const enter = vi.fn()
  offs.push(bridge.on('enter-building', enter))
  const { blocked } = walkMap(farm, planFarm(farm))
  const tiles = farm.layout.rows.flatMap((row, y) => [...row].map((_, x) => ({ x, y })))
  for (const name of BUILDINGS) {
    const { door, ...body } = farm.layout[name]
    const trips = tiles.flatMap((at) => {
      const route = findPath(farm, blocked, at, pointOf(door))
      return route?.length ? [{ at, route }] : []
    })
    const near = trips.filter(({ route }) => !fadesIn(route))
    const far = trips.filter(({ route }) => fadesIn(route))
    const farthest = (list: typeof trips) => list.reduce((best, trip) => (trip.route.length > best.route.length ? trip : best))
    for (const { at: start } of [near[0], farthest(near), far[0], farthest(far)]) {
      scene.arriveAt(start)
      enter.mockClear()
      scene.tap(...over(scene, body))
      let waited = 0
      while (!enter.mock.calls.length && waited < 3) {
        scene.tick(1 / 30)
        waited += 1 / 30
      }
      expect(enter, `${name} from ${start.x},${start.y}`).toHaveBeenCalledWith(name)
      expect(waited * 1000 + FADE_MS).toBeLessThanOrEqual(3000)
    }
  }
}, 20_000)

test('a tap on a pot opens its sheet at once, before he takes a step', () => {
  const { scene } = mount()
  const open = vi.fn()
  offs.push(bridge.on('open-pot', open))

  scene.tap(...over(scene, pointOf(first.tiles[0])))

  expect(open).toHaveBeenCalledExactlyOnceWith(first.id)
})

const PHONE: [number, number] = [390, 844]
const placed = (scene: FarmScene3D) => ({ focus: { ...scene.camera.focus }, distance: scene.camera.distance })

test('Arrange, its panel, a decoration sheet and Done leave the view where the player put it', () => {
  const { scene } = mount(structuredClone(demoFarm), 'summer', PHONE)
  scene.setInset({ left: 0, right: 0, top: 160, bottom: 120 })
  scene.zoomBy(1.3)
  run(scene, 1)
  const rest = placed(scene)

  scene.setEditMode(true)
  scene.setInset({ left: 0, right: 0, top: 160, bottom: 300 })
  run(scene, 2)
  expect(placed(scene)).toEqual(rest)

  scene.noteDecorationSheet(BENCH.id)
  scene.noteDecorationSheet(null)
  scene.setEditMode(false)
  scene.setInset({ left: 0, right: 0, top: 160, bottom: 120 })
  run(scene, 2)
  expect(placed(scene)).toEqual(rest)
})

test('Landscape eases to a yard zoom about the middle of the view instead of the whole farm, and its Done keeps the view', () => {
  const { scene } = mount(structuredClone(demoFarm), 'summer', PHONE)
  scene.setInset({ left: 0, right: 0, top: 160, bottom: 120 })
  scene.setEditMode(true)
  scene.zoomBy(3)
  run(scene, 1)
  const far = scene.camera.distance
  const middle = scene.camera.centre()

  scene.setLandscapeTool({ kind: 'gravel', group: 'ground' })
  run(scene, 1 / 30)
  expect(scene.camera.distance).toBeGreaterThan(far * 0.9)
  run(scene, 4)
  expect(scene.camera.distance).toBeLessThan(far * 0.8)
  const after = scene.camera.centre()
  expect(Math.hypot(after.x - middle.x, after.z - middle.z)).toBeLessThan(3)

  const painted = placed(scene)
  scene.setLandscapeTool(null)
  run(scene, 2)
  expect(placed(scene)).toEqual(painted)
})

test('the yard switch shows the yard nearest the middle of the view, also as he comes back out of the cottage', () => {
  const farm = structuredClone(demoFarm)
  const [near, far] = farm.layout.yards
  for (const pot of farm.pots) pot.open_quest_kinds = pot.tile_x >= far.x ? ['water'] : []
  const before = mount(farm, 'summer', PHONE).scene
  before.focusYard(near.area_id)
  run(before, 3)
  const { scene } = mount(farm, 'summer', PHONE)
  const heard: number[] = []
  offs.push(bridge.on('yard-focused', (areaId) => heard.push(areaId)))

  scene.focusYard(far.area_id)
  run(scene, 3)
  scene.arriveAt({ x: 5, y: 5 }, before.camera.snapshot())
  run(scene, 3)

  expect(heard.at(-1)).toBe(near.area_id)
})

test('on a phone the yard switch names the yard the opening shot comes down to, from the start of the shot', () => {
  localStorage.clear()
  const farm = structuredClone(demoFarm)
  const [near, far] = farm.layout.yards
  for (const pot of farm.pots) pot.open_quest_kinds = pot.tile_x >= far.x ? ['water'] : []
  const { scene } = mount(farm, 'summer', PHONE)
  scene.focusYard(near.area_id)
  run(scene, 3)
  const heard: number[] = []
  offs.push(bridge.on('yard-focused', (areaId) => heard.push(areaId)))

  scene.open(CHICAGO)
  expect(heard).toEqual([far.area_id])
  run(scene, 6)

  expect(heard).toEqual([far.area_id])
})

test('tapping a pot opens it without the camera setting off after the hero', () => {
  const { scene } = mount()
  const open = vi.fn()
  offs.push(bridge.on('open-pot', open))

  scene.tap(...over(scene, { x: first.tile_x, y: first.tile_y }))

  expect(open).toHaveBeenCalledExactlyOnceWith(first.id)
  expect(scene.camera.mode.kind).not.toBe('follow')
})

test('bringing a piece out of storage keeps the zoom the player had', () => {
  const { scene } = mount(withPond())
  scene.zoomBy(1.4)
  run(scene, 1)
  const zoom = scene.camera.distance

  scene.setPlaceMode({ id: 50, at: null, turns: 0 })
  run(scene, 2)

  expect(scene.camera.distance).toBeCloseTo(zoom, 2)
})

test('pressing Move on a placed piece keeps the zoom the player had', () => {
  const { scene } = mount()
  scene.setEditMode(true)
  scene.zoomBy(1.4)
  run(scene, 1)
  const zoom = scene.camera.distance

  scene.setPlaceMode({ id: BENCH.id, at: null, turns: 0 })
  run(scene, 2)

  expect(scene.camera.distance).toBeCloseTo(zoom, 2)
})

test('coming back out of a building keeps the farm zoom he went in with', () => {
  const { scene } = mount()
  scene.zoomBy(0.7)
  run(scene, 1)
  const saved = scene.camera.snapshot()

  const back = mount()
  back.scene.arriveAt({ x: 5, y: 5 }, saved)
  run(back.scene, 2)

  expect(back.scene.camera.distance).toBeCloseTo(saved.distance, 2)
})

test.each([
  ['zoomed out', (scene: FarmScene3D) => scene.zoomBy(1.4)],
  ['showing the whole farm', (scene: FarmScene3D) => scene.overview()],
  [
    'following him after a walk',
    (scene: FarmScene3D) => {
      scene.tap(...over(scene, { x: 20, y: 16 }))
      run(scene, 8)
    },
  ],
])('walking into the cottage by a tap from a view %s and back out returns that exact view, zoom included', (_, look) => {
  const LAPTOP: [number, number] = [1280, 800]
  const hud = { left: 0, right: 0, top: 96, bottom: 84 }
  const { scene } = mount(structuredClone(demoFarm), 'summer', LAPTOP)
  scene.setInset(hud)
  look(scene)
  run(scene, 3)
  const before = placed(scene)
  const enter = vi.fn()
  offs.push(bridge.on('enter-building', enter))

  scene.tap(...over(scene, { x: 4, y: 3 }))
  while (!enter.mock.calls.length) scene.tick(1 / 30)
  run(scene, FADE_MS / 1000)
  const saved = scene.camera.snapshot()

  const back = mount(structuredClone(demoFarm), 'summer', LAPTOP)
  back.scene.arriveAt({ x: 5, y: 5 }, saved)
  back.scene.setInset(hud)
  run(back.scene, 3)

  expect(back.scene.camera.distance).toBeCloseTo(before.distance, 2)
  expect(back.scene.camera.focus.x).toBeCloseTo(before.focus.x, 2)
  expect(back.scene.camera.focus.z).toBeCloseTo(before.focus.z, 2)
})

test('coming back out of the shed with a piece to place keeps the farm zoom, not the new scene\'s first framing', () => {
  const { scene } = mount(withPond())
  scene.zoomBy(1.4)
  run(scene, 1)
  const saved = scene.camera.snapshot()

  const back = mount(withPond())
  back.scene.camera.focus = { x: 0, z: 0 }
  back.scene.camera.distance = 20
  back.scene.setPlaceMode({ id: 50, at: null, turns: 0 })
  back.scene.tick(1 / 60)
  back.scene.arriveAt({ x: 5, y: 5 }, saved)
  run(back.scene, 3)

  expect(back.scene.camera.distance).toBeCloseTo(saved.distance, 2)
})

test('on a phone, the yard switch and the home view frame each yard with its fence and a tile of ground round it', () => {
  const { scene } = mount(structuredClone(demoFarm), 'summer', [390, 844])
  const hud = { left: 0, right: 0, top: 168, bottom: 84 }
  scene.setInset(hud)
  const shown = ({ x, y, w, h }: { x: number; y: number; w: number; h: number }) =>
    [
      [x - 1, y - 1],
      [x + w + 1, y - 1],
      [x - 1, y + h + 1],
      [x + w + 1, y + h + 1],
    ].every(([cx, cz]) => {
      const [across, up] = screenOf({ x: cx, z: cz }, scene.camera.focus, scene.camera.distance, 390 / 844)
      const [px, py] = [((across + 1) / 2) * 390, ((1 - up) / 2) * 844]
      return px >= 0 && px <= 390 && py >= hud.top && py <= 844 - hud.bottom
    })

  for (const yard of demoFarm.layout.yards) {
    scene.focusYard(yard.area_id)
    run(scene, 3)
    expect(shown(yard)).toBe(true)
  }
  scene.frameHome()
  expect(demoFarm.layout.yards.some(shown)).toBe(true)
})

test('a finger flick keeps the view coasting after the finger lifts', () => {
  vi.useFakeTimers()
  const { scene } = mount()
  const input = createInput(scene)
  input.down(gesture('pointerdown', [600, 300], 'touch'))
  for (const x of [570, 530, 480, 420, 350]) {
    vi.advanceTimersByTime(16)
    input.move(gesture('pointermove', [x, 300], 'touch'))
    scene.tick(1 / 60)
  }
  input.up(gesture('pointerup', [350, 300], 'touch'))
  const released = { ...scene.camera.focus }
  run(scene, 1)

  expect(scene.camera.focus.x - released.x).toBeGreaterThan(0.5)
  vi.useRealTimers()
})

test('a vegetable bed is drawn as its pot, frame and crops, and never again as a decoration', () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const { stage } = mount(farm)

  const model = stage.scene.getObjectByName(`bed-${bed.pot_id}`)
  expect(model?.getObjectByName('bed-frame')).toBeDefined()
  expect(model?.getObjectByName('bed-crops')?.children.length).toBeGreaterThan(0)
  expect(everything(stage.scene).filter(({ userData }) => userData.decorationId === bed.decoration_id)).toEqual([])
})

test('a bed answered Shelter is covered once he gets there, and keeps its cover while the refetch is slow', () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const { scene, stage } = mount(farm)
  const cover = () => stage.scene.getObjectByName(`bed-${bed.pot_id}`)?.getObjectByName('bed-cover')

  scene.visit(bed.pot_id, 'protect', 'sheltered')
  run(scene, 0.5)
  expect(cover()).toBeUndefined()
  run(scene, 20)
  runMotion(now() + 1)
  expect(cover()?.visible).toBe(true)

  const refreshed = structuredClone(farm)
  refreshed.pots = refreshed.pots.map((pot) => (pot.id === bed.pot_id ? { ...pot, sheltered: true } : pot))
  scene.setFarm(refreshed)
  expect(cover()?.scale.z).toBe(1)
})

test('outside Arrange a tap on a bed opens it like a pot; in Arrange it is picked up like a decoration and hidden while carried', () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const decoration = farm.decorations.find(({ id }) => id === bed.decoration_id)
  const { scene, stage } = mount(farm)
  const onBed = () => over(scene, { x: decoration?.x ?? 0, y: decoration?.y ?? 0 })

  expect(scene.thingUnder(...onBed())).toEqual({ kind: 'pot', id: bed.pot_id })
  scene.setEditMode(true)
  const thing = scene.thingUnder(...onBed())
  expect(thing).toEqual({ kind: 'decoration', id: bed.decoration_id })
  const before = [...stage.scene.children]
  expect(thing && scene.lift(thing, ...onBed())).toBe(true)

  const [ghost] = added(stage, before)
  expect(new THREE.Box3().setFromObject(ghost).getSize(new THREE.Vector3()).x).toBeCloseTo(bed.w, 1)
  expect(stage.scene.getObjectByName(`bed-${bed.pot_id}`)?.visible).toBe(false)
})

const PHONE_HUD = { left: 0, right: 0, top: 160, bottom: 120 }
const nearView = (a: ReturnType<typeof placed>, b: ReturnType<typeof placed>) => {
  expect(a.focus.x).toBeCloseTo(b.focus.x, 1)
  expect(a.focus.z).toBeCloseTo(b.focus.z, 1)
  expect(a.distance).toBeCloseTo(b.distance, 1)
}
const farPot = () => {
  const far = demoFarm.pots.at(-1)
  if (!far) throw new Error('the farm has no pots')
  return far
}

test("the yard switch never names a vegetable bed's area, even when the farm lists it among the yards", () => {
  const farm = plantedBeds(demoFarm)
  const [bed] = farm.beds
  const decoration = farm.decorations.find(({ id }) => id === bed.decoration_id)
  if (decoration?.x == null || decoration.y == null) throw new Error('the bed is not placed')
  const box = { x: decoration.x, y: decoration.y, w: bed.w, h: bed.h }
  farm.layout.yards.push({ area_id: bed.area_id, name: bed.name, kind: 'bed', ...box })
  const listed: number[][] = []
  const heard: number[] = []
  offs.push(
    bridge.on('yards', (yards) => listed.push(yards.map(({ areaId }) => areaId))),
    bridge.on('yard-focused', (areaId) => heard.push(areaId)),
  )
  const { scene } = mount(farm, 'summer', PHONE)

  scene.camera.lookAt([box], true)
  run(scene, 1)
  scene.focusYard(bed.area_id)
  run(scene, 1)

  expect(listed.at(-1)).toEqual(demoFarm.layout.yards.map(({ area_id }) => area_id))
  expect(heard).not.toContain(bed.area_id)
})

test('on a phone, a sheet raised to full height leaves the view and the yard switch where they were, open and closed', () => {
  const { scene } = mount(structuredClone(demoFarm), 'summer', PHONE)
  const [near] = demoFarm.layout.yards
  scene.setInset(PHONE_HUD)
  scene.focusYard(near.area_id)
  run(scene, 3)
  const before = placed(scene)
  const heard: number[] = []
  offs.push(bridge.on('yard-focused', (areaId) => heard.push(areaId)))

  scene.setInset({ ...PHONE_HUD, bottom: PHONE[1] - 48 })
  scene.noteSheet(farPot().id)
  run(scene, 2)
  expect(placed(scene)).toEqual(before)
  scene.noteSheet(null)
  scene.setInset(PHONE_HUD)
  run(scene, 3)

  expect(placed(scene)).toEqual(before)
  expect(heard).toEqual([])
})

test('closing a sheet that slid the view brings the yard switch straight back with the view, with no stop on the way', () => {
  const { scene } = mount(structuredClone(demoFarm), 'summer', PHONE)
  const [near] = demoFarm.layout.yards
  scene.setInset(PHONE_HUD)
  scene.focusYard(near.area_id)
  run(scene, 3)
  const before = placed(scene)
  scene.setInset({ ...PHONE_HUD, bottom: 0.5 * PHONE[1] })
  scene.noteSheet(farPot().id)
  run(scene, 3)
  const heard: number[] = []
  offs.push(bridge.on('yard-focused', (areaId) => heard.push(areaId)))

  scene.noteSheet(null)
  scene.setInset(PHONE_HUD)
  run(scene, 4)

  nearView(placed(scene), before)
  expect(heard.filter((areaId) => areaId !== near.area_id)).toEqual([])
})

test('on a phone, Today frames the yards in the strip it leaves open, and closing it goes back to the view before', () => {
  const [width, height] = [430, 932]
  const { scene, stage } = mount(structuredClone(demoFarm), 'summer', [width, height])
  scene.setInset({ ...PHONE_HUD, top: 170 })
  scene.camera.lookAt([{ x: 4, y: 20, w: 6, h: 6 }], true)
  run(scene, 1)
  const before = placed(scene)
  const strip = { top: 170, bottom: 577 }
  const shown = ([x, z]: number[]) => {
    stage.camera.updateMatrixWorld()
    const at = new THREE.Vector3(x, 0, z).project(stage.camera)
    const [px, py] = [((at.x + 1) / 2) * width, ((1 - at.y) / 2) * height]
    return px >= 0 && px <= width && py >= strip.top && py <= height - strip.bottom
  }

  scene.setInset({ left: 0, right: 0, ...strip })
  scene.noteToday(true)
  run(scene, 3)
  expect(corners(demoFarm.layout.yards).every(shown)).toBe(true)
  scene.noteToday(false)
  scene.setInset({ ...PHONE_HUD, top: 170 })
  run(scene, 4)

  nearView(placed(scene), before)
})

test("a pot opened from Today keeps Today's earlier view to come back to once the pot's sheet closes", () => {
  const { scene } = mount(structuredClone(demoFarm), 'summer', PHONE)
  scene.setInset(PHONE_HUD)
  scene.camera.lookAt([{ x: 4, y: 20, w: 6, h: 6 }], true)
  run(scene, 1)
  const before = placed(scene)

  scene.setInset({ ...PHONE_HUD, bottom: 0.6 * PHONE[1] })
  scene.noteToday(true)
  run(scene, 2)
  scene.noteSheet(farPot().id)
  scene.noteToday(false)
  run(scene, 2)
  scene.noteSheet(null)
  scene.setInset(PHONE_HUD)
  run(scene, 4)

  nearView(placed(scene), before)
})

test('Done out of Arrange after Landscape goes back to the view from before Arrange', () => {
  const { scene } = mount(structuredClone(demoFarm), 'summer', PHONE)
  scene.setInset(PHONE_HUD)
  run(scene, 1)
  const before = placed(scene)

  scene.setEditMode(true)
  scene.setLandscapeTool({ kind: 'gravel', group: 'ground' })
  run(scene, 4)
  expect(Math.abs(scene.camera.distance - before.distance)).toBeGreaterThan(0.5)
  scene.setLandscapeTool(null)
  run(scene, 1)
  scene.setEditMode(false)
  run(scene, 4)

  nearView(placed(scene), before)
})

test('a round leg of more than a few seconds is walked at the hurried pace', () => {
  const { scene } = mount()
  const far = farPot()
  const route = visitRoute(demoFarm, blockedTiles(demoFarm), pointOf(demoFarm.layout.spawn), far) ?? []
  const arrived: number[] = []
  offs.push(bridge.on('round-at', (potId) => arrived.push(potId)))
  expect(route.length * 0.2).toBeGreaterThan(3)

  scene.stopAt([far.id])
  let seconds = 0
  while (!arrived.length && seconds < 30) {
    scene.tick(1 / 30)
    seconds += 1 / 30
  }

  expect(arrived).toEqual([far.id])
  expect(seconds).toBeLessThan(route.length * 0.16)
})

test('a round leg too long to hurry over in a few seconds is still walked in them, from the far side of the farm', () => {
  const { scene } = mount()
  const [near] = demoFarm.pots
  const from = { x: 31, y: 2 }
  scene['walker'].stand(from)
  const route = visitRoute(demoFarm, blockedTiles(demoFarm), from, near) ?? []
  const arrived: number[] = []
  offs.push(bridge.on('round-at', (potId) => arrived.push(potId)))
  expect(route.length * 0.12).toBeGreaterThan(4)

  scene.stopAt([near.id])
  let seconds = 0
  while (!arrived.length && seconds < 30) {
    scene.tick(1 / 30)
    seconds += 1 / 30
  }

  expect(arrived).toEqual([near.id])
  expect(seconds).toBeLessThan(4)
})

const reachOf = () => {
  const heard: ({ label: string } | null)[] = []
  offs.push(bridge.on('reach-at', (reach) => heard.push(reach && { label: reach.label })))
  return heard
}

const besidePot = (farm: FarmOut) =>
  farm.pots.flatMap((pot) => {
    const [x, y] = pot.tiles[0]
    const free = !farm.pots.some(({ tiles }) => tiles.some(([tx, ty]) => tx === x && ty === y - 1))
    return free && 'gpyk'.includes(farm.layout.rows[y - 1]?.[x] ?? '') ? [{ pot, above: { x, y: y - 1 } }] : []
  })[0]

test('facing a pot beside him, the hint names its plant and the interact key opens its sheet as a tap would', () => {
  const { scene } = mount()
  const { pot, above } = besidePot(demoFarm)
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  const heard = reachOf()

  scene['walker'].stand(above, FACING.down)
  scene.tick(1 / 60)
  expect(heard.at(-1)).toEqual({ label: pot.plants[0].name })

  scene.act()
  expect(opened).toHaveBeenCalledExactlyOnceWith(pot.id)
})

test('turned away from the pot, the hint does not name it and the key does not open it', () => {
  const { scene } = mount()
  const { pot, above } = besidePot(demoFarm)
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  const heard = reachOf()

  scene['walker'].stand(above, FACING.up)
  scene.tick(1 / 60)
  scene.act()

  expect(heard.at(-1)?.label).not.toBe(pot.plants[0].name)
  expect(opened).not.toHaveBeenCalled()
})

test('facing a building from its doorstep, the hint says Go inside and the key takes him in', () => {
  const { scene } = mount()
  const enter = vi.fn()
  offs.push(bridge.on('enter-building', enter))
  const heard = reachOf()

  scene['walker'].stand(pointOf(demoFarm.layout.shed.door), FACING.up)
  scene.tick(1 / 60)
  expect(heard.at(-1)).toEqual({ label: 'Go inside' })

  scene.act()
  expect(enter).toHaveBeenCalledExactlyOnceWith('shed')
})

test('while arranging the farm the key does nothing', () => {
  const { scene } = mount()
  const { above } = besidePot(demoFarm)
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  scene['walker'].stand(above, FACING.down)
  scene.tick(1 / 60)

  scene.setEditMode(true)
  scene.act()

  expect(opened).not.toHaveBeenCalled()
})

test('leaving the farm and coming back draws the authored trees at once, never the code-built ones', async () => {
  serveTrees()
  await loadTreeModels()
  const trees = (stage: Stage) => {
    const names: string[] = []
    stage.scene.getObjectByName('trees')?.traverse(({ name }) => names.push(name))
    return names
  }

  const first = mount()
  const standing = trees(first.stage)
  first.scene.dispose()
  scenes.splice(0)
  const back = mount()

  expect(standing).toContain('tree-broadleaf/1-summer')
  expect(trees(back.stage)).toEqual(standing)
  expect(standing.filter((name) => /trunk|crown|pine-\d|limbs/.test(name))).toEqual([])
})

test('once a retried balcony kit arrives, the next landscaping lays the farm path and the walkway authored together', async () => {
  vi.resetModules()
  const { modelFiles } = await import('../world/modelFiles')
  const files = { open: false }
  vi.spyOn(modelFiles, 'fetch').mockImplementation(async (path) =>
    files.open && path.startsWith('models/yards/') ? new Response(new Uint8Array(readFileSync(`public/${path}`))) : new Response(null, { status: 404 }),
  )
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  const [{ FarmScene3D: Fresh }, { loadYardModels }] = await Promise.all([import('./FarmScene3D'), import('./yardModels')])
  const stage = fakeStage()
  const farm = structuredClone(demoFarm)
  const scene = new Fresh(stage, document.createElement('canvas'), farm, { season: 'summer', progress: 0.5, mix: only('summer') })
  offs.push(() => scene.dispose())
  const gravel = (...xs: number[]) => ({ ...farm, landscape: xs.map((x) => ({ x, y: 20, layer: 'ground' as const, kind: 'gravel' })) })
  await loadYardModels()
  files.open = true
  scene.setFarm(gravel(20))
  await loadYardModels()
  scene.setFarm(gravel(20, 21))

  expect(stage.scene.getObjectByName('farm-path')).toBeDefined()
  expect(stage.scene.getObjectByName('balcony-floor')).toBeDefined()
  expect(stage.scene.getObjectByName('decking')).toBeUndefined()
})
