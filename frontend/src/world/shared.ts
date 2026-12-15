import type * as THREE from 'three'

// Geometries, materials and textures that no one build owns: what a cache keeps for the page, and what a room draws
// all its builds with and frees itself as it goes. farmModels' disposeOwned never frees them.
const shared = new WeakSet<object>()

export function keep<T extends object>(resource: T) {
  shared.add(resource)
  return resource
}

export const isShared = (resource: object) => shared.has(resource)

interface Lent {
  holders: number
  returned: () => void
}
const lent = new WeakMap<object, Lent>()
const holds = new WeakMap<object, Lent>()

// `holder` draws `value`, which the bounded cache that made it keeps until every holder is let go of.
export function hold(holder: object, value: object) {
  const entry = lent.get(value)
  if (!entry) return
  entry.holders++
  holds.set(holder, entry)
}

// Lets go, once, of what everything under `root` holds. disposeOwned lets go of what it frees; a build dropped without
// freeing, as it owns nothing, is let go of here.
export function letGo(root: THREE.Object3D) {
  root.traverse((object) => {
    const entry = holds.get(object)
    if (!entry) return
    holds.delete(object)
    entry.holders--
    entry.returned()
  })
}

// A cache kept for the page of what many builds draw at once. It keeps every entry something holds and at most `bound`
// that nothing does, freeing the least recently used or let go of first.
export class Bounded<T extends object> {
  private readonly entries = new Map<string, Lent & { value: T }>()

  constructor(
    private readonly bound: number,
    private readonly free: (value: T) => void,
  ) {}

  get size() {
    return this.entries.size
  }

  get(key: string, make: () => T) {
    let entry = this.entries.get(key)
    if (entry) this.entries.delete(key)
    else {
      this.trim()
      const made: Lent & { value: T } = {
        value: make(),
        holders: 0,
        returned: () => {
          this.entries.delete(key)
          this.entries.set(key, made)
        },
      }
      lent.set(made.value, made)
      entry = made
    }
    this.entries.set(key, entry)
    return entry.value
  }

  private trim() {
    let idle = [...this.entries.values()].filter(({ holders }) => !holders).length
    for (const [key, { value, holders }] of this.entries) {
      if (idle < this.bound) return
      if (holders) continue
      this.entries.delete(key)
      this.free(value)
      idle--
    }
  }
}
