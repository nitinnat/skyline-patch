import * as THREE from 'three'
import { expect, test, vi } from 'vitest'
import { demoFarm } from '../test/handlers'
import type { FarmPot } from '../api/types'
import { FarmCamera, spanning } from './farmCamera'
import { SEEN_THROUGH } from '../world/heroBody'
import { heightOf, inFront, Sightline, sinkMarkers } from './sightline'

// The owner's west yard: brinjal, chilli, okra and banana pepper in one north-south column under bells and fleece, the
// capsicum under fleece beside the okra. The fleece stands taller than the bells.
const EAST = { x: 5, y: 9, w: 10, h: 3 }
const WEST = { x: 21, y: 9, w: 9, h: 9 }
const ROW = [
  { name: 'brinjal', x: 24, y: 10, w: 1, h: 1, tall: 1.1 },
  { name: 'chilli', x: 24, y: 11, w: 1, h: 1, tall: 1.1 },
  { name: 'okra', x: 24, y: 12, w: 1, h: 1, tall: 1.5 },
  { name: 'banana pepper', x: 24, y: 13, w: 1, h: 1, tall: 1.1 },
  { name: 'capsicum', x: 25, y: 12, w: 1, h: 1, tall: 1.5 },
]
const PHONE = { left: 0, top: 0, width: 390, height: 844 }
const LAPTOP = { left: 0, top: 0, width: 1280, height: 800 }
const HUD = { phone: { left: 0, right: 0, top: 170, bottom: 524 }, laptop: { left: 380, right: 420, top: 64, bottom: 84 } }

const pot = (name: string) => ROW.find((one) => one.name === name) ?? ROW[0]

// The camera as a pot sheet opened from Today leaves it.
function sheetOpen(name: string, view = PHONE, inset = HUD.phone) {
  const cam = new FarmCamera(() => view)
  cam.setMap(42, 30, [EAST, WEST])
  cam.focus = { x: 21, z: 16 }
  cam.distance = 25
  cam.setInset(inset, false)
  cam.lookAt([spanning([EAST, WEST])], true)
  const chosen = pot(name)
  cam.noteSheet(chosen, chosen.tall)
  for (let t = 0; t < 3; t += 1 / 60) cam.step(1 / 60, { frozen: false, hero: { x: 20, z: 20 } })
  return cam
}

const names = (cam: FarmCamera, name: string) => inFront(pot(name), ROW, cam).map((one) => one.name)

test.each([
  ['phone', PHONE, HUD.phone],
  ['laptop', LAPTOP, HUD.laptop],
] as const)('on a %s, the okra in front of the chilli stands between it and the camera, and nothing beside or behind it', (_, view, inset) => {
  const shown = names(sheetOpen('chilli', view, inset), 'chilli')

  expect(shown).toContain('okra')
  expect(shown).not.toContain('brinjal')
  expect(shown).not.toContain('capsicum')
  expect(shown).not.toContain('chilli')
})

test('the banana pepper stands in front of the okra, the capsicum beside it does not', () => {
  const shown = names(sheetOpen('okra'), 'okra')

  expect(shown).toEqual(['banana pepper'])
})

test('nothing stands in front of the banana pepper at the front of the column', () => {
  expect(names(sheetOpen('banana pepper'), 'banana pepper')).toEqual([])
})

const farmPot = (id: number, { x, y }: (typeof ROW)[number]): FarmPot => ({ ...demoFarm.pots[0], id, tile_x: x, tile_y: y, w: 1, h: 1 })

function model({ tall }: (typeof ROW)[number], material: THREE.Material) {
  const group = new THREE.Group()
  group.add(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, tall).translate(0, tall / 2, 0), material))
  return group
}

test('while the chilli\'s sheet is open the pots in front of it are drawn see-through, and closing gives them back their own look', () => {
  const shared = new THREE.MeshStandardMaterial()
  const pots = ROW.map((one, id) => farmPot(id, one))
  const models = new Map(ROW.map((one, id) => [id, model(one, shared)]))
  const look = (name: string) => {
    const mesh = models.get(ROW.indexOf(pot(name)))?.children[0]
    return mesh instanceof THREE.Mesh && mesh.material instanceof THREE.Material ? mesh.material : null
  }
  const sightline = new Sightline()
  const cam = sheetOpen('chilli')

  sightline.tick(ROW.indexOf(pot('chilli')), pots, models, cam)

  expect(look('okra')?.transparent).toBe(true)
  expect(look('okra')?.opacity).toBeLessThan(0.5)
  expect(look('okra')?.depthWrite, 'so the chilli\'s bell, drawn after it, shows whole behind it').toBe(false)
  for (const name of ['chilli', 'brinjal', 'capsicum']) expect(look(name)).toBe(shared)
  const faded = look('okra')

  sightline.tick(null, pots, models, cam)

  expect(look('okra')).toBe(shared)
  expect(shared.transparent).toBe(false)
  expect(shared.opacity).toBe(1)
  expect(shared.depthWrite).toBe(true)
  expect(faded).not.toBe(shared)
})

test('a pot stands as tall as its plant and cover, its quest marker floating above left out', () => {
  const okra = model(pot('okra'), new THREE.MeshStandardMaterial())
  const marker = new THREE.Mesh(new THREE.SphereGeometry(0.2).translate(0, 3, 0))
  okra.add(marker)
  okra.userData.marker = marker

  expect(heightOf(okra)).toBeCloseTo(1.5)
})

test('the quest marker of a pot the gardener stands behind sinks out of sight, and rises again when he walks on', () => {
  const pots = ROW.map((one, id) => farmPot(id, one))
  const models = new Map(ROW.map((one, id) => [id, model(one, new THREE.MeshStandardMaterial())]))
  for (const group of models.values()) group.userData.marker = group.add(new THREE.Group()).children.at(-1)
  const marker = (name: string) => models.get(ROW.indexOf(pot(name)))?.userData.marker
  const cam = sheetOpen('okra')
  const settle = (hero: THREE.Vector3) => {
    for (let t = 0; t < 1; t += 1 / 60) sinkMarkers(hero, pots, models, cam, 1 / 60)
  }

  expect(sinkMarkers(new THREE.Vector3(24.5, 0, 11.8), pots, models, cam, 0), 'the okra stands in front of him').toBe(true)
  settle(new THREE.Vector3(24.5, 0, 11.8))

  expect(marker('okra')?.visible).toBe(false)
  for (const name of ['brinjal', 'capsicum']) expect(marker(name)?.scale.x).toBe(1)
  expect([models.get(ROW.indexOf(pot('okra')))?.renderOrder, marker('okra')?.renderOrder], 'drawn before his see-through twin').toEqual([
    SEEN_THROUGH,
    SEEN_THROUGH,
  ])
  expect(models.get(ROW.indexOf(pot('capsicum')))?.renderOrder).toBe(0)

  expect(sinkMarkers(new THREE.Vector3(10, 0, 20), pots, models, cam, 0)).toBe(false)
  settle(new THREE.Vector3(10, 0, 20))

  expect(marker('okra')?.visible).toBe(true)
  expect(marker('okra')?.scale.x).toBeCloseTo(1)
  expect([models.get(ROW.indexOf(pot('okra')))?.renderOrder, marker('okra')?.renderOrder]).toEqual([0, 0])
})

test('each frame only the pots near the gardener are measured, however big the garden', () => {
  const pots = ROW.map((one, id) => farmPot(id, one))
  const models = new Map(ROW.map((one, id) => [id, model(one, new THREE.MeshStandardMaterial())]))
  const cam = sheetOpen('okra')
  const measured = vi.spyOn(THREE.Box3.prototype, 'setFromObject')

  sinkMarkers(new THREE.Vector3(10, 0, 20), pots, models, cam, 1 / 60)
  expect(measured).not.toHaveBeenCalled()

  sinkMarkers(new THREE.Vector3(24.5, 0, 11.8), pots, models, cam, 1 / 60)
  expect(measured.mock.calls.length).toBeGreaterThan(0)
  measured.mockRestore()
})
