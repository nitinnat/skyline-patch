import * as THREE from 'three'
import { afterEach, expect, test, vi } from 'vitest'
import type { FarmOut } from '../api/types'
import { bridge } from '../farm/bridge'
import { demoFarm, demoWeatherNow } from '../test/handlers'
import type { Stage } from '../world'
import { InteriorScene } from './InteriorScene'
import type { InteriorKey } from './plan'
import { INTERIORS } from './registry'
import { SHADOW_ONLY } from './shell'
import { isShared } from '../farm/farmModels'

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
  const scene = new InteriorScene(stage, canvas, INTERIORS[building], farm, 'summer')
  scenes.push(scene)
  return { scene, stage }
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

test('the camera frames the whole floor on a wide screen and follows him across it on a narrow one', () => {
  const { scene } = mount(structuredClone(demoFarm), false, [1440, 900])

  expect(scene.framing(1).focus.x).toBeCloseTo(scene.framing(12).focus.x)

  scene.setInset({ left: 0, right: 1000, top: 0, bottom: 0 })
  expect(scene.framing(12).focus.x).toBeGreaterThan(scene.framing(1).focus.x + 3)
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
  expect(potAt(stage, 102)).toEqual(new THREE.Vector3(0.5, 0.05, 3.5))
  expect(potAt(stage, 103)).toEqual(new THREE.Vector3(14 - 0.24, 1.1, 2.5))
})

test('indoor pots added from the farm appear in their room and take their tile of floor', () => {
  const farm = structuredClone(demoFarm)
  const { scene, stage } = mount({ ...farm, indoor_pots: [] })
  expect(potAt(stage, 101)).toBeUndefined()

  scene.setFarm(farm)

  expect(potAt(stage, 101)).toBeDefined()
  run(scene, 1)
  scene.tap(...onScreen(stage, 0.5, 2.5))
  run(scene, 3)
  const { x, z } = hero(stage) ?? new THREE.Vector3()
  expect([Math.floor(x), Math.floor(z)]).not.toEqual([0, 2])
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

test('while placing, a press-and-drag moves the preview with the finger', () => {
  const { scene, stage } = mount()
  const aims = vi.fn()
  offs.push(bridge.on('furnish-aim', aims))
  run(scene, 1)
  scene.setFurnishMode({ id: 4, turns: 1, at: null })

  expect(scene.grab(...screenOf(stage, 4.5, 0, 3))).toBe(true)
  scene.drag(...screenOf(stage, 5.5, 0, 3))
  scene.drop()

  expect(aims).toHaveBeenLastCalledWith({ at: { x: 5, y: 2, turns: 1 }, fits: true })
})

test('arranging, a piece dragged to free floor asks to be saved there, and one let go where it stood goes back', () => {
  const { scene, stage } = mount()
  const drops = vi.fn()
  offs.push(bridge.on('furnish-drop', drops))
  run(scene, 1)
  scene.setArranging(true)

  expect(scene.grab(...screenOf(stage, 2.5, 0.4, 3.5))).toBe(true)
  scene.drag(...screenOf(stage, 5.5, 0, 2.5))
  scene.drop()
  expect(drops).toHaveBeenCalledExactlyOnceWith({ id: 1, at: { x: 5, y: 2, turns: 1 } })

  scene.setFarm({ ...structuredClone(demoFarm), furniture: demoFarm.furniture.map((f) => (f.id === 1 ? { ...f, x: 5, y: 2 } : f)) })
  run(scene, 1)
  expect(scene.grab(...screenOf(stage, 5.5, 0.4, 2.5))).toBe(true)
  scene.drag(...screenOf(stage, 6.5, 0, 2.5))
  scene.drag(...screenOf(stage, 5.5, 0, 2.5))
  scene.drop()
  run(scene, 2)
  expect(drops).toHaveBeenCalledOnce()
  expect(scene.grab(...screenOf(stage, 5.5, 0.4, 2.5))).toBe(true)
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
