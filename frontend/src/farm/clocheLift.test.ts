import * as THREE from 'three'
import { expect, test } from 'vitest'
import { now, runMotion } from '../world/motion'
import { liftClocheToWater } from './clocheLift'

test('the bell rises clear while the water falls and is set back where it stood', () => {
  const cloche = new THREE.Object3D()
  cloche.position.y = 0.2
  const start = now()
  liftClocheToWater(cloche)

  runMotion(start + 0.8)
  expect(cloche.position.y).toBeCloseTo(1)
  runMotion(start + 3)
  expect(cloche.position.y).toBe(0.2)
})

test('a second watering while the bell is still up sets it back where it stood', () => {
  const cloche = new THREE.Object3D()
  cloche.position.y = 0.2
  const start = now()
  liftClocheToWater(cloche)
  runMotion(start + 0.8)

  liftClocheToWater(cloche)
  runMotion(start + 1.5)
  runMotion(start + 5)

  expect(cloche.position.y).toBe(0.2)
})
