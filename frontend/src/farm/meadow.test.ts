import * as THREE from 'three'
import { assert, expect, test } from 'vitest'
import type { FarmOut } from '../api/types'
import { demoFarm } from '../test/handlers'
import { freeForDecoration } from './grid'
import { lightTone, worldLook } from '../world/palette'
import { only } from '../world/season'
import { planFarm } from './farmPlan'
import { buildMeadow, grassAt, meadowGround, meadowPlan, overgrowthPlan } from './meadow'
import { buildDecal } from './wildLand'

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

test('a mild winter lawn reads olive to green in full sun, never an ochre sheet', () => {
  const winter = worldLook(only('winter'))
  const { day, noon } = lightTone(only('winter'))
  const light = new THREE.Color(day.sun)
    .multiplyScalar(day.power * Math.sin(THREE.MathUtils.degToRad(noon)))
    .add(new THREE.Color(day.sky).multiplyScalar(day.hemi))
  const colour = new THREE.Color()
  const hsl = { h: 0, s: 0, l: 0 }
  const hues = Array.from({ length: 160 * 160 }, (_, n) =>
    grassAt((n % 160) / 2, Math.floor(n / 160) / 2, winter.grass, colour).multiply(light).getHSL(hsl, THREE.SRGBColorSpace).h * 360,
  )

  expect(Math.min(...hues)).toBeGreaterThan(50)
  expect(Math.max(...hues)).toBeLessThan(95)
})

test('the lawn and the land for sale both carry the grass-scale detail, one texture for the page', () => {
  const winter = worldLook(only('winter'))
  const [wild] = planFarm(demoFarm).wilds
  assert(wild, 'the demo farm has no land for sale')
  const compiled = (mesh: THREE.Mesh) => {
    const [material] = [mesh.material].flat()
    const shader = Object.assign(Object.create(null), {
      uniforms: {},
      vertexShader: THREE.ShaderLib.standard.vertexShader,
      fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    })
    material.onBeforeCompile(shader, Object.create(THREE.WebGLRenderer.prototype))
    return shader
  }
  const ground = compiled(meadowGround(40, 30, [{ x: 0, y: 0 }], demoFarm.layout.rows, winter))
  const decal = compiled(buildDecal(wild, winter))
  const detail = ground.uniforms.uGrassDetail?.value

  expect(detail).toBeInstanceOf(THREE.DataTexture)
  expect(detail.wrapS).toBe(THREE.RepeatWrapping)
  expect(decal.uniforms.uGrassDetail?.value).toBe(detail)
  for (const { fragmentShader } of [ground, decal]) expect(fragmentShader).toContain('texture2D(uGrassDetail')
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

test('land for sale grows a wild meadow: tall grass everywhere, flowers in drifts of one kind and a few shrubs', () => {
  const tiles = Array.from({ length: 24 * 10 }, (_, i) => ({ x: 40 + (i % 24), y: 2 + Math.floor(i / 24) }))
  const details = overgrowthPlan(tiles)
  const count = (kind: string) => details.filter((detail) => detail.kind === kind).length
  const flowers = details.filter(({ kind }) => ['daisy', 'buttercup', 'bluebell'].includes(kind))
  const tileKinds = new Map<string, Set<string>>()
  for (const flower of flowers) {
    const at = key(tileOf(flower))
    tileKinds.set(at, (tileKinds.get(at) ?? new Set()).add(flower.kind))
  }

  expect(new Set(details.map(({ kind }) => kind))).toEqual(new Set(['tall', 'shrub', 'daisy', 'buttercup', 'bluebell']))
  expect(count('tall')).toBe(tiles.length * 3)
  expect(count('shrub')).toBeGreaterThan(0)
  expect(count('shrub')).toBeLessThan(tiles.length * 0.1)
  expect(flowers.length).toBeGreaterThan(tiles.length * 0.5)
  expect([...tileKinds.values()].every((kinds) => kinds.size === 1)).toBe(true)
  expect(overgrowthPlan(structuredClone(tiles))).toEqual(details)
})

test('the wild meadow takes its own colours, not the lawn\'s, and winter buries the lawn tufts', () => {
  const tiles = Array.from({ length: 100 }, (_, i) => ({ x: i % 10, y: Math.floor(i / 10) }))
  // Each blade of tall grass: its colour, and the colour the lawn would have on the same spot.
  const blades = (look: ReturnType<typeof worldLook>) => {
    const meadow = buildMeadow(overgrowthPlan(tiles), look, 1)
    const tall = meadow.meshes.find(({ name }) => name === 'meadow-tall')
    assert(tall, 'the overgrowth draws no tall grass')
    const matrix = new THREE.Matrix4()
    const found = Array.from({ length: tall.count }, (_, i) => {
      const colour = new THREE.Color()
      tall.getColorAt(i, colour)
      tall.getMatrixAt(i, matrix)
      const { x, z } = new THREE.Vector3().setFromMatrixPosition(matrix)
      return { colour, lawn: grassAt(x, z, look.grass, new THREE.Color()) }
    })
    meadow.dispose()
    return found
  }
  const apart = (a: THREE.Color, b: THREE.Color) => Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b)
  const height = (look: ReturnType<typeof worldLook>) => {
    const meadow = buildMeadow(meadowPlan(demoFarm), look)
    const matrix = new THREE.Matrix4()
    meadow.meshes[0].getMatrixAt(0, matrix)
    meadow.dispose()
    return new THREE.Vector3().setFromMatrixScale(matrix).y
  }

  const grown = blades(summer)
  expect(grown).toHaveLength(tiles.length * 3)
  expect(grown.filter(({ colour, lawn }) => apart(colour, lawn) < 0.02)).toEqual([])
  const straw = blades(worldLook(only('winter')))
  expect(straw.filter(({ colour }) => colour.r <= colour.g * 0.95)).toEqual([])
  expect(height(worldLook(only('winter')))).toBeLessThan(height(summer) * 0.6)
})

test('through winter some of the lawn tufts wither to straw and russet, and through summer none do', () => {
  const details = meadowPlan(demoFarm)
  const hues = (look: ReturnType<typeof worldLook>) => {
    const meadow = buildMeadow(details, look, 1)
    const tufts = meadow.meshes.find(({ name }) => name === 'meadow-tuft')
    assert(tufts, 'the meadow draws no tufts')
    const found = Array.from({ length: tufts.count }, (_, i) => {
      const colour = new THREE.Color()
      tufts.getColorAt(i, colour)
      return colour.getHSL({ h: 0, s: 0, l: 0 }).h * 360
    })
    meadow.dispose()
    return found
  }
  const winter = hues(worldLook(only('winter')))
  const warm = winter.filter((hue) => hue < 50)

  expect(hues(summer).filter((hue) => hue < 50)).toEqual([])
  expect(warm.length).toBeGreaterThan(winter.length * 0.3)
  expect(warm.filter((hue) => hue < 32).length).toBeGreaterThan(0)
  expect(warm.length).toBeLessThan(winter.length * 0.65)
})
