import type * as THREE from 'three'
import type { Stage } from '../../api/types'
import type { PlantLook } from '../types'
import { Builder, hash, meshes, type Rand, rng } from './kit'
import { fruitColor, plantSize, STAGE_STYLE, type StageStyle } from './stage'

export interface Ctx {
  look: PlantLook
  stage: Stage
  style: StageStyle
  H: number
  W: number
  rand: Rand
  leaf: string
  bloom: boolean
  flower: string
  fruit: (ripe: number) => string
  fruitSize: number
  leafSize: number
  density: number
}

export type Recipe = (b: Builder, c: Ctx) => void

export function context(look: PlantLook, stage: Stage, seed: string): Ctx {
  const style = STAGE_STYLE[stage]
  const { height, spread } = plantSize(look, stage)
  return {
    look,
    stage,
    style,
    H: height,
    W: spread,
    rand: rng(hash(seed)),
    leaf: look.leaf_color,
    bloom: style.bloom,
    flower: look.flower_color ?? '#f4f0e8',
    fruit: (ripe) => fruitColor(look, ripe),
    fruitSize: look.fruit_size ?? 1,
    leafSize: look.leaf_size,
    density: look.density,
  }
}

const built = new Map<string, ReturnType<Builder['geometries']>>()

export function make(recipe: Recipe, look: PlantLook, stage: Stage, key: string): THREE.Group {
  const id = `${key}|${stage}|${JSON.stringify(look)}`
  let parts = built.get(id)
  if (!parts) {
    const b = new Builder(STAGE_STYLE[stage].fade)
    recipe(b, context(look, stage, key))
    parts = b.geometries()
    built.set(id, parts)
  }
  const group = meshes(parts)
  if (stage === 'seedling') group.scale.setScalar(1.5)
  return group
}
