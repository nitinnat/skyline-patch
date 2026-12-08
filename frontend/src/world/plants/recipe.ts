import type * as THREE from 'three'
import type { Stage } from '../../api/types'
import type { PlantLook } from '../types'
import { FOLIAGE } from '../palette'
import { Builder, hash, meshes, type Rand, rng } from './kit'
import type { Foliage } from './seasonal'
import { blendHex, fruitColor, plantSize, STAGE_STYLE, type StageStyle } from './stage'

export interface Ctx {
  look: PlantLook
  stage: Stage
  style: StageStyle
  H: number
  W: number
  rand: Rand
  leaf: string
  foliage: Foliage
  bloom: boolean
  fruiting: boolean
  flower: string
  fruit: (ripe: number) => string
  fruitSize: number
  leafSize: number
  density: number
}

export type Recipe = (b: Builder, c: Ctx) => void

const LEAFINESS: Record<Foliage, number> = { leaf: 1, chilled: 1, blossom: 0.15, autumn: 0.85, bare: 0 }

export const leafColor = (look: PlantLook, foliage: Foliage) =>
  foliage === 'blossom' ? blendHex(look.leaf_color, FOLIAGE.fresh, 0.45) : foliage === 'chilled' ? blendHex(look.leaf_color, FOLIAGE.chill, 0.3) : look.leaf_color
export const flowerColor = (look: PlantLook) => look.flower_color ?? '#f4f0e8'

// The stage sets the plant's size, leaves and flowers; the season then thins or drops the leaves, colours them, and
// swaps fruit for blossom in spring.
export function context(look: PlantLook, stage: Stage, seed: string, foliage: Foliage = 'leaf'): Ctx {
  const base = STAGE_STYLE[stage]
  const style = { ...base, leafiness: base.leafiness * LEAFINESS[foliage] }
  const { height, spread } = plantSize(look, stage)
  return {
    look,
    stage,
    style,
    H: height,
    W: spread,
    rand: rng(hash(seed)),
    leaf: leafColor(look, foliage),
    foliage,
    bloom: foliage === 'blossom' || (base.bloom && foliage !== 'autumn' && foliage !== 'bare'),
    fruiting: base.bloom && foliage !== 'blossom' && foliage !== 'bare',
    flower: flowerColor(look),
    fruit: (ripe) => fruitColor(look, ripe),
    fruitSize: look.fruit_size ?? 1,
    leafSize: look.leaf_size,
    density: look.density,
  }
}

const built = new Map<string, ReturnType<Builder['geometries']>>()

export function make(recipe: Recipe, look: PlantLook, stage: Stage, key: string, foliage: Foliage): THREE.Group {
  const id = `${key}|${stage}|${foliage}|${JSON.stringify(look)}`
  let parts = built.get(id)
  if (!parts) {
    const b = new Builder(STAGE_STYLE[stage].fade)
    recipe(b, context(look, stage, key, foliage))
    parts = b.geometries()
    built.set(id, parts)
  }
  const group = meshes(parts)
  if (stage === 'seedling') group.scale.setScalar(1.5)
  return group
}
