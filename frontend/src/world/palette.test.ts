import * as THREE from 'three'
import { expect, test } from 'vitest'
import { lightTone, SUMMER_LIGHT, treeLook, worldLook } from './palette'
import { only, seasonOn } from './season'

const hex = (colors: THREE.Color[]) => colors.map((color) => color.getHex())

test('summer is the base look: lush grass, a golden wild meadow and warm decking', () => {
  const look = worldLook(only('summer'))
  expect(hex(look.grass)).toEqual([0x5f9e45, 0x72ad50, 0x8bbd5a])
  expect(hex(look.wild)).toEqual([0x86a548, 0xa8bf5a, 0xcfcf74])
  expect(look.worn.getHex()).toBe(0xb7b77a)
  expect(hex(look.ground.path)).toEqual([0xdcbc86, 0xe2c38f])
  expect(hex(look.deck)).toEqual([0xc29462, 0xd8ab78])
  expect(hex(look.ground.soil)).toEqual([0x6b4a32, 0x725037])
  expect([look.seam, look.earth, look.bedrock, look.bark]).toEqual([0x6a4a32, 0x9a7650, 0x7b6a5c, 0x7a5a3a])
  expect(look.bloom).toBe(1)
  expect(SUMMER_LIGHT).toEqual({
    day: { sky: 0xe4f1ff, ground: 0xa08f6c, sun: 0xfff0d8, fog: 0xd7efff, hemi: 1, power: 2.5, env: 0.3 },
    dusk: { sky: 0x7f7dd0, ground: 0x4a3640, sun: 0xff8f4f, fog: 0x5a4780, hemi: 0.75, power: 1.7, env: 0.12 },
    night: { sky: 0x5650a0, ground: 0x3a2a26, sun: 0xb4c4ff, fog: 0x231b38, hemi: 0.6, power: 0.85, env: 0.07 },
    noon: 50,
    dusky: 0.7,
  })
})

test('summer trees keep their old colours, shaded toward the old deep green', () => {
  const color = new THREE.Color()
  const round = treeLook(only('summer'), { x: 3.2, z: 1.7, pine: false }, 0.2)
  const pine = treeLook(only('summer'), { x: 5.1, z: 1.4, pine: true }, 0)
  const expected = new THREE.Color(0x4fa35a).lerp(new THREE.Color(0x2f6a3a), 0.2)

  expect(round.crown(1, color).equals(expected)).toBe(true)
  expect(pine.crown(2, color).getHex()).toBe(0x45a57a)
  expect(round.bare || round.blossom).toBe(false)
})

test('winter grass is warm dormant colour, muted green warming to golden olive, never a white field', () => {
  const winter = worldLook(only('winter'))
  for (const color of winter.grass) {
    const [r, g, b] = [16, 8, 0].map((shift) => (color.getHex() >> shift) & 255)
    expect(Math.max(r, g, b)).toBeLessThan(0xd0)
    expect(Math.max(r, g, b) - b).toBeGreaterThan(0x30)
  }
  const [deep, , sun] = winter.grass
  expect(deep.g).toBeGreaterThan(deep.r)
  expect(sun.r / sun.g).toBeGreaterThan(deep.r / deep.g)
  const [straw] = winter.wild
  expect(straw.r).toBeGreaterThan(straw.b)
})

test('each season looks clearly different from the others', () => {
  const seasons = (['spring', 'summer', 'autumn', 'winter'] as const).map((season) => worldLook(only(season)).grass[2])
  for (let a = 0; a < seasons.length; a++)
    for (let b = a + 1; b < seasons.length; b++) {
      const [x, y] = [seasons[a], seasons[b]]
      expect(Math.abs(x.r - y.r) + Math.abs(x.g - y.g) + Math.abs(x.b - y.b)).toBeGreaterThan(0.06)
    }
})

test('autumn turns broadleaves warm and varied while pines stay green; winter strips some bare', () => {
  const color = new THREE.Color()
  const spots = Array.from({ length: 40 }, (_, i) => ({ x: i * 1.37, z: (i % 7) * 2.11, pine: false }))
  const autumn = spots.map((spot) => treeLook(only('autumn'), spot, 0.1).crown(1, color).getHex())
  const warm = autumn.filter((value) => (value >> 16) > ((value >> 8) & 255))

  expect(new Set(autumn).size).toBeGreaterThan(2)
  expect(warm.length).toBeGreaterThan(spots.length / 2)
  const pine = treeLook(only('autumn'), { x: 1, z: 1, pine: true }, 0).crown(1, color)
  expect(pine.g).toBeGreaterThan(pine.r)
  const bare = spots.filter((spot) => treeLook(only('winter'), spot, 0).bare).length
  expect(bare).toBeGreaterThan(spots.length * 0.4)
  expect(bare).toBeLessThan(spots.length)
  expect(spots.filter((spot) => treeLook(only('spring'), spot, 0).blossom).length).toBeGreaterThan(5)
})

test('a tree looks the same every time for the same spot', () => {
  const spot = { x: 12.345, z: 6.789, pine: false }
  const a = treeLook(only('autumn'), spot, 0.2).crown(0, new THREE.Color())
  const b = treeLook(only('autumn'), { ...spot }, 0.2).crown(0, new THREE.Color())
  expect(a.equals(b)).toBe(true)
})

test('the boundary weeks blend the world between two seasons', () => {
  const { mix } = seasonOn('2026-08-31', 40)
  const [summer, autumn, blend] = [only('summer'), only('autumn'), mix].map((m) => worldLook(m).grass[1])
  expect(blend.r).toBeGreaterThan(Math.min(summer.r, autumn.r))
  expect(blend.r).toBeLessThan(Math.max(summer.r, autumn.r))
})

test('winter light is warmer, lower and lights the lamps earlier in the evening', () => {
  const winter = lightTone(only('winter'))
  expect(winter.noon).toBeLessThan(SUMMER_LIGHT.noon)
  expect(winter.dusky).toBeGreaterThan(SUMMER_LIGHT.dusky)
  expect(winter.day.sun & 255).toBeLessThan(SUMMER_LIGHT.day.sun & 255)
})

test('the flowering shrub, a bigleaf hydrangea, blooms blue and white in summer only, turns gold in autumn and stands bare in winter', () => {
  const [spring, summer, autumn, winter] = (['spring', 'summer', 'autumn', 'winter'] as const).map((season) => worldLook(only(season)))
  expect(summer.bloomShrub).toEqual([0xa9c4ef, 0xf4f1fb, 0x8fb0e6])
  expect([spring, autumn, winter].map(({ bloomShrub }) => bloomShrub)).toEqual([[], [], []])
  expect(autumn.shrub.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).h * 360).toBeGreaterThan(38)
  expect([spring, summer, autumn, winter].map(({ bareShrub }) => bareShrub)).toEqual([false, false, false, true])
})
