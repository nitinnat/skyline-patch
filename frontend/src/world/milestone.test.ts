import * as THREE from 'three'
import { expect, test } from 'vitest'
import { playMilestone } from './milestone'
import { now, runMotion } from './motion'

const after = (seconds: number) => runMotion(now() + seconds)

test.each(['first_flower', 'first_fruit'] as const)('a %s hops the plant, showers it, and then cleans up', (kind) => {
  const pot = new THREE.Group()
  const plant = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.8, 0.4))
  plant.scale.setScalar(1.2)
  pot.add(plant)
  playMilestone(plant, kind)
  const shower = () => {
    const pieces: THREE.Object3D[] = []
    pot.traverseVisible((part) => {
      if (part instanceof THREE.InstancedMesh) pieces.push(part)
    })
    return pieces
  }
  expect(shower()).toHaveLength(1)
  after(0.1)
  expect(plant.scale.y).not.toBeCloseTo(1.2)
  after(2)
  expect(pot.children).toEqual([plant])
  expect(plant.scale.toArray()).toEqual([1.2, 1.2, 1.2])
})
