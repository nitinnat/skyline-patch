import * as THREE from 'three'
import { keep } from '../world/shared'
import { modelParts } from './buildingModels'
import { builtDecoration, type Glow, outlineOf, TINT } from './farmModels'
import { type Baked, MOVE } from './livingModels'
import { outline, shadowChild } from './slim'

// The Shop's pieces authored in Blender by `assets/decor/rebuild.sh`, each a file under `models/decor`. The last three
// are garden furniture, drawn in the living decorations' layers.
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
] as const

// A piece as its file names it: the painted `Body`, the `Lamp` glass the game lights at dusk, and the `Sway` of leaves
// and flowers that move in the wind. Every geometry is shared by every placed copy and kept for the page.
type Parts = Map<string, THREE.BufferGeometry>
const pieces = new Map<string, Parts>()
const furniture = new Map<string, Baked>()
const loading = new Map<string, Promise<void>>()

async function fetchPiece(key: string) {
  try {
    const found = await modelParts(`models/decor/${key}.glb`)
    if (found?.parts.has('Body')) {
      for (const geometry of found.parts.values()) keep(geometry)
      pieces.set(key, found.parts)
    }
  } catch (error) {
    console.warn(`[decorModels] Could not load ${key}`, error)
  }
  if (!pieces.has(key)) loading.delete(key)
}

function pieceReady(key: string) {
  let found = loading.get(key)
  if (!found) {
    found = fetchPiece(key)
    loading.set(key, found)
  }
  return found
}

// Settles once every authored piece has loaded or could not be. The farm and the Shop's pictures wait for it, so a
// piece built in code shows only when its file could not be had; one that could not be is asked for again next time.
export const loadDecorModels = () => Promise.all(DECOR.map(pieceReady)).then(() => undefined)

// The decoration `key`, authored when its model has loaded and built in code when it has not. The stepping stone
// casts no shadow; every other piece casts its outline's.
export function decoration(key: string, glow: Glow): THREE.Object3D {
  const parts = pieces.get(key)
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

// One of the living layers from an authored part: every vertex of `code`, moving about the ground under it at `foot`.
function layer(source: THREE.BufferGeometry, code: number, foot = 0) {
  const geometry = source.clone()
  const position = geometry.getAttribute('position')
  const moves = new Float32Array(position.count * 4)
  for (let i = 0; i < position.count; i++) moves.set([position.getX(i), foot, position.getZ(i), code], i * 4)
  geometry.setAttribute('aRough', new THREE.BufferAttribute(new Float32Array(position.count).fill(0.85), 1))
  geometry.setAttribute('aMove', new THREE.BufferAttribute(moves, 4))
  geometry.setAttribute('aFoot', new THREE.BufferAttribute(new Float32Array(position.count * 3), 3))
  geometry.computeBoundingBox()
  return keep(geometry)
}

// The authored piece of garden furniture `key` as the living decorations draw it, or undefined while it has none.
export function authoredFurniture(key: string): Baked | undefined {
  const parts = pieces.get(key)
  const body = parts?.get('Body')
  if (!parts || !body) return undefined
  let found = furniture.get(key)
  if (!found) {
    const swaying = parts.get('Sway')
    swaying?.computeBoundingBox()
    const solid = layer(body, MOVE.still)
    const detail = swaying ? layer(swaying, MOVE.stalk, swaying.boundingBox?.min.y) : null
    found = {
      solid,
      detail,
      shadow: keep(outline(solid)),
      water: null,
      glass: null,
      ember: null,
      pool: null,
      height: Math.max(solid.boundingBox?.max.y ?? 0, detail?.boundingBox?.max.y ?? 0),
    }
    furniture.set(key, found)
  }
  return found
}
