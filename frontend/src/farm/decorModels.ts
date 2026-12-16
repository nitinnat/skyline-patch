import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { keep } from '../world/shared'
import { partsLoader } from './buildingModels'
import { builtDecoration, type Glow, LAMP, outlineOf, TINT } from './farmModels'
import { type Baked, lightPool, MOVE } from './livingModels'
import { outline, shadowChild } from './slim'

// The Shop's pieces authored in Blender by `assets/decor/rebuild.sh`, the hive and henhouse among them, and the Garden Projects' landmarks by
// `assets/landmarks/rebuild.sh`, each a file under `models/decor`. The garden furniture and the seasonal pieces among
// them are drawn in the living decorations' layers.
export const DECOR = [
  'fence',
  'stepping_stone',
  'flower_bed',
  'signpost',
  'barrel',
  'lantern',
  'bench',
  'well',
  'mailbox',
  'garden_chair',
  'watering_can_stand',
  'frosted_evergreen',
  'brazier',
  'woodpile',
  'blossom_planter',
  'birdhouse',
  'bulb_basket',
  'garden_table',
  'picnic_blanket',
  'large_planter',
  'bird_feeder',
  'raised_bed',
  'adirondack_chair',
  'wind_chime',
  'nest_box',
  'bee_hotel',
  'log_pile',
  'winter_feeder',
  'potting_bench',
  'lamp_post',
  'bird_table',
  'string_lights',
  'pond',
  'sundial_planter',
  'deck_chair',
  'hammock',
  'citrus_crate',
  'pumpkin_stack',
  'leaf_pile',
  'wheelbarrow',
  'heron_statue',
  'armillary',
  'pergola',
  'fountain',
  'gazebo',
  'porch_swing',
  'hammock_stand',
  'garden_barrow',
  'bistro_set',
  'bird_bath',
  'trough_planter',
  'trellis_arch',
  'lantern_trio',
  'parasol',
  'sundial',
  'fire_pit',
] as const
export const LANDMARKS = [
  'harvest_cairn',
  'herb_drying_frame',
  'skep_plinth',
  'perch_post',
  'keepers_lamp',
  'milestone',
  'meadow_stile',
  'seed_chest',
  'trial_board',
] as const
export const PAVILION = ['pavilion_1', 'pavilion_2', 'pavilion_3', 'pavilion_4'] as const
// The farm's working pieces, authored with no code-built piece of their own, as the landmarks are.
export const WORKING = ['beehive', 'henhouse'] as const
// Marks drawn on other pieces rather than bought: the stake a trial bed carries.
export const MARKS = ['trial_stake'] as const
// Shop pieces authored from the start, with no code-built model of their own.
export const AUTHORED_ONLY = ['sky_watch', 'moth_sheet'] as const
// What he makes at the workshop bench and places like any piece: the beeswax candles, lit at dusk like a lamp.
export const MADE = ['beeswax_candles'] as const
// The pieces made from gale wood and the sticks a gale leaves under the trees, by `assets/wood/rebuild.sh`.
export const WOOD = ['willow_obelisk', 'bean_tepee', 'rustic_bench', 'fallen_sticks'] as const

// A piece as its file names it: the painted `Body`, the `Lamp` glass the game lights at dusk, the leaves and flowers
// that bend in the wind, each part named from `Sway` about its own foot, so a spray high on a tall piece stays on it,
// the `Ember` of a fire that brightens as the evening comes, each part named from `Flame`, a tongue of that fire
// licking about its own foot, each part named from `Hang`, a chime or feeder that swings whole from the middle of the
// top of its bounds, where its hook must be, each named from `Rock`, a hammock or swing seat that rocks to and fro about
// the middle of its top, and each named from `Scatter`, a loose leaf that lifts about its own foot when walked through.
// Glass named from `Light` is lamp glass bright enough to throw a pool of light round the piece at night, and glass
// named from `Lamp` or `Light` with the number of a hanging part swings with it. `Water` is a pond's surface, `Throat`
// a frog's throat that puffs when it croaks, and `Dial` the gnomon's shadow, a unit long towards +z from its foot,
// which the sun turns and stretches. Every geometry is shared by every placed copy and kept for the page.
const pieces = partsLoader<string>('models/decor', 'decorModels')
const living = new Map<string, Baked>()

// Settles once every authored piece has loaded or could not be. The farm and the Shop's pictures wait for it, so a
// piece built in code shows only when its file could not be had; one that could not be is asked for again next time.
export const loadDecorModels = () =>
  Promise.all([...DECOR, ...LANDMARKS, ...PAVILION, ...WORKING, ...MARKS, ...AUTHORED_ONLY, ...MADE, ...WOOD].map(pieces.ready)).then(() => undefined)

export const markBody = (key: (typeof MARKS)[number]) => pieces.parts(key)?.get('Body')

// The decoration `key`, authored when its model has loaded and built in code when it has not. The stepping stone
// casts no shadow; every other piece casts its outline's.
export function decoration(key: string, glow: Glow): THREE.Object3D {
  const parts = pieces.parts(key)
  const body = parts?.get('Body')
  if (!parts || !body) return builtDecoration(key, glow)
  const group = new THREE.Group()
  const painted = new THREE.Mesh(body, TINT)
  if (key !== 'stepping_stone') shadowChild(painted, outlineOf(body))
  group.add(painted)
  const glass = parts.get('Lamp')
  if (glass) group.add(new THREE.Mesh(glass, glow.lamp))
  for (const mesh of group.children) mesh.receiveShadow = true
  return group
}

// One of the living layers from an authored part: every vertex of `code`, moving about the point `pivot` gives it.
// Lamp glass carries no colour of its own; it is given the lamp's, which only a Shop picture reads.
function layer(source: THREE.BufferGeometry, code: number, pivot: (x: number, z: number) => number[]) {
  const geometry = source.clone()
  const position = geometry.getAttribute('position')
  const moves = new Float32Array(position.count * 4)
  for (let i = 0; i < position.count; i++) moves.set([...pivot(position.getX(i), position.getZ(i)), code], i * 4)
  if (!geometry.hasAttribute('color')) {
    const lamp = new THREE.Color(LAMP[0]).toArray()
    geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: position.count * 3 }, (_, i) => lamp[i % 3]), 3))
  }
  geometry.setAttribute('aRough', new THREE.BufferAttribute(new Float32Array(position.count).fill(0.85), 1))
  geometry.setAttribute('aMove', new THREE.BufferAttribute(moves, 4))
  geometry.setAttribute('aFoot', new THREE.BufferAttribute(new Float32Array(position.count * 3), 3))
  geometry.computeBoundingBox()
  return geometry
}

function boxOf(source: THREE.BufferGeometry) {
  source.computeBoundingBox()
  return source.boundingBox ?? new THREE.Box3()
}

// The upright through the middle of a part's bounds, `rise` of the way from their foot to their top.
function middleOf(source: THREE.BufferGeometry, rise: number) {
  const { min, max } = boxOf(source)
  return [(min.x + max.x) / 2, min.y + rise * (max.y - min.y), (min.z + max.z) / 2]
}

// The authored piece `key` as the living decorations draw it, or undefined while it has none. Leaves and flowers bend
// about the foot of their part, a hanging part swings from the middle of its top, and a loose leaf lifts from its own
// foot. A piece with a fire or a `Light` casts a pool of light round it at night.
export function authoredLiving(key: string): Baked | undefined {
  const parts = pieces.parts(key)
  const body = parts?.get('Body')
  if (!parts || !body) return undefined
  let found = living.get(key)
  if (!found) {
    const footed = (prefix: string, code: number) =>
      [...parts].flatMap(([name, source]) => {
        if (!name.startsWith(prefix)) return []
        const foot = boxOf(source).min.y
        return [layer(source, code, (x, z) => [x, foot, z])]
      })
    const merged = (list: THREE.BufferGeometry[]) => (list.length > 1 ? mergeGeometries(list) : list[0])
    const joined = (list: THREE.BufferGeometry[]) => (list.length ? keep(merged(list)) : null)
    const whole = (prefix: string, code: number, rise: number) =>
      [...parts].flatMap(([name, source]) => (name.startsWith(prefix) ? [layer(source, code, () => middleOf(source, rise))] : []))
    const lamps = [...parts].flatMap(([name, source]) => {
      const lit = /^(Lamp|Light)(.*)$/.exec(name)
      if (!lit) return []
      const hook = lit[2] ? parts.get(`Hang${lit[2]}`) : undefined
      const foot = boxOf(source).min.y
      return [hook ? layer(source, MOVE.hang, () => middleOf(hook, 1)) : layer(source, MOVE.still, (x, z) => [x, foot, z])]
    })
    const solid = keep(merged([layer(body, MOVE.still, (x, z) => [x, 0, z]), ...whole('Hang', MOVE.hang, 1), ...whole('Rock', MOVE.rock, 1)]))
    solid.computeBoundingBox()
    const dial = parts.get('Dial')
    const gnomon = dial && boxOf(dial)
    const detail = joined([
      ...footed('Sway', MOVE.stalk),
      ...whole('Throat', MOVE.throat, 0.5),
      ...(dial && gnomon ? [layer(dial, MOVE.shadow, () => [(gnomon.min.x + gnomon.max.x) / 2, gnomon.min.y, gnomon.min.z])] : []),
      ...whole('Scatter', MOVE.scatter, 0),
    ])
    detail?.computeBoundingBox()
    const coals = footed('Ember', MOVE.flame)
    const ember = coals.length ? joined([...coals, ...whole('Flame', MOVE.flame, 0)]) : null
    found = {
      solid,
      detail,
      shadow: keep(outline(solid)),
      water: joined(footed('Water', MOVE.still)),
      glass: joined(lamps),
      ember,
      pool: ember || [...parts.keys()].some((name) => name.startsWith('Light')) ? keep(lightPool()) : null,
      height: Math.max(solid.boundingBox?.max.y ?? 0, detail?.boundingBox?.max.y ?? 0),
    }
    living.set(key, found)
  }
  return found
}
