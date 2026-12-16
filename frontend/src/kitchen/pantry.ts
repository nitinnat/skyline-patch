import type { PantryJar } from '../api/types'
import { bridge } from '../farm/bridge'
import type { Placed } from '../interior/furniture'

export type Vessel = 'Jar' | 'Bottle' | 'Crock' | 'Bunch'

// What each method keeps its batch in; a method not named here is kept in a jar.
const VESSELS: Record<string, Vessel> = { dry: 'Bunch', infuse: 'Bottle', cordial: 'Bottle', vinegar: 'Bottle', ferment: 'Crock' }
export const vesselOf = (method: string): Vessel => VESSELS[method] ?? 'Jar'

// The pantry shelving's shelf tops from the bottom up and its six slots along each, in the piece's own frame, as
// `assets/furniture/pantry_shelf.py` builds them. A bunch hangs from the hook under the shelf above, or the cornice.
export const SHELF_KEY = 'pantry_shelf'
const SHELVES = [0.3, 0.74, 1.18, 1.62]
const TOP = 2.02
const HOOK_DROP = 0.066
const SLOTS = [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75]
const DEPTH = -0.28
export const SHELF_HOLDS = SHELVES.length * SLOTS.length

export interface Shelved {
  jar: PantryJar
  shelf: Placed
  vessel: Vessel
  at: { x: number; y: number; z: number }
}

// The jars on the pantry shelves placed in a room, filling the shelf bought first from its top shelf down, left to
// right, then the next. What no shelf has room for stays in the pantry, unshown.
export function shelve(placed: Placed[], jars: PantryJar[]): Shelved[] {
  const shelves = placed.filter(({ piece }) => piece.key === SHELF_KEY).sort((a, b) => a.id - b.id)
  return jars.slice(0, shelves.length * SHELF_HOLDS).map((jar, k) => {
    const level = SHELVES.length - 1 - Math.floor((k % SHELF_HOLDS) / SLOTS.length)
    const vessel = vesselOf(jar.method)
    const y = vessel === 'Bunch' ? (SHELVES[level + 1] ?? TOP) - HOOK_DROP : SHELVES[level]
    return { jar, shelf: shelves[Math.floor(k / SHELF_HOLDS)], vessel, at: { x: SLOTS[k % SLOTS.length], y, z: DEPTH } }
  })
}

let latest: PantryJar[] = []

export const pantryJars = () => latest

// The page keeps the pantry it last read here, for a room entered later, and tells any room open now.
export function setPantry(jars: PantryJar[]) {
  latest = jars
  bridge.emit('set-pantry', jars)
}
