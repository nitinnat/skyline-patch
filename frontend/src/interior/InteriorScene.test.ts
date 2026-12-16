import { readFileSync } from 'node:fs'
import { http, HttpResponse } from 'msw'
import * as THREE from 'three'
import { afterEach, assert, expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { bridge } from '../farm/bridge'
import { demoFarm, demoGreenhouseFarm, demoWeatherNow, server } from '../test/handlers'
import { serveModels } from '../test/models'
import { drawnFreed, freedUnder, resourcesOf } from '../test/resources'
import type { Stage } from '../world'
import { authoredParts, plantModelReady } from '../world/plantModels'
import { worldLook } from '../world/palette'
import { only } from '../world/season'
import { InteriorScene, startInterior } from './InteriorScene'
import type { InteriorKey } from './plan'
import { INTERIORS } from './registry'
import { SHADOW_ONLY } from './shell'
import { extent, roomAt } from './plan'
import { DIRECTIONS, type Direction, directionTo, type Point } from '../farm/grid'
import { FACING } from '../farm/heroWalker'
import { fireLit } from '../farm/home'
import { FOV, HERO_TALL, screenOf as shownAt } from '../farm/follow'
import { isShared } from '../farm/farmModels'
import { BENCH_TOP } from '../greenhouse/interior'
import { furnitureFiles } from '../test/furniture'
import { setShelfYears, SHELF_X } from '../yearbook/yearShelf'
import { loadRoomModels } from './roomModels'

const SUMMER = { season: 'summer' as const, progress: 0.5, mix: only('summer') }

vi.mock('../world/hero', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../world/hero')>()),
  buildHero: () => new Promise(() => {}),
}))

function fakeStage(): Stage {
  const scene = new THREE.Scene()
  const sun = new THREE.DirectionalLight()
  scene.add(sun)
  return {
    scene,
    camera: new THREE.PerspectiveCamera(35, 800 / 600, 0.05, 400),
    frame() {},
    pick: () => null,
    onTick: () => () => {},
    invalidate() {},
    setSky: vi.fn(),
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
}

const scenes: InteriorScene[] = []
const offs: (() => void)[] = []
afterEach(() => {
  scenes.splice(0).forEach((scene) => scene.dispose())
  offs.splice(0).forEach((off) => off())
  vi.unstubAllGlobals()
})

function mount(farm: FarmOut = structuredClone(demoFarm), reduced = false, [width, height] = [800, 600], building: InteriorKey = 'cottage') {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: reduced && query.includes('reduce'), addEventListener() {}, removeEventListener() {} }))
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, width, height)
  const stage = fakeStage()
  const scene = new InteriorScene(stage, canvas, INTERIORS[building], farm, SUMMER)
  scenes.push(scene)
  return { scene, stage }
}

const screenAt = (stage: Stage, x: number, y: number, z: number): [number, number] => {
  stage.camera.updateMatrixWorld()
  const at = new THREE.Vector3(x, y, z).project(stage.camera)
  return [((at.x + 1) / 2) * 800, ((1 - at.y) / 2) * 600]
}

const run = (scene: InteriorScene, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 30) scene.tick(1 / 30)
}

const hero = (stage: Stage) => stage.scene.getObjectByName('hero')?.position

test('he steps in through the front door and stops just inside it, facing in', () => {
  const { scene, stage } = mount()

  expect(hero(stage)?.z).toBeCloseTo(6.5)
  run(scene, 1)

  expect(hero(stage)?.x).toBeCloseTo(3.5)
  expect(hero(stage)?.z).toBeCloseTo(5.5)
})

test('with reduced motion he is just inside the door at once', () => {
  const { stage } = mount(structuredClone(demoFarm), true)

  expect(hero(stage)?.z).toBeCloseTo(5.5)
})

test('walking down through the front door asks to leave, and nothing else inside does', () => {
  const { scene } = mount()
  const leave = vi.fn()
  offs.push(bridge.on('leave-building', leave))
  run(scene, 1)

  scene.press('right')
  run(scene, 0.25)
  scene.release()
  run(scene, 1)
  scene.press('down')
  run(scene, 1)
  scene.release()
  expect(leave).not.toHaveBeenCalled()

  scene.press('left')
  run(scene, 0.25)
  scene.release()
  run(scene, 1)
  scene.press('down')
  run(scene, 0.25)
  scene.release()
  run(scene, 1)

  expect(leave).toHaveBeenCalledOnce()
})

test('a tap on the doorway walks him out', () => {
  const { scene, stage } = mount()
  const leave = vi.fn()
  offs.push(bridge.on('leave-building', leave))
  run(scene, 1)
  stage.camera.updateMatrixWorld()
  const doorstep = new THREE.Vector3(3.5, 0, 6.5).project(stage.camera)

  scene.tap(((doorstep.x + 1) / 2) * 800, ((1 - doorstep.y) / 2) * 600)
  run(scene, 1)

  expect(leave).toHaveBeenCalledOnce()
})

test('a tap on a wall walks him to the floor in front of it, on the side the camera sees', () => {
  const { scene, stage } = mount()
  run(scene, 1)
  const tile = () => {
    const { x, z } = hero(stage) ?? new THREE.Vector3()
    return [Math.floor(x), Math.floor(z)]
  }

  scene.tap(...screenAt(stage, 7.5, 1.6, 0))
  run(scene, 4)
  expect(tile()).toEqual([7, 0])

  scene.tap(...screenAt(stage, 7.88, 2, 4.3))
  run(scene, 4)
  expect(tile()).toEqual([7, 4])
})

test('tapping the way out walks him out through the front door, and the door glows', () => {
  const { scene, stage } = mount()
  const leave = vi.fn()
  offs.push(bridge.on('leave-building', leave))
  run(scene, 1)
  scene.tap(...screenAt(stage, 12.5, 0, 4.5))
  run(scene, 4)

  scene.walkOut()
  run(scene, 6)

  expect(leave).toHaveBeenCalledOnce()
  const glow = stage.scene.getObjectByName('door-glow')
  assert(glow instanceof THREE.Mesh && glow.material instanceof THREE.MeshBasicMaterial, 'no door glow')
  const shown = () => {
    let visible = true
    glow.traverseAncestors((part) => (visible &&= part.visible))
    return visible && glow.visible ? glow.material.opacity : 0
  }
  const levels = Array.from({ length: 90 }, () => {
    scene.tick(1 / 30)
    return shown()
  })
  expect(Math.min(...levels)).toBeGreaterThan(0.2)
  expect(Math.max(...levels) - Math.min(...levels)).toBeGreaterThan(0.2)
})

test('the way out is placed over the front door, and hidden while arranging', () => {
  const { scene } = mount()
  const door = vi.fn()
  offs.push(bridge.on('door-at', door))
  run(scene, 1)
  expect(door).toHaveBeenLastCalledWith({ x: expect.any(Number), y: expect.any(Number), angle: null, clear: { left: 0, right: 800, top: 0, bottom: 600 } })

  scene.setArranging(true)
  run(scene, 0.1)
  expect(door).toHaveBeenLastCalledWith(null)
})

test('with a sheet over the door, the way out is pinned to the edge of the view and turned to the door', () => {
  const { scene, stage } = mount()
  const door = vi.fn()
  offs.push(bridge.on('door-at', door))
  scene.setInset({ left: 0, right: 0, top: 0, bottom: 0 })
  run(scene, 1)
  scene.tap(...screenAt(stage, 12.5, 0, 4.5))
  run(scene, 4)
  scene.setInset({ left: 0, right: 0, top: 0, bottom: 480 })
  run(scene, 1)

  const at = door.mock.lastCall?.[0]
  expect(at).toEqual({ x: expect.any(Number), y: expect.any(Number), angle: expect.any(Number), clear: { left: 0, right: 800, top: 0, bottom: 120 } })
  expect(at?.y).toBeLessThanOrEqual(120)
})

test('with a sheet just below the door, the way out is an arrow clear of the sheet, not a tag half under it', () => {
  const { scene } = mount()
  const door = vi.fn()
  offs.push(bridge.on('door-at', door))
  scene.setInset({ left: 0, right: 0, top: 0, bottom: 0 })
  run(scene, 1)
  const step = door.mock.lastCall?.[0]
  const top = (step?.y ?? 0) + 10

  scene.setInset({ left: 0, right: 0, top: 0, bottom: 600 - top })
  run(scene, 0.1)

  const at = door.mock.lastCall?.[0]
  expect(at?.angle).toEqual(expect.any(Number))
  expect(at?.y).toBeLessThanOrEqual(top - 28 + 0.5)
})

test('the hearth and the loft ladder are built in as the home level reaches them', () => {
  const { scene, stage } = mount({ ...structuredClone(demoFarm), home_level: 0 })
  const triangles = () => {
    let count = 0
    stage.scene.traverse((part) => {
      if (part instanceof THREE.Mesh && part.layers.test(stage.camera.layers)) count += (part.geometry.index?.count ?? part.geometry.attributes.position.count) / 3
    })
    return count
  }
  const before = triangles()

  scene.setFarm({ ...structuredClone(demoFarm), home_level: 4 })

  expect(triangles()).toBeGreaterThan(before)
})

const NIGHT = { elevation: -30, azimuth: 0, phase: 'night' as const, day: 0, dusk: 0, night: 1 }

test.each([
  [0, 'a warm day', 75, false, false],
  [4, 'a warm day', 75, false, false],
  [0, 'a cold day', 40, false, true],
  [4, 'a cold day', 40, false, true],
  [0, 'a warm night', 75, true, true],
  [4, 'a warm night', 75, true, true],
])('at home level %i on %s, the fire is lit as it is outside', (level, _when, temperature_f, night, burning) => {
  const { scene, stage } = mount({ ...structuredClone(demoFarm), home_level: level })
  if (night) stage.scene.userData.sun = NIGHT
  scene.setWeather({ ...demoWeatherNow, temperature_f })
  run(scene, 3)
  const fire = stage.scene.children.find((part) => part instanceof THREE.PointLight && part.color.getHex() === 0xff8a3a)

  expect(fire instanceof THREE.PointLight && fire.intensity > 0).toBe(burning)
  expect(fireLit(night ? NIGHT : undefined, temperature_f)).toBe(burning)
})

test('the garden through the windows takes the season, and turns white while snow lies outside', () => {
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  const winter = { season: 'winter' as const, progress: 0.5, mix: only('winter') }
  const shrubs = (season: typeof SUMMER | typeof winter, snow: boolean) => {
    const stage = fakeStage()
    const scene = new InteriorScene(stage, canvas, INTERIORS.cottage, structuredClone(demoFarm), season)
    scenes.push(scene)
    scene.lie(snow)
    run(scene, 0.1)
    const garden = stage.scene.getObjectByName('window-garden')?.children[0]
    assert(garden instanceof THREE.Mesh && garden.material instanceof THREE.MeshBasicMaterial)
    return garden.material.color
  }
  const snowy = shrubs(winter, true)
  const bare = shrubs(winter, false)

  expect(shrubs(SUMMER, false).getHex()).toBe(worldLook(SUMMER.mix).shrub.getHex())
  expect(bare.getHex()).toBe(worldLook(winter.mix).shrub.getHex())
  expect(Math.min(snowy.r, snowy.g, snowy.b)).toBeGreaterThan(Math.max(bare.r, bare.g, bare.b))
})

test('the front walls and the ceiling only cast shadows, and the sun sees them', () => {
  const { stage } = mount()
  const sun = stage.scene.children.find((part) => part instanceof THREE.DirectionalLight)
  const hidden: THREE.Object3D[] = []
  stage.scene.traverse((part) => {
    if (part instanceof THREE.Mesh && !part.layers.test(stage.camera.layers)) hidden.push(part)
  })

  expect(hidden.length).toBeGreaterThan(0)
  expect(hidden.every((part) => part.layers.isEnabled(SHADOW_ONLY) && part.castShadow)).toBe(true)
  expect(sun instanceof THREE.DirectionalLight && sun.shadow.camera.layers.isEnabled(SHADOW_ONLY)).toBe(true)
})

test('the room dims and its lamps come on under heavy cloud, through the stage sky', () => {
  const { scene, stage } = mount()

  scene.setWeather({ ...demoWeatherNow, condition: 'heavy_rain', cloud_cover: 100, precipitation_in: 0.4 })
  run(scene, 4)

  expect(stage.setSky).toHaveBeenLastCalledWith(expect.objectContaining({ cloud: expect.closeTo(0.95, 1) }))
})

// Where a point shows in the open view, in pixels, for a framing of a view `width` by `height` under the HUD and dock.
const pixelOf = (framing: { focus: { x: number; z: number }; distance: number }, [width, height]: number[], point: { x: number; y?: number; z: number }) => {
  const open = { w: width, h: height - PHONE_INSET.top - PHONE_INSET.bottom }
  const [x, y] = shownAt(point, framing.focus, framing.distance, open.w / open.h, FOV, 0.84)
  return { x: ((x + 1) / 2) * open.w, y: PHONE_INSET.top + ((1 - y) / 2) * open.h }
}
const PHONE = [390, 844]
const PHONE_INSET = { left: 0, right: 0, top: 110, bottom: 160 }

test('on a laptop the camera frames the whole floor, wherever he stands', () => {
  const { scene } = mount(structuredClone(demoFarm), false, [1440, 900])
  const framing = scene.framing({ x: 1.5, z: 3.5 })

  expect(scene.framing({ x: 12.5, z: 1.5 })).toEqual(framing)
  for (const [x, z] of [[-0.3, -0.3], [14.3, -0.3], [-0.3, 6.3], [14.3, 6.3]]) {
    const [nx, ny] = shownAt({ x, z }, framing.focus, framing.distance, 1440 / 900, FOV, 0.84)
    expect(Math.abs(nx)).toBeLessThan(1)
    expect(Math.abs(ny)).toBeLessThan(1)
  }
})

test.each(['cottage', 'shed', 'shop'] as const)('on a phone held upright the %s fills the open view top to bottom', (building) => {
  const { scene } = mount(structuredClone(demoFarm), false, [390, 844], building)
  scene.setInset(PHONE_INSET)
  const { width, depth } = extent(INTERIORS[building].plan)
  const framing = scene.framing({ x: width / 2, z: depth / 2 })

  const top = pixelOf(framing, PHONE, { x: width / 2, y: 3, z: 0 }).y
  const bottom = pixelOf(framing, PHONE, { x: width / 2, z: depth + 0.3 }).y

  expect(top).toBeGreaterThan(PHONE_INSET.top)
  expect(bottom).toBeLessThan(844 - PHONE_INSET.bottom)
  expect((bottom - top) / (844 - PHONE_INSET.top - PHONE_INSET.bottom)).toBeGreaterThan(0.85)
  expect(pixelOf(framing, PHONE, { x: width / 2, y: HERO_TALL, z: 0.5 }).y).toBeGreaterThan(PHONE_INSET.top)
})

test.each([
  [390, 844],
  [430, 932],
])('on a %ix%i phone every greenhouse tray and its tag stays in view wherever he stands', (width, height) => {
  const { scene } = mount(structuredClone(demoGreenhouseFarm), false, [width, height], 'greenhouse')
  scene.setInset(PHONE_INSET)
  const benches = [
    { x: 0.1, y: BENCH_TOP, z: 0.1 },
    { x: 6.9, y: BENCH_TOP, z: 0.1 },
    { x: 0.1, y: BENCH_TOP, z: 4.3 },
    { x: 6.9, y: BENCH_TOP, z: 4.3 },
    { x: 0.3, y: BENCH_TOP + 0.6, z: 0.1 },
    { x: 6.7, y: BENCH_TOP + 0.6, z: 0.1 },
  ]

  for (const hero of [{ x: 0.5, z: 1.5 }, { x: 3.5, z: 3.5 }, { x: 6.5, z: 2.5 }]) {
    const framing = scene.framing(hero)
    for (const point of benches) {
      const { x, y } = pixelOf(framing, [width, height], point)
      expect(x).toBeGreaterThan(8)
      expect(x).toBeLessThan(width - 8)
      expect(y).toBeGreaterThan(PHONE_INSET.top)
    }
  }
})

test('on a phone the view pans with him from wall to wall, and shows each end wall as he reaches it', () => {
  const { scene } = mount(structuredClone(demoFarm), false, [390, 844])
  scene.setInset(PHONE_INSET)
  const west = scene.framing({ x: 0.5, z: 3.5 })
  const east = scene.framing({ x: 13.5, z: 3.5 })

  expect(east.focus.x).toBeGreaterThan(west.focus.x + 4)
  expect(pixelOf(west, PHONE, { x: -0.3, z: 3 }).x).toBeGreaterThanOrEqual(-1)
  expect(pixelOf(east, PHONE, { x: 14.3, z: 3 }).x).toBeLessThanOrEqual(391)
})

test('a card rising over the phone keeps the frame still, and pans it only to keep him clear of the card', () => {
  const { scene } = mount(structuredClone(demoFarm), false, [390, 844])
  scene.setInset(PHONE_INSET)
  const back = { x: 3.5, z: 1.5 }
  const front = { x: 3.5, z: 5.5 }
  const before = scene.framing(back)

  scene.setInset({ ...PHONE_INSET, bottom: 400 })

  expect(scene.framing(back)).toEqual(before)
  const panned = scene.framing(front)
  expect(panned.distance).toBe(before.distance)
  expect(pixelOf(panned, PHONE, front).y).toBeLessThan(844 - 400)
  scene.setInset(PHONE_INSET)
  expect(scene.framing(front).focus.z).toBeLessThan(panned.focus.z)
})

test('the frame stays put as covers come and go, Arrange included, so the next tap lands where it was aimed', () => {
  const { scene } = mount(structuredClone(demoFarm), false, [1440, 900])
  scene.setInset({ left: 400, right: 0, top: 90, bottom: 110 })
  const spot = { x: 10.5, z: 3.5 }
  const before = scene.framing(spot)

  for (const inset of [
    { left: 0, right: 0, top: 90, bottom: 110 },
    { left: 0, right: 0, top: 0, bottom: 200 },
    { left: 400, right: 0, top: 90, bottom: 110 },
  ]) {
    scene.setInset(inset)
    expect(scene.framing(spot)).toEqual(before)
  }
})

test.each([
  ['shop', 0],
  ['shed', 0],
  ['shop', 388],
  ['shed', 388],
] as const)('on a laptop the whole %s floor slides clear of its sheet as it opens, and back as it closes (Today panel %ipx)', (building, panel) => {
  const { scene, stage } = mount(structuredClone(demoFarm), false, [1440, 900], building)
  const rest = { left: panel, right: 0, top: 90, bottom: 110 }
  const sheet = { ...rest, right: 444 }
  const { width, depth } = extent(INTERIORS[building].plan)
  const corners = [[-0.3, 0, 0], [width + 0.3, 0, 0], [width + 0.3, 0, depth], [-0.3, 0, depth]]
  const across = () => {
    stage.camera.updateMatrixWorld()
    const xs = corners.map(([x, y, z]) => ((new THREE.Vector3(x, y, z).project(stage.camera).x + 1) / 2) * 1440)
    return { left: Math.min(...xs), right: Math.max(...xs) }
  }
  scene.setInset(rest)
  run(scene, 1)
  const open = across()
  expect(open.right).toBeGreaterThan(1440 - sheet.right)

  scene.setInset(sheet)
  run(scene, 1 / 30)
  expect(across().right).toBeLessThan(open.right)
  expect(across().right).toBeGreaterThan(1440 - sheet.right)
  run(scene, 2)
  expect(across().right).toBeLessThan(1440 - sheet.right)
  expect(across().left).toBeGreaterThan(panel)

  scene.setInset(rest)
  run(scene, 2)
  expect(across().right).toBeCloseTo(open.right, -1)
})

const potAt = (stage: Stage, potId: number) => {
  let found: THREE.Object3D | undefined
  stage.scene.traverse((part) => {
    if (part.children.some((child) => child.userData.plantId === potId)) found = part
  })
  return found?.position
}

test('the cottage rooms show their indoor pots on the sill, on a stand or on the floor', () => {
  const { stage } = mount()

  expect(potAt(stage, 101)).toEqual(new THREE.Vector3(0.24, 1.1, 2.5))
  expect(potAt(stage, 102)).toEqual(new THREE.Vector3(1.5, 0.05, 5.5))
  expect(potAt(stage, 103)).toEqual(new THREE.Vector3(14 - 0.24, 1.1, 2.5))
})

test('a houseplant drawn before its model has loaded is drawn from the model on the next frame, once, and its stand-in is freed', async () => {
  const file = 'models/plants/marble-queen-pothos/growing.glb'
  serveModels(file)
  server.use(http.get(`*/${file}`, () => HttpResponse.arrayBuffer(new Uint8Array(readFileSync(`public/${file}`)).buffer)))
  const farm = structuredClone(demoFarm)
  farm.indoor_pots = farm.indoor_pots.slice(2)
  const [plant] = farm.indoor_pots[0].plants
  plant.catalogue_key = 'marble-queen-pothos'
  const { scene, stage } = mount(farm)
  const cold = scene.plants.group
  const freed = freedUnder(cold)
  const drawn = () => [...resourcesOf(stage.scene.getObjectByName('plant-marble-queen-pothos') ?? stage.scene)]
  const authored = () => authoredParts(plant, plant.stage, 'leaf')?.parts[0][1]
  expect(authored()).toBeUndefined()

  await plantModelReady(plant, plant.stage)
  expect(scene.plants.group).toBe(cold)
  scene.tick(1 / 30)
  const loaded = scene.plants.group
  scene.tick(1 / 30)

  expect(loaded).not.toBe(cold)
  expect(scene.plants.group).toBe(loaded)
  expect(cold.parent).toBeNull()
  expect(drawn()).toContain(authored())
  expect(freed.size).toBeGreaterThan(0)
  expect(drawnFreed(stage.scene, freed)).toEqual([])
  expect(potAt(stage, 103)).toEqual(new THREE.Vector3(14 - 0.24, 1.1, 2.5))
})

test('indoor pots added from the farm appear in their room and take their tile of floor', () => {
  const farm = structuredClone(demoFarm)
  const { scene, stage } = mount({ ...farm, indoor_pots: [] })
  const walkTo = (x: number, z: number) => {
    scene.tap(...onScreen(stage, x + 0.5, z + 0.5))
    run(scene, 4)
    const feet = hero(stage)
    assert(feet, 'no hero')
    return [Math.floor(feet.x), Math.floor(feet.z)]
  }
  expect(potAt(stage, 102)).toBeUndefined()
  run(scene, 1)
  expect(walkTo(1, 5)).toEqual([1, 5])
  expect(walkTo(3, 5)).toEqual([3, 5])

  scene.setFarm(farm)

  expect(potAt(stage, 102)).toEqual(new THREE.Vector3(1.5, 0.05, 5.5))
  expect(walkTo(1, 5)).not.toEqual([1, 5])
})

const onScreen = (stage: Stage, x: number, z: number): [number, number] => {
  stage.camera.updateMatrixWorld()
  const at = new THREE.Vector3(x, 0, z).project(stage.camera)
  return [((at.x + 1) / 2) * 800, ((1 - at.y) / 2) * 600]
}

test('an answered indoor pot is visited: he walks beside it, tends it, and its coins fly from it', () => {
  const { scene, stage } = mount()
  const landed = vi.fn()
  const pending = vi.fn()
  offs.push(bridge.on('visit-landed', landed), bridge.on('visits-pending', pending))
  run(scene, 1)

  scene.plants.visit(101, 'water', 'watered')
  expect(pending).toHaveBeenLastCalledWith(true)
  expect(landed).not.toHaveBeenCalled()
  run(scene, 6)

  expect(hero(stage)?.x).toBeLessThan(1.6)
  expect(Math.abs((hero(stage)?.z ?? 0) - 2.5)).toBeLessThan(1.6)
  expect(landed).toHaveBeenCalledOnce()
  expect(landed).toHaveBeenCalledWith({ potId: 101, at: { x: expect.any(Number), y: expect.any(Number) } })
  expect(pending).toHaveBeenLastCalledWith(false)
})

test('a pot that is not in the cottage lands at once, with no visit', () => {
  const { scene } = mount()
  const landed = vi.fn()
  offs.push(bridge.on('visit-landed', landed))

  scene.plants.visit(1, 'water', 'watered')

  expect(landed).toHaveBeenCalledWith({ potId: 1, at: null })
})

test('leaving mid-visit lands what was answered', () => {
  const { scene } = mount()
  const landed = vi.fn()
  offs.push(bridge.on('visit-landed', landed))
  run(scene, 1)
  scene.plants.visit(103, 'look_in', 'looked_ok')

  scene.dispose()
  scenes.splice(0)

  expect(landed).toHaveBeenCalledWith(expect.objectContaining({ potId: 103 }))
})

test('disposing frees everything it built and leaves only the stage light behind', () => {
  const { scene, stage } = mount({ ...structuredClone(demoFarm), home_level: 2 })
  const geometries = new Set<THREE.BufferGeometry>()
  stage.scene.traverse((part) => {
    if (part instanceof THREE.Mesh && part.name !== 'hero' && !isShared(part.geometry)) geometries.add(part.geometry)
  })
  const freed = [...geometries].map((geometry) => vi.spyOn(geometry, 'dispose'))

  scene.dispose()
  scenes.splice(0)

  expect(stage.scene.children.map((part) => part.type)).toEqual(['DirectionalLight'])
  expect(freed.every((spy) => spy.mock.calls.length === 1)).toBe(true)
})

test('placing furniture in a room with pots frees nothing the room still draws', () => {
  const farm = structuredClone(demoFarm)
  const { scene, stage } = mount(farm)
  const freed = freedUnder(stage.scene)

  scene.setFarm({ ...farm, furniture: [...farm.furniture, { id: 9, item_key: 'side_table', interior: 'cottage', x: 0, y: 2, turns: 0 }] })

  expect(freed.size).toBeGreaterThan(0)
  expect(drawnFreed(stage.scene, freed)).toEqual([])
})

test('a home upgrade built while inside frees nothing the room still draws', () => {
  const farm = { ...structuredClone(demoFarm), home_level: 2 }
  const { scene, stage } = mount(farm)
  const freed = freedUnder(stage.scene)

  scene.setFarm({ ...farm, home_level: 3 })

  expect(freed.size).toBeGreaterThan(0)
  expect(drawnFreed(stage.scene, freed)).toEqual([])
})

test('leaving frees nothing the next room draws its pots and plants with', () => {
  const { scene, stage } = mount()
  const freed = freedUnder(stage.scene)

  scene.dispose()
  scenes.splice(0)

  expect(freed.size).toBeGreaterThan(0)
  expect(drawnFreed(mount().stage.scene, freed)).toEqual([])
})

const screenOf = (stage: Stage, x: number, y: number, z: number) => {
  const at = new THREE.Vector3(x, y, z).project(stage.camera)
  return [((at.x + 1) / 2) * 800, ((1 - at.y) / 2) * 600] as const
}

test('placed furniture stands in the room, and the gardener walks round it', () => {
  const farm = { ...structuredClone(demoFarm), furniture: [{ id: 9, item_key: 'sofa', interior: 'cottage' as const, x: 3, y: 3, turns: 0 }] }
  const { scene, stage } = mount(farm)
  run(scene, 1)

  scene.press('up')
  run(scene, 2)

  expect(hero(stage)?.z).toBeCloseTo(4.5)
  expect(hero(stage)?.x).toBeCloseTo(3.5)
})

test('a piece being placed appears mid-view off the gardener, and a tap only moves it, saying whether it fits', () => {
  const { scene, stage } = mount()
  const aims = vi.fn()
  const drops = vi.fn()
  offs.push(bridge.on('furnish-aim', aims), bridge.on('furnish-drop', drops))
  run(scene, 1)

  scene.setFurnishMode({ id: 4, turns: 1, at: null })
  const [[first]] = aims.mock.calls
  const at = hero(stage)
  expect(first.fits).toBe(true)
  expect(first.at.turns).toBe(1)
  expect([first.at.x, first.at.y + 1].some((y) => y === Math.floor(at?.z ?? -1)) && first.at.x === Math.floor(at?.x ?? -1)).toBe(false)

  run(scene, 1)
  scene.tap(...screenOf(stage, 5.5, 0, 3))
  expect(aims).toHaveBeenLastCalledWith({ at: { x: 5, y: 2, turns: 1 }, fits: true })

  scene.tap(...screenOf(stage, 2.5, 0, 3.5))
  expect(aims).toHaveBeenLastCalledWith({ at: expect.objectContaining({ x: 2 }), fits: false })
  expect(drops).not.toHaveBeenCalled()
})

test('while placing, only a press on the preview drags it; a press elsewhere leaves it where it stands', () => {
  const { scene, stage } = mount()
  const aims = vi.fn()
  offs.push(bridge.on('furnish-aim', aims))
  run(scene, 1)
  scene.setFurnishMode({ id: 4, turns: 1, at: null })
  scene.tap(...screenOf(stage, 4.5, 0, 3))
  expect(aims).toHaveBeenLastCalledWith({ at: { x: 4, y: 2, turns: 1 }, fits: true })

  expect(scene.grab(...screenOf(stage, 1.5, 0, 5.5))).toBe(false)
  expect(scene.grab(...screenOf(stage, 4.5, 0, 3))).toBe(true)
  scene.drag(...screenOf(stage, 5.5, 0, 3))
  scene.drop(true)

  expect(aims).toHaveBeenLastCalledWith({ at: { x: 5, y: 2, turns: 1 }, fits: true })
})

test('a new piece starts in the room in view, clear of the gardener, never behind him', () => {
  const { scene, stage } = mount()
  const aims = vi.fn()
  offs.push(bridge.on('furnish-aim', aims))

  scene.setFurnishMode({ id: 4, turns: 0, at: null })

  const [[{ at }]] = aims.mock.calls
  const feet = hero(stage)
  const tile = { x: Math.floor(feet?.x ?? 0), y: Math.floor(feet?.z ?? 0) }
  const tiles = [at.x, at.x + 1].map((x) => ({ x, y: at.y }))
  expect(tiles.some(({ x, y }) => Math.abs(x - tile.x) <= 1 && y <= tile.y && y >= tile.y - 2)).toBe(false)
  expect(at.y).toBeLessThan(extent(INTERIORS.cottage.plan).depth - 1)
})

test('arranging, a piece dragged to free floor asks to be saved there, and one let go where it stood goes back', () => {
  const { scene, stage } = mount()
  const drops = vi.fn()
  offs.push(bridge.on('furnish-drop', drops))
  run(scene, 1)
  scene.setArranging(true)

  expect(scene.grab(...screenOf(stage, 2.5, 0.4, 3.5))).toBe(true)
  scene.drag(...screenOf(stage, 5.5, 0, 2.5))
  scene.drop(true)
  expect(drops).toHaveBeenCalledExactlyOnceWith({ id: 1, at: { x: 5, y: 2, turns: 1 } })

  scene.setFarm({ ...structuredClone(demoFarm), furniture: demoFarm.furniture.map((f) => (f.id === 1 ? { ...f, x: 5, y: 2 } : f)) })
  run(scene, 1)
  expect(scene.grab(...screenOf(stage, 5.5, 0.4, 2.5))).toBe(true)
  scene.drag(...screenOf(stage, 6.5, 0, 2.5))
  scene.drag(...screenOf(stage, 5.5, 0, 2.5))
  scene.drop(true)
  run(scene, 2)
  expect(drops).toHaveBeenCalledOnce()
  expect(scene.grab(...screenOf(stage, 5.5, 0.4, 2.5))).toBe(true)
})

test('arranging, a dropped piece whose save is refused glides back to where it stood, and the spot it was dropped on stays free', () => {
  const { scene, stage } = mount()
  run(scene, 1)
  scene.setArranging(true)
  expect(scene.grab(...screenOf(stage, 2.5, 0.4, 3.5))).toBe(true)
  scene.drag(...screenOf(stage, 5.5, 0, 2.5))
  scene.drop(true)
  const at = { x: 5, y: 2, turns: 1 }
  scene.setFurnishMode({ id: 1, turns: 1, at })

  scene.furnishRefused(1)
  scene.setFurnishMode(null)
  run(scene, 2)

  expect(scene.grab(...screenOf(stage, 5.5, 0.4, 2.5))).toBe(false)
  expect(scene.grab(...screenOf(stage, 2.5, 0.4, 3.5))).toBe(true)
})

test('arranging, a slim plant stand is picked by a tap a little beside it, as a chair would be', () => {
  const farm = structuredClone(demoFarm)
  farm.furniture.push({ id: 8, item_key: 'plant_stand', interior: 'cottage', x: 5, y: 3, turns: 0 })
  const { scene, stage } = mount(farm)
  const picked = vi.fn()
  offs.push(bridge.on('piece-picked', picked))
  run(scene, 1)

  scene.setArranging(true)
  scene.tap(...screenOf(stage, 5.88, 0.3, 3.5))

  expect(picked).toHaveBeenCalledExactlyOnceWith(8)
})

test('arranging, a tap on a piece picks it instead of walking there', () => {
  const { scene, stage } = mount()
  const picked = vi.fn()
  offs.push(bridge.on('piece-picked', picked))
  run(scene, 1)

  scene.setArranging(true)
  scene.tap(...screenOf(stage, 2.5, 0.4, 3.5))
  scene.tap(...screenOf(stage, 6.5, 0, 4.5))

  expect(picked.mock.calls).toEqual([[1], [null]])
})

const walk = (scene: InteriorScene, direction: 'up' | 'down' | 'left' | 'right', steps: number) => {
  scene.press(direction)
  run(scene, steps * 0.2 - 0.05)
  scene.release()
  run(scene, 0.5)
}

test.each([
  ['shed', 4.5, 4.5],
  ['shop', 5.5, 5.5],
] as const)('he steps into the %s through its front door, and walking back out through it asks to leave', (building, x, z) => {
  const { scene, stage } = mount(structuredClone(demoFarm), false, [800, 600], building)
  const leave = vi.fn()
  offs.push(bridge.on('leave-building', leave))
  run(scene, 1)
  expect(hero(stage)?.x).toBeCloseTo(x)
  expect(hero(stage)?.z).toBeCloseTo(z)

  walk(scene, 'down', 1)

  expect(leave).toHaveBeenCalledOnce()
})

test('in the shed, walking up to the workbench opens the shed, and walking off it closes it again', () => {
  const { scene } = mount(structuredClone(demoFarm), false, [800, 600], 'shed')
  const interact = vi.fn()
  offs.push(bridge.on('interact', interact))
  run(scene, 1)

  walk(scene, 'up', 4)
  expect(interact.mock.calls).toEqual([[{ kind: 'shed' }]])

  walk(scene, 'down', 1)
  expect(interact.mock.calls).toEqual([[{ kind: 'shed' }], [null]])
})

test('in the shed, a tap on the workbench walks him up to it and opens the shed; a second tap there opens it again', () => {
  const { scene, stage } = mount(structuredClone(demoFarm), false, [800, 600], 'shed')
  const interact = vi.fn()
  offs.push(bridge.on('interact', interact))
  run(scene, 1)

  scene.tap(...screenOf(stage, 3.5, 0, 0.5))
  run(scene, 3)
  expect(hero(stage)?.x).toBeCloseTo(4.5)
  expect(hero(stage)?.z).toBeCloseTo(1.5)
  expect(interact).toHaveBeenLastCalledWith({ kind: 'shed' })

  scene.tap(...screenOf(stage, 3.5, 0, 0.5))
  expect(interact).toHaveBeenCalledTimes(2)
})

test("the shed's shelves show what is stored there and change as it is placed or put away", () => {
  const farm = structuredClone(demoFarm)
  const { scene, stage } = mount({ ...farm, decorations: farm.decorations.map((decoration) => ({ ...decoration, x: 3, y: 9 })) }, false, [800, 600], 'shed')
  const triangles = () => {
    let count = 0
    stage.scene.traverse((part) => {
      if (part instanceof THREE.Mesh && part.name !== 'hero') count += part.geometry.attributes.position.count / 3
    })
    return count
  }
  const bare = triangles()

  scene.setFarm(farm)
  const stocked = triangles()
  scene.setFarm({ ...farm, coins: 1 })

  expect(stocked).toBeGreaterThan(bare)
  expect(triangles()).toBe(stocked)
})

test("in the shop, the counter opens the shop and each of the season's displays opens it on its piece, and he turns to it", () => {
  const { scene, stage } = mount(structuredClone(demoFarm), false, [800, 600], 'shop')
  const interact = vi.fn()
  offs.push(bridge.on('interact', interact))
  run(scene, 1)

  walk(scene, 'up', 2)
  expect(interact).toHaveBeenLastCalledWith({ kind: 'shop', focus: ['deck_chair'] })

  walk(scene, 'left', 3)
  expect(interact).toHaveBeenLastCalledWith({ kind: 'shop' })
  run(scene, 1)
  expect(Math.cos(stage.scene.getObjectByName('hero')?.rotation.y ?? 0)).toBeCloseTo(-1)

  walk(scene, 'right', 5)
  expect(interact).toHaveBeenLastCalledWith({ kind: 'shop', focus: ['hammock'] })
})

test('in the greenhouse, a tap on a tray walks him to its bench and opens the greenhouse at that tray; an empty slot opens it plain', () => {
  const { scene, stage } = mount(structuredClone(demoGreenhouseFarm), false, [800, 600], 'greenhouse')
  const interact = vi.fn()
  offs.push(bridge.on('interact', interact))
  run(scene, 1)
  expect(hero(stage)?.x).toBeCloseTo(3.5)
  expect(hero(stage)?.z).toBeCloseTo(4.5)

  scene.tap(...screenOf(stage, 1.0, 0.85, 0.34))
  run(scene, 3)
  expect(interact).toHaveBeenLastCalledWith({ kind: 'greenhouse', tray: 301 })

  scene.tap(...screenOf(stage, 0.34, 0.85, 3.2))
  run(scene, 3)
  expect(interact).toHaveBeenLastCalledWith({ kind: 'greenhouse', tray: 302 })

  scene.tap(...screenOf(stage, 4.3, 0.85, 0.34))
  run(scene, 3)
  expect(interact).toHaveBeenLastCalledWith({ kind: 'greenhouse' })
})

test('a tray sown from the sheet appears on its bench at once', () => {
  const { scene, stage } = mount(structuredClone(demoFarm), false, [800, 600], 'greenhouse')
  const triangles = () => {
    let count = 0
    stage.scene.traverse((part) => {
      if (part instanceof THREE.Mesh && part.name !== 'hero') count += part.geometry.attributes.position.count / 3
    })
    return count
  }
  const bare = triangles()

  scene.setFarm(structuredClone(demoGreenhouseFarm))

  expect(triangles()).toBeGreaterThan(bare)
})

const STEP: Record<Direction, Point> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }

const reachOf = () => {
  const heard: ({ label: string } | null)[] = []
  offs.push(bridge.on('reach-at', (reach) => heard.push(reach && { label: reach.label })))
  return heard
}

test('just inside, facing the doorway, the hint says Go outside and the key walks him out', () => {
  const { scene } = mount(structuredClone(demoFarm), true)
  const leave = vi.fn()
  offs.push(bridge.on('leave-building', leave))
  const heard = reachOf()

  scene['walker'].turn('down')
  scene.tick(1 / 30)
  expect(heard.at(-1)).toEqual({ label: 'Go outside' })

  scene.act()
  run(scene, 1)
  expect(leave).toHaveBeenCalledOnce()
})

test("a tap on a finished year's volume walks him to the year shelf and opens that year's book; the key opens the shelf", async () => {
  serveModels('models/furniture/')
  server.use(furnitureFiles())
  await loadRoomModels()
  setShelfYears([2024, 2025])
  const { scene, stage } = mount()
  const interact = vi.fn()
  offs.push(bridge.on('interact', interact))
  run(scene, 1)

  scene.tap(...screenOf(stage, SHELF_X - 0.41, 1.6, 0.22))
  run(scene, 6)
  expect(hero(stage)?.x).toBeCloseTo(1.5)
  expect(hero(stage)?.z).toBeCloseTo(1.5)
  expect(interact).toHaveBeenLastCalledWith({ kind: 'shelf', year: 2024 })

  scene.act()
  expect(interact).toHaveBeenLastCalledWith({ kind: 'shelf' })
  setShelfYears([])
})

test('facing the shed bench, the hint says Shed and the key opens the Shed', () => {
  const { scene } = mount(structuredClone(demoFarm), true, [800, 600], 'shed')
  const opened = vi.fn()
  offs.push(bridge.on('interact', opened))
  const heard = reachOf()

  scene['walker'].stand({ x: 4, y: 1 }, FACING.up)
  scene.tick(1 / 30)
  expect(heard.at(-1)).toEqual({ label: 'Shed' })

  scene.act()
  expect(opened).toHaveBeenLastCalledWith({ kind: 'shed' })
})

test('facing a greenhouse tray, the hint names what is sown and the key opens that tray', () => {
  const { scene } = mount(structuredClone(demoGreenhouseFarm), true, [800, 600], 'greenhouse')
  const opened = vi.fn()
  offs.push(bridge.on('interact', opened))
  const heard = reachOf()
  const station = scene['stations']().find(({ opens }) => opens.kind === 'greenhouse' && opens.tray !== undefined)
  if (!station) throw new Error('no tray station')
  const [tray] = station.by

  scene['walker'].stand(station.at, FACING[directionTo(station.at, tray)])
  scene.tick(1 / 30)
  expect(heard.at(-1)?.label).not.toBe('Greenhouse')

  scene.act()
  expect(opened).toHaveBeenLastCalledWith(station.opens)
})

test('facing an indoor pot, the key opens its sheet', () => {
  const { scene } = mount(structuredClone(demoFarm), true)
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  const { plan } = INTERIORS.cottage
  const free = (at: Point) => roomAt(plan, at) !== undefined && !scene.plants.blocked.has(`${at.x},${at.y}`)
  const facing = scene.plants.pots.flatMap(({ pot, at }) =>
    DIRECTIONS.map((direction) => ({ pot, from: { x: at.x - STEP[direction].x, y: at.y - STEP[direction].y }, direction })).filter(
      ({ from }) => free(from),
    ),
  )[0]

  scene['walker'].stand(facing.from, FACING[facing.direction])
  scene.tick(1 / 30)
  scene.act()

  expect(opened).toHaveBeenCalledExactlyOnceWith(facing.pot.id)
})

const potOnScreen = (scene: InteriorScene, stage: Stage, id: number) => {
  const placed = scene.plants.pots.find(({ pot }) => pot.id === id)
  if (!placed) throw new Error('pot not placed')
  const { x, y, z } = placed.position
  stage.scene.updateMatrixWorld()
  return { placed, at: screenOf(stage, x, y + 0.1, z) }
}

test.each([101, 102, 103])('a tap on indoor pot %i walks him up to it and turns him to it, so a second tap or the key opens it', (id) => {
  const { scene, stage } = mount()
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  const heard = reachOf()
  run(scene, 1)
  const { placed, at } = potOnScreen(scene, stage, id)

  scene.tap(...at)
  run(scene, 6)
  expect(heard.at(-1)).toEqual({ label: placed.pot.plants[0].name })
  expect(opened).not.toHaveBeenCalled()

  scene.tap(...at)
  expect(opened).toHaveBeenCalledExactlyOnceWith(id)
  scene.act()
  expect(opened).toHaveBeenNthCalledWith(2, id)
})

test('a tap on an indoor pot he stands beside but faces away from turns him to it, and opens it only on the next tap', () => {
  const { scene, stage } = mount(structuredClone(demoFarm), true)
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  const { placed, at } = potOnScreen(scene, stage, 102)
  const beside = { x: placed.at.x + 1, y: placed.at.y }
  scene['walker'].stand(beside, FACING.right)
  scene.tick(1 / 30)

  scene.tap(...at)
  run(scene, 1)
  expect(opened).not.toHaveBeenCalled()
  expect(scene['walker'].heading).toBe(directionTo(scene['walker'].tile, placed.at))

  scene.tap(...at)
  expect(opened).toHaveBeenCalledExactlyOnceWith(102)
})

test('arranging, a tap on the indoor pot he faces opens nothing', () => {
  const { scene, stage } = mount()
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  run(scene, 1)
  const { at } = potOnScreen(scene, stage, 102)
  scene.tap(...at)
  run(scene, 6)

  scene.setArranging(true)
  scene.tap(...at)

  expect(opened).not.toHaveBeenCalled()
})

test('while arranging furniture the key does nothing', () => {
  const { scene } = mount(structuredClone(demoFarm), true)
  const leave = vi.fn()
  offs.push(bridge.on('leave-building', leave))
  scene['walker'].turn('down')
  scene.tick(1 / 30)

  scene.setArranging(true)
  scene.act()
  run(scene, 1)

  expect(leave).not.toHaveBeenCalled()
})

function start(state: Partial<Parameters<typeof startInterior>[4]> = {}) {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  const canvas = document.createElement('canvas')
  canvas.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600)
  canvas.setPointerCapture = () => {}
  const stage = fakeStage()
  let tick = (_dt: number) => {}
  stage.onTick = (each) => {
    tick = each
    return () => {}
  }
  const theatre = { canvas, stage: () => stage, dispose() {} }
  const where = { latitude: 40, longitude: -100 }
  offs.push(startInterior(theatre, 'cottage', structuredClone(demoFarm), where, { furnishing: null, arranging: false, season: SUMMER, ...state }))
  return {
    stage,
    finger: (type: string, [clientX, clientY]: readonly [number, number], pointerId = 1) =>
      canvas.dispatchEvent(new PointerEvent(type, { clientX, clientY, pointerId, button: 0, pointerType: 'touch' })),
    run(seconds: number) {
      for (let t = 0; t < seconds; t += 1 / 30) tick(1 / 30)
    },
  }
}

const dropsHeard = () => {
  const drops = vi.fn()
  offs.push(bridge.on('furnish-drop', drops))
  return drops
}

test('indoors a walk key is let go by the key it is, whatever character its release reports', () => {
  const { stage, run } = start()
  run(1)
  const from = hero(stage)?.z ?? 0

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', cancelable: true }))
  run(0.2)
  window.dispatchEvent(new KeyboardEvent('keyup', { key: '∑', code: 'KeyW' }))
  run(2)

  expect(hero(stage)?.z).toBeCloseTo(from - 1)
})

test('indoors a walk key held as the window loses focus is let go, and its release elsewhere is never waited for', () => {
  const { stage, run } = start()
  run(1)
  const from = hero(stage)?.z ?? 0

  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'w', code: 'KeyW', cancelable: true }))
  run(0.2)
  window.dispatchEvent(new Event('blur'))
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', code: 'ArrowUp', cancelable: true }))
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp', code: 'ArrowUp' }))
  run(2)

  expect(hero(stage)?.z).toBeCloseTo(from - 1)
})

test('arranging, another finger lifting does not put the dragged piece down, and the finger that picked it up does', () => {
  const { stage, finger, run } = start({ arranging: true })
  const drops = dropsHeard()
  run(1)
  finger('pointerdown', screenOf(stage, 2.5, 0.4, 3.5))
  finger('pointermove', screenOf(stage, 5.5, 0, 2.5))

  finger('pointerup', [700, 500], 2)
  expect(drops).not.toHaveBeenCalled()

  finger('pointerup', screenOf(stage, 5.5, 0, 2.5))
  expect(drops).toHaveBeenCalledExactlyOnceWith({ id: 1, at: { x: 5, y: 2, turns: 1 } })
})

test('arranging, a second finger touching the room does not take the dragged piece from the first', () => {
  const { stage, finger, run } = start({ arranging: true })
  const drops = dropsHeard()
  run(1)
  finger('pointerdown', screenOf(stage, 2.5, 0.4, 3.5))
  finger('pointermove', screenOf(stage, 6.5, 0, 2.5))

  finger('pointerdown', [700, 500], 2)
  finger('pointermove', [690, 480], 2)
  finger('pointerup', [690, 480], 2)
  finger('pointermove', screenOf(stage, 5.5, 0, 2.5))
  finger('pointerup', screenOf(stage, 5.5, 0, 2.5))

  expect(drops).toHaveBeenCalledExactlyOnceWith({ id: 1, at: { x: 5, y: 2, turns: 1 } })
})

test('a cancelled touch ends the drag of a preview, and its later moves no longer carry it', () => {
  const { stage, finger, run } = start({ furnishing: { id: 4, turns: 1, at: null } })
  const aims = vi.fn()
  offs.push(bridge.on('furnish-aim', aims))
  run(1)
  finger('pointerdown', screenOf(stage, 4.5, 0, 3))
  finger('pointerup', screenOf(stage, 4.5, 0, 3))
  finger('pointerdown', screenOf(stage, 4.5, 0, 3))
  finger('pointermove', screenOf(stage, 5.5, 0, 3))
  expect(aims).toHaveBeenLastCalledWith({ at: { x: 5, y: 2, turns: 1 }, fits: true })

  finger('pointercancel', screenOf(stage, 5.5, 0, 3))
  finger('pointermove', screenOf(stage, 4.5, 0, 3))

  expect(aims).toHaveBeenLastCalledWith({ at: { x: 5, y: 2, turns: 1 }, fits: true })
})

test.each(['pointercancel', 'lostpointercapture'])(
  'arranging, a drag ended by %s puts the piece back unsaved, and the next finger can pick it up again',
  (ending) => {
    const { stage, finger, run } = start({ arranging: true })
    const drops = dropsHeard()
    run(1)
    finger('pointerdown', screenOf(stage, 2.5, 0.4, 3.5))
    finger('pointermove', screenOf(stage, 5.5, 0, 2.5))

    finger(ending, screenOf(stage, 5.5, 0, 2.5))
    finger('pointermove', screenOf(stage, 6.5, 0, 2.5))
    run(2)
    expect(drops).not.toHaveBeenCalled()

    finger('pointerdown', screenOf(stage, 2.5, 0.4, 3.5), 2)
    finger('pointermove', screenOf(stage, 5.5, 0, 2.5), 2)
    finger('pointerup', screenOf(stage, 5.5, 0, 2.5), 2)
    expect(drops).toHaveBeenCalledExactlyOnceWith({ id: 1, at: { x: 5, y: 2, turns: 1 } })
  },
)

test('on a touch screen, a tap on an indoor pot walks him to it and the next tap opens its sheet', () => {
  const { stage, finger, run } = start()
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  run(1)
  stage.scene.updateMatrixWorld()
  const pot = screenOf(stage, 1.5, 0.15, 5.5)
  const tap = () => {
    finger('pointerdown', pot)
    finger('pointerup', pot)
  }

  tap()
  run(6)
  expect(opened).not.toHaveBeenCalled()

  tap()
  expect(opened).toHaveBeenCalledExactlyOnceWith(102)
})

test('arranging, a piece dragged and let go over an indoor pot he faces opens nothing', () => {
  const { stage, finger, run } = start()
  const opened = vi.fn()
  offs.push(bridge.on('open-pot', opened))
  run(1)
  stage.scene.updateMatrixWorld()
  const pot = screenOf(stage, 1.5, 0.15, 5.5)
  finger('pointerdown', pot)
  finger('pointerup', pot)
  run(6)

  bridge.emit('set-arranging', true)
  const drops = dropsHeard()
  finger('pointerdown', screenOf(stage, 2.5, 0.4, 3.5))
  finger('pointermove', pot)
  finger('pointerup', pot)

  expect(drops).toHaveBeenCalledOnce()
  expect(opened).not.toHaveBeenCalled()
})
