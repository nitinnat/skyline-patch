import type * as THREE from 'three'
import type { FarmOut, FarmPot } from '../api/types'
import { bedOfPot } from '../beds/layout'
import { type Opens, tilesOf } from '../interior/plan'
import { stickPiles } from '../wood/sticks'
import { bridge } from './bridge'
import { type Direction, houses, piecesOf, type Point, pointOf } from './grid'

// Something the gardener can act on with the interact key: the tiles it stands on, the hint's words, and what acting
// on it does, which each scene reads its own way. A door's `doorstep` reaches him while he stands on it, whichever way
// he faces, as he does on coming back out.
export type Target<A> = { tiles: Point[]; label: string; act: A; doorstep?: Point }

// About one tile, diagonals included, and only ahead of him.
export const REACH = 1.5
const AHEAD: Record<Direction, Point> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }

// What he faces: of the targets with a tile in reach ahead of him, the one most squarely in front, then the nearest,
// then the first listed. The doorstep he stands on is reached when nothing ahead is.
export function pickTarget<A>(hero: Point, facing: Direction, targets: Target<A>[]): Target<A> | null {
  const ahead = AHEAD[facing]
  let best: { target: Target<A>; aim: number; distance: number } | null = null
  for (const target of targets) {
    if (!best && target.doorstep?.x === hero.x && target.doorstep.y === hero.y) best = { target, aim: 0, distance: 0 }
    for (const { x, y } of target.tiles) {
      const dx = x - hero.x
      const dy = y - hero.y
      const distance = Math.hypot(dx, dy)
      const forward = dx * ahead.x + dy * ahead.y
      if (forward <= 0 || distance > REACH) continue
      const aim = forward / distance
      if (!best || aim > best.aim || (aim === best.aim && distance < best.distance)) best = { target, aim, distance }
    }
  }
  return best?.target ?? null
}

const listed = (names: string[]) => {
  const [first, ...rest] = [...new Set(names)]
  if (!first) return null
  if (!rest.length) return first
  return rest.length === 1 ? `${first} and ${rest[0]}` : `${first} and ${rest.length} more`
}

export const potLabel = (farm: FarmOut, pot: FarmPot) =>
  bedOfPot(farm, pot.id)?.name ?? listed(pot.plants.map(({ name }) => name)) ?? 'Empty pot'

export function opensLabel({ greenhouse }: FarmOut, opens: Opens) {
  if (opens.kind === 'shop') return 'Shop'
  if (opens.kind === 'shed') return 'Shed'
  if (opens.kind === 'larder') return 'Larder'
  if (opens.kind === 'almanac') return 'Almanac'
  if (opens.kind === 'press') return 'Flower press'
  if (opens.kind === 'seedTin') return 'Seed tin'
  if (opens.kind === 'sketchbook') return 'Sketchbook'
  const tray = greenhouse.trays.find(({ id }) => id === opens.tray)
  return tray ? (listed(tray.sowings.map(({ name }) => name)) ?? 'Seed tray') : 'Greenhouse'
}

// On the farm acting is a tap on the target's tile: a pot opens its sheet, or its bed's, a building is gone into, and
// at the hive he leans in to listen. Beside the hens out in their run the key throws them grain before any target.
// Each tile of a pot is its own target, so the tap lands on the tile he faces and never walks him along a wide one.
export const farmTargets = (farm: FarmOut): Target<Point>[] => [
  ...farm.pots.flatMap((pot) => pot.tiles.map(pointOf).map((tile) => ({ tiles: [tile], label: potLabel(farm, pot), act: tile }))),
  ...stickPiles(farm).map(({ tile }) => ({ tiles: [tile], label: 'Fallen sticks', act: tile })),
  ...piecesOf(farm, 'beehive').map((tiles) => ({ tiles, label: 'Beehive', act: tiles[0] })),
  ...piecesOf(farm, 'henhouse').map((tiles) => ({ tiles, label: 'Hens', act: tiles[0] })),
  ...houses(farm).map(({ door, ...body }) => ({
    tiles: [pointOf(door), ...tilesOf(body)],
    label: 'Go inside',
    act: { x: body.x, y: body.y },
    doorstep: pointOf(door),
  })),
]

// The target he faces, worked out again only when he turns, steps or the targets change, and where its hint floats.
export class Reach<A> {
  private seen = ''
  private chosen: { target: Target<A>; anchor: THREE.Vector3 } | null = null

  constructor(
    private readonly targets: () => Target<A>[],
    private readonly anchorOf: (target: Target<A>) => THREE.Vector3,
  ) {}

  get current() {
    return this.chosen?.target ?? null
  }

  stale() {
    this.seen = ''
  }

  // Tells the page, every frame, what the hint says and where on screen it floats.
  show(hero: Point, facing: Direction, toClient: (at: THREE.Vector3) => { x: number; y: number }) {
    const seen = `${hero.x},${hero.y},${facing}`
    if (seen !== this.seen) {
      this.seen = seen
      const target = pickTarget(hero, facing, this.targets())
      this.chosen = target && { target, anchor: this.anchorOf(target) }
    }
    bridge.emit('reach-at', this.chosen && { label: this.chosen.target.label, ...toClient(this.chosen.anchor) })
  }
}
