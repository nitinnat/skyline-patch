import { expect, test } from 'vitest'
import * as THREE from 'three'
import { COTTAGE } from './cottage'
import { entrance, extent, floorTiles, freeFloor, interiorGround, interiorPath, key, reachable, roomAt, standOn, tapTarget, WALL_CLEAR } from './plan'
import { INTERIORS } from './registry'
import { createFinishes } from './shell'

const none = new Set<string>()
const at = (x: number, y: number) => ({ x, y })

test('the cottage is a living room and a kitchen side by side, with its front door in the living room south wall', () => {
  expect(extent(COTTAGE)).toEqual({ width: 14, depth: 6 })
  expect(floorTiles(COTTAGE)).toHaveLength(14 * 6)
  expect(roomAt(COTTAGE, at(3, 3))?.key).toBe('living')
  expect(roomAt(COTTAGE, at(10, 3))?.key).toBe('kitchen')
  expect(entrance(COTTAGE)).toEqual({ inside: at(3, 5), outside: at(3, 6), facing: 'up' })
})

test('the wall between the rooms is crossed only through the arch', () => {
  const path = interiorPath(COTTAGE, none, at(7, 0), at(8, 0))

  expect(path?.length).toBeGreaterThan(1)
  expect(path?.some(({ x, y }) => x === 8 && (y === 2 || y === 3))).toBe(true)
  expect(interiorPath(COTTAGE, none, at(7, 2), at(8, 2))).toEqual([at(8, 2)])
})

test('a path from one room to the other goes round the dividing wall through the arch, never through it', () => {
  for (const [from, to] of [
    [at(7, 0), at(8, 5)],
    [at(6, 5), at(9, 0)],
    [at(3, 5), at(13, 1)],
  ]) {
    const path = interiorPath(COTTAGE, none, from, to) ?? []
    const steps = [from, ...path]

    expect(path.at(-1)).toEqual(to)
    steps.slice(1).forEach((step, k) => {
      const crosses = (steps[k].x < 8) !== (step.x < 8)
      if (crosses) expect([2, 3]).toContain(step.y)
    })
  }
})

test('he stands off every wall beside his tile, and in the middle of open floor and doorways', () => {
  expect(standOn(COTTAGE, at(4, 3))).toEqual({ x: 4.5, z: 3.5 })
  expect(standOn(COTTAGE, at(7, 1))).toEqual({ x: 7.5 - WALL_CLEAR, z: 1.5 })
  expect(standOn(COTTAGE, at(8, 0))).toEqual({ x: 8.5 + WALL_CLEAR, z: 0.5 + WALL_CLEAR })
  expect(standOn(COTTAGE, at(7, 2))).toEqual({ x: 7.5, z: 2.5 })
  expect(standOn(COTTAGE, at(3, 5))).toEqual({ x: 3.5, z: 5.5 })
  expect(standOn(COTTAGE, at(4, 5))).toEqual({ x: 4.5, z: 5.5 - WALL_CLEAR })
  expect(standOn(COTTAGE, entrance(COTTAGE).outside)).toEqual({ x: 3.5, z: 6.5 })
})

test('the doorstep outside is reached only through the front door, never through a wall', () => {
  const { outside } = entrance(COTTAGE)

  expect(interiorPath(COTTAGE, none, at(3, 5), outside)).toEqual([outside])
  expect(interiorPath(COTTAGE, none, at(5, 5), at(5, 6))).toBeNull()
  expect(interiorPath(COTTAGE, none, at(0, 3), at(-1, 3))).toBeNull()
})

test('stepping out onto the doorstep says to leave; anywhere else inside says nothing', () => {
  const ground = interiorGround(COTTAGE, none)

  expect(ground.arrival(at(3, 6), undefined, [])).toEqual({ next: null, interaction: { kind: 'leave' } })
  expect(ground.arrival(at(3, 5), 'down', [])).toEqual({ next: at(3, 6), interaction: null })
  expect(ground.arrival(at(4, 5), 'down', [])).toEqual({ next: null, interaction: null })
  expect(ground.arrival(at(3, 5), undefined, [])).toEqual({ next: null, interaction: null })
  expect(ground.door(at(3, 6))).toEqual({ bell: false })
})

test('blocked floor is walked round', () => {
  const blocked = new Set(['3,4', '2,4', '4,4'])

  const path = interiorPath(COTTAGE, blocked, at(3, 5), at(3, 3))

  expect(path).not.toBeNull()
  expect(path?.some(({ x, y }) => blocked.has(`${x},${y}`))).toBe(false)
})

test('free floor for furniture and pots keeps clear of doorways, the arch, the stairs corner and what is taken', () => {
  const free = freeFloor(COTTAGE, new Set(['10,4']))
  const has = (x: number, y: number) => free.some((tile) => tile.x === x && tile.y === y)

  expect(has(5, 3)).toBe(true)
  expect(has(3, 5)).toBe(false)
  expect(has(7, 2)).toBe(false)
  expect(has(8, 3)).toBe(false)
  expect(has(0, 0)).toBe(false)
  expect(has(1, 0)).toBe(false)
  expect(has(10, 4)).toBe(false)
})

test('a tap walks to the floor tapped, the open floor next to a blocked tap, or the doorstep', () => {
  const blocked = new Set(['10,0'])

  expect(tapTarget(COTTAGE, blocked, at(5, 2))).toEqual(at(5, 2))
  expect(tapTarget(COTTAGE, blocked, at(10, 0))).toEqual(at(9, 0))
  expect(tapTarget(COTTAGE, blocked, at(3, 6))).toEqual(at(3, 6))
  expect(tapTarget(COTTAGE, blocked, at(5, -1))).toEqual(at(5, 0))
  expect(tapTarget(COTTAGE, blocked, at(30, 30))).toBeNull()
})

const glows = {
  shade: new THREE.MeshStandardMaterial(),
  ember: new THREE.MeshStandardMaterial(),
  flame: new THREE.MeshBasicMaterial(),
}

test.each(['shed', 'shop'] as const)('every station in the %s stands on open floor he can walk to, before what it is for', (building) => {
  const { plan, furnish } = INTERIORS[building]
  const { blocked, stations } = furnish(0, createFinishes(), glows, [])
  const taken = new Set(blocked.map(key))
  const open = reachable(plan, taken, entrance(plan).inside)

  expect(stations.length).toBeGreaterThan(0)
  for (const { at, by } of stations) {
    expect(open.has(key(at))).toBe(true)
    expect(by.every((tile) => taken.has(key(tile)))).toBe(true)
  }
})

test('in the shed, coming to rest before the workbench opens the shed, and a tap on the bench walks to it', () => {
  const { plan, furnish } = INTERIORS.shed
  const { blocked, stations } = furnish(0, createFinishes(), glows, [])
  const taken = new Set(blocked.map(key))
  const ground = interiorGround(plan, taken, stations)

  expect(entrance(plan)).toEqual({ inside: at(4, 4), outside: at(4, 5), facing: 'up' })
  expect(ground.arrival(at(4, 1), 'up', [])).toEqual({ next: null, interaction: { kind: 'shed' } })
  expect(ground.arrival(at(4, 2), undefined, [])).toEqual({ next: null, interaction: null })
  expect(ground.arrival(at(4, 5), undefined, [])).toEqual({ next: null, interaction: { kind: 'leave' } })
  expect(tapTarget(plan, taken, at(2, 0), stations)).toEqual(at(4, 1))
  expect(tapTarget(plan, taken, at(3, 2), stations)).toEqual(at(3, 2))
})
