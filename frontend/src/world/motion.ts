import { type Camera, Frustum, Matrix4, Vector3 } from 'three'

type Step = (seconds: number) => boolean

const running = new Set<{ start: number; step: Step }>()
const wakers = new Set<() => void>()
export const clock = { value: 0 }

export const now = () => performance.now() / 1000

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function play(step: Step) {
  const item = { start: now(), step }
  running.add(item)
  for (const wake of wakers) wake()
  return () => {
    running.delete(item)
  }
}

export function runMotion(at: number) {
  clock.value = at
  for (const item of running) if (!item.step(at - item.start)) running.delete(item)
  return running.size > 0
}

export function onMotion(wake: () => void) {
  wakers.add(wake)
  return () => {
    wakers.delete(wake)
  }
}

export const spring = (t: number, stiffness = 9, damping = 5) => 1 - Math.exp(-damping * t) * Math.cos(stiffness * t)

// What a camera sees, worked out once a frame: creatures out of view keep to their plainest habits.
export function sightOf(camera: Camera) {
  const frustum = new Frustum()
  const matrix = new Matrix4()
  const point = new Vector3()
  return {
    look() {
      frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    },
    sees(x: number, y: number, z: number) {
      return frustum.containsPoint(point.set(x, y, z))
    },
  }
}

export type Sight = ReturnType<typeof sightOf>
