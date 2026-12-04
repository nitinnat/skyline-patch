import type { AreaKind, PlantLooks, PotSize, Quest, QuestKind, Stage, Sun, TodayPot } from '../api/types'
import { type Mark, plantNames, spot } from '../labels'

export type Point = [number, number, number]

export interface ScenePlant extends Pick<PlantLooks, 'model' | 'form' | 'look'> {
  name: string
  stage: Stage
}

export interface ScenePot {
  id: number
  x: number
  y: number
  size: PotSize
  sheltered: boolean
  mark: Mark | null
  plants: ScenePlant[]
}

export interface SceneArea {
  kind: AreaKind
  width_ft: number
  depth_ft: number
  sun: Sun
}

const PREFERENCE: QuestKind[] = ['protect', 'water', 'bring_out', 'look_in']

export function todayPots(pots: TodayPot[], quests: Quest[]): ScenePot[] {
  return pots.map((pot) => {
    const open = quests.filter((quest) => quest.pot_id === pot.id && quest.status === 'open')
    const quest = PREFERENCE.find((kind) => open.some((candidate) => candidate.kind === kind))
    return { ...pot, mark: quest ?? (pot.rest_reason ? 'rest' : null) }
  })
}

const FACING: Record<Sun, number> = { S: 0, SE: 1, E: 2, NE: 3, N: 4, NW: -3, W: -2, SW: -1 }

export const facingYaw = (sun: Sun) => (FACING[sun] * Math.PI) / 4

export const potLabel = ({ plants, x, y }: Pick<ScenePot, 'plants' | 'x' | 'y'>) =>
  `${plantNames(plants) || 'Empty pot'}, ${spot(x, y)}`

export function plantSpots(count: number): [number, number][] {
  if (count < 2) return [[0, 0]]
  return Array.from({ length: count }, (_, i) => {
    const a = -Math.PI / 2 + (i / count) * Math.PI * 2
    return [Math.sin(a) * 0.5, Math.cos(a) * 0.5]
  })
}

export const floorHeight = (kind: AreaKind) => (kind === 'bed' ? 0.45 : 0)

export function cellAt(localX: number, localZ: number, width: number, depth: number) {
  const x = Math.floor(localX + width / 2)
  const y = Math.floor(localZ + depth / 2)
  return x >= 0 && x < width && y >= 0 && y < depth ? { x, y } : null
}

export const TURN_LIMIT = 0.55
export const ZOOMS = [1, 1.5, 2.2]
export const TILT = 0.96
export const FOV = 26
export const MIN_TARGET = 48

export const turn = (from: number, dx: number, width: number) =>
  Math.max(-TURN_LIMIT, Math.min(TURN_LIMIT, from - (dx / Math.max(width, 1)) * 1.6))

export interface Box {
  min: Point
  max: Point
}

export interface View {
  fov: number
  aspect: number
  angle: number
  tilt?: number
  margin?: number
  zoom?: number
}

const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a: Point, b: Point, k: number): Point => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]

export function cameraBasis(angle: number, tilt = TILT) {
  const back: Point = [Math.sin(tilt) * Math.sin(angle), Math.cos(tilt), Math.sin(tilt) * Math.cos(angle)]
  const forward: Point = [-back[0], -back[1], -back[2]]
  const right: Point = [Math.cos(angle), 0, -Math.sin(angle)]
  const up: Point = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ]
  return { back, forward, right, up }
}

export const cornersOf = ({ min, max }: Box): Point[] =>
  [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k & 1 ? max[0] : min[0], k & 2 ? max[1] : min[1], k & 4 ? max[2] : min[2]])

function onScreen(
  points: Point[],
  target: Point,
  distance: number,
  angle: number,
  tilt: number,
  tanH: number,
  tanV: number,
) {
  const { forward, right, up } = cameraBasis(angle, tilt)
  return points.map((point) => {
    const p = sub(point, target)
    const depth = distance + dot(p, forward)
    return [dot(p, right) / (depth * tanH), dot(p, up) / (depth * tanV)]
  })
}

const span = (points: number[][], axis: number) => {
  const values = points.map((point) => point[axis])
  return [Math.min(...values), Math.max(...values)]
}

export function fitCamera(points: Point[], { fov, aspect, angle, tilt = TILT, margin = 0.9, zoom = 1 }: View) {
  const { back, forward, right, up } = cameraBasis(angle, tilt)
  const tanV = Math.tan((fov * Math.PI) / 360) * margin
  const tanH = tanV * aspect
  const centre = (axis: number) => {
    const [low, high] = span(points, axis)
    return (low + high) / 2
  }
  let target: Point = [centre(0), centre(1), centre(2)]
  const distanceFor = (from: Point) =>
    Math.max(
      ...points.map((point) => {
        const p = sub(point, from)
        return Math.max(Math.abs(dot(p, right)) / tanH, Math.abs(dot(p, up)) / tanV) - dot(p, forward)
      }),
    )
  for (let pass = 0; pass < 6; pass++) {
    const distance = distanceFor(target)
    const screen = onScreen(points, target, distance, angle, tilt, tanH, tanV)
    const [x0, x1] = span(screen, 0)
    const [y0, y1] = span(screen, 1)
    target = add(add(target, right, ((x0 + x1) / 2) * distance * tanH), up, ((y0 + y1) / 2) * distance * tanV)
  }
  const distance = distanceFor(target)
  const [low, high] = span(onScreen(points, target, distance, angle, tilt, tanH, tanV), 1)
  if ((high - low) * zoom < 2) target = add(target, up, (low + 1 / zoom) * distance * tanV)
  return { target, position: add(target, back, distance), distance }
}

export const POT_SCALE: Record<PotSize, number> = { S: 1.35, M: 1.2, L: 1.02 }
export const PLANT_SCALE = 1.45
export const MARKER_SCALE = 1.25

const SKIES = {
  day: ['#86c9fb', '#cfeaff', '#f6eedd'],
  dusk: ['#2a2350', '#7a4a78', '#e79a68'],
  night: ['#0e1430', '#1f2a55', '#3c4a7a'],
}

export function skyFor(sun: { day: number; dusk: number; night: number }) {
  const [top, middle, bottom] = sun.day >= 0.5 ? SKIES.day : sun.dusk >= sun.night ? SKIES.dusk : SKIES.night
  return `linear-gradient(${top}, ${middle} 60%, ${bottom})`
}

export interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

export function hitTarget({ left, top, right, bottom }: Rect, min = MIN_TARGET) {
  const width = Math.max(min, right - left)
  const height = Math.max(min, bottom - top)
  return { left: (left + right - width) / 2, top: (top + bottom - height) / 2, width, height }
}
