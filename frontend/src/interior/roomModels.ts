import { partsLoader } from '../farm/buildingModels'

// The rooms whose fittings are authored in Blender by `assets/interiors/rebuild.sh`, each a file under
// `models/interiors`.
const AUTHORED = ['cottage'] as const
type RoomKey = (typeof AUTHORED)[number]

// A room's fittings as its file names them: `Body`, `Gloss`, `Lamp` and `Ember` for what stands at every home level,
// and `<Layer>_<role>` for what one level adds, such as the hearth's `Hearth_Flame<n>` clumps. Kept for the page; each
// room the gardener enters merges copies.
const rooms = partsLoader<RoomKey>('models/interiors', 'roomModels')

// Settles once every authored room has loaded or could not be. The farm waits for it, so a room built in code shows
// only when its file could not be had.
export const loadRoomModels = () => Promise.all(AUTHORED.map(rooms.ready)).then(() => undefined)

// The authored fittings of the room `key`, or undefined while it has none, which it then asks for again so the next
// visit has them.
export function roomParts(key: RoomKey) {
  const parts = rooms.parts(key)
  if (!parts) void rooms.ready(key)
  return parts
}
