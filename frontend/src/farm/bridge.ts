import type { FarmOut } from '../api/types'
import type { Interaction, Point } from './grid'

type Events = {
  interact: Interaction | null
  'tile-tap': Point
  'set-farm': FarmOut
  'set-place-mode': number | null
}
type Listeners = { [K in keyof Events]: Set<(payload: Events[K]) => void> }

const listeners: Listeners = {
  interact: new Set(),
  'tile-tap': new Set(),
  'set-farm': new Set(),
  'set-place-mode': new Set(),
}

export const bridge = {
  on<K extends keyof Events>(event: K, listener: (payload: Events[K]) => void) {
    listeners[event].add(listener)
    return () => {
      listeners[event].delete(listener)
    }
  },
  emit<K extends keyof Events>(event: K, payload: Events[K]) {
    listeners[event].forEach((listener) => listener(payload))
  },
}
