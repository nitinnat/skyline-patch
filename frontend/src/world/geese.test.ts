import * as THREE from 'three'
import { expect, test } from 'vitest'
import { addGeese, BETWEEN, crossing, formation, GEESE, SKEIN } from './geese'

const farm = new THREE.Box3(new THREE.Vector3(2, 0.3, 2), new THREE.Vector3(30, 3, 24))

test('the skein flies in a V: the leader ahead, the rest in two lines back from it', () => {
  expect(formation(0)).toEqual({ back: 0, side: 0 })
  for (let i = 1; i < SKEIN; i += 2) {
    expect(formation(i).back).toBe(formation(i + 1).back)
    expect(formation(i).side).toBe(-formation(i + 1).side)
    expect(formation(i).back).toBeGreaterThan(formation(i - 1).back)
  }
})

test('geese cross the farm northward in spring and southward in autumn, in over one edge and out over the other', () => {
  const at = new THREE.Vector3()
  for (const [passage, way] of [['spring', -1], ['autumn', 1]] as const) {
    const heading = crossing(farm, passage, 0.3, 0, at)
    const start = at.z
    expect(Math.sign(Math.cos(heading ?? 0))).toBe(way)
    expect(way < 0 ? start > farm.max.z : start < farm.min.z).toBe(true)
    let t = 0
    while (crossing(farm, passage, 0.3, t, at) !== null) t += 0.5
    expect(t).toBeGreaterThan((farm.max.z - farm.min.z) / GEESE.speed)
  }
})

test('a skein sets out only in a wave, sooner on a strong one, flies high and is gone once across', () => {
  const geese = addGeese(new THREE.Group(), farm)
  const rand = () => 0.5
  for (let t = 0; t < 120; t += 0.5) geese.step(0.5, null, rand)
  expect(geese.leader()).toBeNull()
  geese.step(BETWEEN.first / 1.5 - 0.5, { strength: 1.5, passage: 'autumn' }, rand)
  expect(geese.leader()).toBeNull()
  geese.step(0.5, { strength: 1.5, passage: 'autumn' }, rand)
  expect(geese.leader()?.y).toBeCloseTo(farm.min.y + GEESE.height)
  let crossed = 0
  while (geese.leader() && crossed < 200) {
    geese.step(0.5, { strength: 1.5, passage: 'autumn' }, rand)
    crossed += 0.5
  }
  expect(geese.leader()).toBeNull()
  expect(crossed).toBeGreaterThan(10)
  geese.dispose()
})
