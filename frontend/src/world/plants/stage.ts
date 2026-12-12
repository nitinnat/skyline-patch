import type { Stage } from '../../api/types'
import type { PlantLook } from '../types'

export interface StageStyle {
  scale: number
  fade: number
  bloom: boolean
  leafiness: number
}

export const STAGE_STYLE: Record<Stage, StageStyle> = {
  seedling: { scale: 1, fade: 0, bloom: false, leafiness: 0.3 },
  growing: { scale: 0.8, fade: 0, bloom: false, leafiness: 0.85 },
  blooming: { scale: 1, fade: 0, bloom: true, leafiness: 1 },
  dormant: { scale: 0.7, fade: 0.42, bloom: false, leafiness: 0.55 },
}

const GROWTH: Stage[] = ['seedling', 'growing', 'blooming']

export function grows(before: Stage, after: Stage) {
  if (after === 'dormant' || before === after) return false
  return before === 'dormant' || GROWTH.indexOf(after) > GROWTH.indexOf(before)
}

export const displayFeet = (inches: number) => Math.max(0.25, 1.4 * (Math.max(inches, 1) / 36) ** 0.62)

export function plantSize(look: Pick<PlantLook, 'height_in' | 'spread_in'>, stage: Stage) {
  const style = STAGE_STYLE[stage]
  if (stage === 'seedling') return { height: 0.24, spread: 0.2 }
  return { height: displayFeet(look.height_in) * style.scale, spread: displayFeet(look.spread_in) * style.scale }
}

export function ripeness(count: number, order: (i: number) => number = (i) => i) {
  return Array.from({ length: count }, (_, i) => (count === 1 ? 1 : Math.min(1, Math.max(0, 1 - order(i) / (count - 1)) ** 0.8)))
}

const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16)

export function blendHex(from: string, to: string, k: number) {
  const parts = [1, 3, 5].map((at) => Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * k))
  return `#${parts.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

export const fruitColor = (look: Pick<PlantLook, 'fruit_color' | 'fruit_unripe_color'>, ripe: number) =>
  blendHex(look.fruit_unripe_color ?? '#6f9e45', look.fruit_color ?? '#c8382a', ripe < 0.35 ? 0 : ripe > 0.75 ? 1 : (ripe - 0.35) / 0.4)

export const countFor = (base: number, density: number, leafiness: number) =>
  leafiness ? Math.max(1, Math.round(base * (0.55 + density * 0.6) * leafiness)) : 0
