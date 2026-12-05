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
