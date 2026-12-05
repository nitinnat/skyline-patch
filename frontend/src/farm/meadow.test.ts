import * as THREE from 'three'
import { expect, test } from 'vitest'
import type { FarmOut } from '../api/types'
import { demoFarm } from '../test/handlers'
import { freeForDecoration } from './grid'
import { worldLook } from '../world/palette'
import { only } from '../world/season'
import { buildMeadow, grassAt, meadowGround, meadowPlan } from './meadow'

const summer = worldLook(only('summer'))

const tileOf = ({ x, z }: { x: number; z: number }) => ({ x: Math.floor(x), y: Math.floor(z) })
const key = ({ x, y }: { x: number; y: number }) => `${x},${y}`

test('the same farm grows the same meadow', () => {
  expect(meadowPlan(structuredClone(demoFarm))).toEqual(meadowPlan(demoFarm))
})

test('detail grows only on free grass, never on paths, yards, pots, decorations or trees', () => {
  const details = meadowPlan(demoFarm)

  expect(details.length).toBeGreaterThan(500)
  expect(details.filter((detail) => !freeForDecoration(demoFarm, tileOf(detail)))).toEqual([])
  expect(new Set(details.map(({ kind }) => kind))).toEqual(new Set(['tuft', 'clover', 'pebble', 'daisy', 'buttercup', 'bluebell']))
})

test('placing a decoration clears its tile and putting it away brings the same detail back', () => {
  const at = { x: 20, y: 22 }
  const placed: FarmOut = {
    ...demoFarm,
    decorations: demoFarm.decorations.map((decoration, i) => (i === 0 ? { ...decoration, ...at } : decoration)),
  }
  const stored: FarmOut = {
    ...demoFarm,
    decorations: demoFarm.decorations.map((decoration, i) => (i === 0 ? { ...decoration, x: null, y: null } : decoration)),
  }
  const on = (farm: FarmOut) => meadowPlan(farm).filter((detail) => key(tileOf(detail)) === key(at))

  expect(on(stored).length).toBeGreaterThan(0)
  expect(on(placed)).toEqual([])
  expect(on(structuredClone(stored))).toEqual(on(stored))
})

test('grass beside paths and yards is sparser than open meadow toward the edges', () => {
  const { rows } = demoFarm.layout
  const details = meadowPlan(demoFarm)
  const beside = (x: number, y: number) =>
    [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => !'gt'.includes(rows[y + dy]?.[x + dx] ?? 't')))
  const tufts = details.filter(({ kind }) => kind === 'tuft').map(tileOf)
  const perTile = (near: boolean) => {
    const tiles = rows.flatMap((row, y) =>
      [...row].flatMap((tile, x) => (tile === 'g' && beside(x, y) === near ? [key({ x, y })] : [])),
    )
    const set = new Set(tiles)
    return tufts.filter((tile) => set.has(key(tile))).length / tiles.length
  }

  expect(perTile(true)).toBeLessThan(perTile(false) * 0.5)
})

test('the grass colour drifts over several tiles rather than changing tile by tile', () => {
  const colour = new THREE.Color()
  const steps: number[] = []
  for (let x = 2; x < 38; x++) {
    const a = grassAt(x, 20, summer.grass, colour).getHSL({ h: 0, s: 0, l: 0 }).l
    const b = grassAt(x + 1, 20, summer.grass, colour).getHSL({ h: 0, s: 0, l: 0 }).l
    steps.push(Math.abs(a - b))
  }
  const lights = Array.from({ length: 36 }, (_, x) => grassAt(x + 2, 20, summer.grass, colour).getHSL({ h: 0, s: 0, l: 0 }).l)

  const range = Math.max(...lights) - Math.min(...lights)

  expect(range).toBeGreaterThan(0.06)
  expect(Math.max(...steps)).toBeLessThan(range / 3)
})

test('the ground is one mesh over the grass tiles and the detail is one instanced mesh per kind', () => {
  const ground = meadowGround(40, 30, [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
  ], demoFarm.layout.rows, summer)
  const meadow = buildMeadow(meadowPlan(demoFarm), summer)
  const meshes = meadow.group.children.filter((child) => child instanceof THREE.InstancedMesh)

  expect(ground.geometry.index?.count).toBe(12)
  expect(meshes).toHaveLength(6)
  expect(meshes.every((mesh) => !mesh.castShadow)).toBe(true)
  meadow.dispose()
  ground.geometry.dispose()
})

test('winter keeps only a few flower drifts, whole drifts at a time, and summer keeps every one', () => {
  const details = meadowPlan(demoFarm)
  const flowers = (look: ReturnType<typeof worldLook>) => {
    const meadow = buildMeadow(details, look)
    const counts = meadow.group.children.flatMap((child) => (child instanceof THREE.InstancedMesh ? [child.count] : []))
    meadow.dispose()
    return counts
  }
  const all = details.filter(({ kind }) => ['daisy', 'buttercup', 'bluebell'].includes(kind)).length
  const [tufts, , , ...summer] = flowers(worldLook(only('summer')))
  const [winterTufts, , , ...winter] = flowers(worldLook(only('winter')))

  expect(summer.reduce((a, b) => a + b)).toBe(all)
  expect(winter.reduce((a, b) => a + b)).toBeLessThan(all * 0.15)
  expect(winterTufts).toBe(tufts)
})
