import * as THREE from 'three'
import { expect, test } from 'vitest'
import { decoration } from './decorModels'
import { Glow } from './farmModels'
import { isLamp, LAMPS, switchOff, UNLIT } from './lamps'

const glass = (model: THREE.Object3D) => {
  const found: THREE.Material[] = []
  model.traverse((part) => part instanceof THREE.Mesh && found.push(part.material))
  return found
}

test('every lamp piece is a lamp and nothing else is', () => {
  expect(LAMPS.every(isLamp)).toBe(true)
  expect(['bench', 'brazier', 'fire_pit', 'gazebo'].some(isLamp)).toBe(false)
})

test('a switched-off lantern has no glowing glass left, only smoky glass', () => {
  const glow = new Glow()
  const lantern = decoration('lantern', glow)
  expect(glass(lantern)).toContain(glow.lamp)

  switchOff(lantern, glow)

  expect(glass(lantern)).not.toContain(glow.lamp)
  expect(glass(lantern).some((material) => material instanceof THREE.MeshStandardMaterial && material.color.getHex() === UNLIT)).toBe(true)
})
