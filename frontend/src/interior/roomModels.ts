import type * as THREE from 'three'
import { modelParts } from '../farm/buildingModels'
import { keep } from '../world/shared'

// The rooms whose fittings are authored in Blender by `assets/interiors/rebuild.sh`, each a file under
// `models/interiors`.
const AUTHORED = ['cottage'] as const
type RoomKey = (typeof AUTHORED)[number]

// A room's fittings as its file names them: `Body`, `Gloss`, `Lamp` and `Ember` for what stands at every home level,
// and `<Layer>_<role>` for what one level adds. Kept for the page; each room the gardener enters merges copies.
const rooms = new Map<RoomKey, Map<string, THREE.BufferGeometry>>()
const loading = new Map<RoomKey, Promise<void>>()

async function fetchRoom(key: RoomKey) {
  try {
    const found = await modelParts(`models/interiors/${key}.glb`)
    if (found?.parts.has('Body')) {
      for (const geometry of found.parts.values()) keep(geometry)
      rooms.set(key, found.parts)
    }
  } catch (error) {
    console.warn(`[roomModels] Could not load ${key}`, error)
  }
  if (!rooms.has(key)) loading.delete(key)
}

function roomReady(key: RoomKey) {
  let found = loading.get(key)
  if (!found) {
    found = fetchRoom(key)
    loading.set(key, found)
  }
  return found
}

// Settles once every authored room has loaded or could not be. The farm waits for it, so a room built in code shows
// only when its file could not be had.
export const loadRoomModels = () => Promise.all(AUTHORED.map(roomReady)).then(() => undefined)

// The authored fittings of the room `key`, or undefined while it has none, which it then asks for again so the next
// visit has them.
export function roomParts(key: RoomKey) {
  const parts = rooms.get(key)
  if (!parts) void roomReady(key)
  return parts
}
