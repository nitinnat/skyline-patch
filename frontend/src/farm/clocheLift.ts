import type * as THREE from 'three'
import { play, reducedMotion, spring } from '../world/motion'

const RISE_S = 0.3
const HELD_S = 1.3
const DOWN_S = 0.6
// Where each bell stands at rest, read before its first lift, so a second watering mid-lift sets it back there too.
const resting = new WeakMap<THREE.Object3D, number>()

// A sheltered pot is watered with its glass bell lifted clear while the water falls, then set back down; with reduced
// motion it is only gone while the water shows.
export function liftClocheToWater(cloche: THREE.Object3D) {
  const y = resting.get(cloche) ?? cloche.position.y
  resting.set(cloche, y)
  if (reducedMotion()) {
    cloche.visible = false
    return play((t) => {
      cloche.visible = t >= 0.45
      return !cloche.visible
    })
  }
  return play((t) => {
    if (t >= HELD_S + DOWN_S) {
      cloche.position.y = y
      return false
    }
    const up = t < HELD_S ? 1 - (1 - Math.min(t / RISE_S, 1)) ** 2 : 1 - spring(t - HELD_S, 16, 7)
    cloche.position.y = y + 0.8 * up
    return true
  })
}
