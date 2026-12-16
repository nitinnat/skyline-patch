import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { keep } from '../world/shared'
import { partsLoader } from './buildingModels'
import { builtDecoration, type Glow, LAMP, outlineOf, TINT } from './farmModels'
import { type Baked, lightPool, MOVE } from './livingModels'
import { outline, shadowChild } from './slim'

// The Shop's pieces authored in Blender by `assets/decor/rebuild.sh`, and the Garden Projects' landmarks by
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
  'deck_chair',
  'hammock',
  'citrus_crate',
  'pumpkin_stack',
  'leaf_pile',
  'wheelbarrow',
] as const
export const LANDMARKS = ['harvest_cairn', 'herb_drying_frame', 'skep_plinth', 'perch_post', 'keepers_lamp', 'milestone'] as const

// A piece as its file names it: the painted `Body`, the `Lamp` glass the game lights at dusk, the `Sway` of leaves
// and flowers that move in the wind, the `Ember` of a fire that brightens as the evening comes, each part named from
// `Flame`, a tongue of that fire licking about its own foot, each part named from `Hang`, a chime or feeder that
// swings whole from the middle of the top of its bounds, where its hook must be, each named from `Rock`, a hammock that
// rocks to and fro about the middle of its top, and each named from `Scatter`, a loose leaf that lifts about its own foot
// when walked through. Every geometry is shared by every placed copy and kept for the page.
const pieces = partsLoader<string>('models/decor', 'decorModels')
const living = new Map<string, Baked>()

// Settles once every authored piece has loaded or could not be. The farm and the Shop's pictures wait for it, so a
// piece built in code shows only when its file could not be had; one that could not be is asked for again next time.
export const loadDecorModels = () => Promise.all([...DECOR, ...LANDMARKS].map(pieces.ready)).then(() => undefined)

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

// The authored piece `key` as the living decorations draw it, or undefined while it has none. Leaves and flowers bend
// about the foot of their layer, a hanging part swings from the middle of its top, and a loose leaf lifts from its own
// foot. A piece with a fire casts a pool of light round it at night.
export function authoredLiving(key: string): Baked | undefined {
  const parts = pieces.parts(key)
  const body = parts?.get('Body')
  if (!parts || !body) return undefined
  let found = living.get(key)
  if (!found) {
    const footed = (name: string, code: number) => {
      const source = parts.get(name)
      if (!source) return []
      const foot = boxOf(source).min.y
      return [layer(source, code, (x, z) => [x, foot, z])]
    }
    const merged = (list: THREE.BufferGeometry[]) => (list.length > 1 ? mergeGeometries(list) : list[0])
    const joined = (list: THREE.BufferGeometry[]) => (list.length ? keep(merged(list)) : null)
    const whole = (prefix: string, code: number, top: boolean) =>
      [...parts].flatMap(([name, source]) => {
        if (!name.startsWith(prefix)) return []
        const { min, max } = boxOf(source)
        return [layer(source, code, () => [(min.x + max.x) / 2, top ? max.y : min.y, (min.z + max.z) / 2])]
      })
    const solid = keep(merged([layer(body, MOVE.still, (x, z) => [x, 0, z]), ...whole('Hang', MOVE.hang, true), ...whole('Rock', MOVE.rock, true)]))
    solid.computeBoundingBox()
    const detail = joined([...footed('Sway', MOVE.stalk), ...whole('Scatter', MOVE.scatter, false)])
    detail?.computeBoundingBox()
    const coals = footed('Ember', MOVE.flame)
    const ember = coals.length ? joined([...coals, ...whole('Flame', MOVE.flame, false)]) : null
    found = {
      solid,
      detail,
      shadow: keep(outline(solid)),
      water: null,
      glass: joined(footed('Lamp', MOVE.still)),
      ember,
      pool: ember && keep(lightPool()),
      height: Math.max(solid.boundingBox?.max.y ?? 0, detail?.boundingBox?.max.y ?? 0),
    }
    living.set(key, found)
  }
  return found
}
