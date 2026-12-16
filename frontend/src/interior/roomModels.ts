import * as THREE from 'three'
import { partsLoader } from '../farm/buildingModels'
import { loadRootingModels } from '../kitchen/rootingJars'
import { loadVesselModels } from '../kitchen/vesselModels'
import type { Glows } from './registry'
import type { Finishes } from './shell'

// The rooms whose fittings are authored in Blender by `assets/interiors/rebuild.sh`, each a file under
// `models/interiors`.
const AUTHORED = ['cottage', 'shed', 'shop', 'greenhouse'] as const
type RoomKey = (typeof AUTHORED)[number]

// The Shop's Cottage pieces authored in Blender by `assets/furniture/rebuild.sh`, each a file under `models/furniture`.
export const FURNITURE = new Set([
  'plant_stand',
  'side_table',
  'landscape',
  'braided_rug',
  'armchair',
  'floor_lamp',
  'dining_chair',
  'linen_curtains',
  'bookshelf',
  'coffee_table',
  'dining_table',
  'round_mirror',
  'sofa',
  'kitchen_dresser',
  'striped_runner',
  'wall_clock',
  'blanket_chest',
  'butcher_block',
  'kitchen_stool',
  'wall_shelf',
  'pantry_shelf',
  'writing_desk',
  'velvet_curtains',
  'wool_rug',
  'wood_stove',
  'botanical_prints',
  'tall_clock',
  'daybed',
  'upright_piano',
  'quilted_bed',
])

// A room's fittings as its file names them: `Body`, `Gloss`, `Lamp` and `Ember` for what stands at every home level,
// and `<Layer>_<role>` for what one level adds, such as the hearth's `Hearth_Flame<n>` clumps. Kept for the page; each
// room the gardener enters merges copies.
const rooms = partsLoader<RoomKey>('models/interiors', 'roomModels')
const pieces = partsLoader<string>('models/furniture', 'furnitureModels')
// The kitchen's own pieces authored in Blender by `assets/kitchen/rebuild.sh`, each a file under `models/kitchen`.
const kitchen = partsLoader<'larder'>('models/kitchen', 'kitchenModels')
// The shed's pressing bench and flower press, its drying rack with the bunches hung on it, and the pieces made at the
// bench, authored by `assets/workshop/rebuild.sh` under `models/workshop`.
const workshop = partsLoader<'press' | 'rack' | 'frame'>('models/workshop', 'workshopModels')
// The pieces of furniture he makes at the workshop bench, by their files there.
const MADE: Record<string, 'frame'> = { pressed_frame: 'frame' }

// The pieces authored with the furniture but never sold: the almanac on its reading slope, the sketchbook beside it,
// the seed tin on its shelf.
const UNSOLD = ['almanac', 'sketchbook', 'seed_tin'] as const

// Settles once every authored piece of furniture has loaded or could not be. The Shop's Cottage cards wait for it.
export const loadFurnitureModels = () =>
  Promise.all([...[...FURNITURE].map(pieces.ready), ...Object.values(MADE).map(workshop.ready)]).then(() => undefined)

// Settles once every authored room, piece and pantry vessel has loaded or could not be. The farm waits for it, so a room or a piece
// built in code shows only when its file could not be had.
export const loadRoomModels = () =>
  Promise.all([
    ...AUTHORED.map(rooms.ready),
    kitchen.ready('larder'),
    workshop.ready('press'),
    workshop.ready('rack'),
    ...UNSOLD.map(pieces.ready),
    loadFurnitureModels(),
    loadVesselModels(),
    loadRootingModels(),
  ]).then(() => undefined)

// The authored fittings of the room `key`, or undefined while it has none, which it then asks for again so the next
// visit has them.
export function roomParts(key: RoomKey) {
  const parts = rooms.parts(key)
  if (!parts) void rooms.ready(key)
  return parts
}

// The same for the piece of furniture `key`, for those authored.
export function pieceParts(key: string) {
  if (Object.hasOwn(MADE, key)) {
    const parts = workshop.parts(MADE[key])
    if (!parts) void workshop.ready(MADE[key])
    return parts
  }
  const parts = pieces.parts(key)
  if (!parts && FURNITURE.has(key)) void pieces.ready(key)
  return parts
}

// The same for the kitchen's larder cupboard.
export function larderParts() {
  const parts = kitchen.parts('larder')
  if (!parts) void kitchen.ready('larder')
  return parts
}

// The same for the shed's pressing bench and flower press, or its drying rack.
export function workshopParts(key: 'press' | 'rack') {
  const parts = workshop.parts(key)
  if (!parts) void workshop.ready(key)
  return parts
}

// The same for a piece authored with the furniture but never sold.
export function unsoldParts(key: (typeof UNSOLD)[number]) {
  const parts = pieces.parts(key)
  if (!parts) void pieces.ready(key)
  return parts
}

// The room files whose parts in roles the game does not know have been warned of, so each file warns once.
const warned = new WeakSet<Map<string, THREE.BufferGeometry>>()

// A room's authored fittings at the levels `layers` shows ('' for what stands at every level), each part drawn in the
// finish or glow its role names: the matte `Body`, the glazed `Gloss`, the `Lamp` shades lit at dusk, the `Ember` of a
// fire and a glasshouse's `Glass` in `glass`. The hearth's `Flame<n>` clumps flicker apart and are left to it; a part in
// any other role is left out.
export function authoredFittings(parts: Map<string, THREE.BufferGeometry>, layers: string[], f: Finishes, glows: Glows, glass?: THREE.Material) {
  const paints: Record<string, [THREE.Material, boolean]> = {
    Body: [f.matte, true],
    Gloss: [f.glossy, true],
    Lamp: [glows.shade, false],
    Ember: [glows.ember, true],
  }
  if (glass) paints.Glass = [glass, false]
  const fittings = [...parts].flatMap(([name, geometry]) => {
    const [layer, role] = name.includes('_') ? name.split('_') : ['', name]
    if (role.startsWith('Flame')) return []
    if (!Object.hasOwn(paints, role)) {
      if (!warned.has(parts)) console.warn(`[roomModels] Skipped part ${name}`)
      return []
    }
    if (!layers.includes(layer)) return []
    const [paint, shadow] = paints[role]
    const mesh = new THREE.Mesh(geometry, paint)
    mesh.castShadow = shadow
    return [mesh]
  })
  warned.add(parts)
  return fittings
}
