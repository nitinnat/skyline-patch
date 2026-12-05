import Phaser from 'phaser'
import type { FarmOut } from '../api/types'
import atlas from '../sprites/atlas.json'
import { bridge } from './bridge'
import {
  arrival,
  blockedTiles,
  BUILDINGS,
  type Direction,
  DIRECTIONS,
  directionTo,
  type Interaction,
  owned,
  placeable,
  type Point,
  pointOf,
  scrollFor,
  tapAction,
  TILE,
  trapped,
  zoomFor,
} from './grid'

type Image = Phaser.GameObjects.Image

const SHEET = 'sprites'
const STEP_MS = 120
const FREE_TINT = 0x3c3410
const GROUND: Partial<Record<string, string>> = { t: 'tile_tree', p: 'tile_path', f: 'tile_fence', y: 'tile_yard' }
const KEYS: Record<Direction, string[]> = {
  up: ['UP', 'W'],
  left: ['LEFT', 'A'],
  right: ['RIGHT', 'D'],
  down: ['DOWN', 'S'],
}

export class FarmScene extends Phaser.Scene {
  private farm: FarmOut
  private tile: Point
  private blocked = new Set<string>()
  private hero?: Image
  private keys: { direction: Direction; keys: Phaser.Input.Keyboard.Key[] }[] = []
  private ground: { at: Point; image: Image }[] = []
  private buildings: Image[] = []
  private things: Image[] = []
  private route: Point[] = []
  private foot = 0
  private walking = false
  private placing: number | null = null
  private asked: number | null = null

  constructor(farm: FarmOut) {
    super('farm')
    this.farm = farm
    this.tile = pointOf(farm.layout.spawn)
  }

  preload() {
    this.load.atlas(SHEET, '/assets/sprites.png', atlas)
  }

  create() {
    this.hero = this.add.image(0, 0, SHEET, 'hero_down_0').setOrigin(0).setVertexRoundMode('full')
    this.keys = DIRECTIONS.map((direction) => ({
      direction,
      keys: KEYS[direction].flatMap((code) => this.input.keyboard?.addKey(code) ?? []),
    }))
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (pointer: Phaser.Input.Pointer) =>
      this.tap({ x: Math.floor(pointer.worldX / TILE), y: Math.floor(pointer.worldY / TILE) }),
    )
    this.draw(true)
    this.stand(this.hero, this.tile)
  }

  update() {
    const hero = this.hero
    if (!hero) return
    const camera = this.cameras.main
    const zoom = zoomFor(camera.width, camera.height)
    camera
      .setZoom(zoom)
      .setScroll(
        scrollFor(hero.x + TILE / 2, camera.width, this.farm.layout.width * TILE, zoom),
        scrollFor(hero.y + TILE / 2, camera.height, this.farm.layout.height * TILE, zoom),
      )
    const held = this.held()
    if (held) this.route = []
    if (this.walking) return
    if (held) hero.setFrame(`hero_${held}_${this.foot}`)
    const { next } = this.onward()
    if (!next) return
    bridge.emit('interact', null)
    this.walk(hero, next)
  }

  setFarm(farm: FarmOut) {
    const land = farm.layout.rows.join() !== this.farm.layout.rows.join()
    this.farm = farm
    if (!this.hero) return
    this.draw(land)
    if (trapped(farm, this.blocked, this.tile)) this.stand(this.hero, pointOf(farm.layout.spawn))
  }

  setPlaceMode(placing: number | null) {
    this.placing = placing
    this.tint()
  }

  private held() {
    return this.keys.find(({ keys }) => keys.some((key) => key.isDown))?.direction
  }

  private onward() {
    const step = arrival(this.farm, this.blocked, this.tile, this.held(), this.route, this.asked)
    this.route.shift()
    return step
  }

  private draw(land: boolean) {
    const { layout, pots } = this.farm
    const image = (x: number, y: number, frame: string, depth = 0) =>
      this.add
        .image(x * TILE, y * TILE, SHEET, frame)
        .setOrigin(0)
        .setDepth(depth)
    if (land) {
      for (const old of [...this.ground.map((tile) => tile.image), ...this.buildings]) old.destroy()
      this.ground = layout.rows.flatMap((row, y) =>
        [...row].map((tile, x) => ({ at: { x, y }, image: image(x, y, GROUND[tile] ?? 'tile_grass') })),
      )
      this.buildings = BUILDINGS.map((name) => {
        const { x, y, w, h } = layout[name]
        return this.add
          .image((x + w / 2) * TILE, (y + h) * TILE, SHEET, name)
          .setOrigin(0.5, 1)
          .setDepth(layout.height + 1)
      })
    }
    this.things.forEach((old) => old.destroy())
    this.things = [
      ...owned(this.farm).flatMap(({ decoration: { x, y }, item }) =>
        x === null || y === null ? [] : [image(x, y, item.sprite, y + 1)],
      ),
      ...pots.flatMap(({ tile_x, tile_y, size, plants, sheltered }) => [
        image(tile_x, tile_y, `pot_${size.toLowerCase()}`, tile_y + 1.1),
        ...plants
          .slice(0, 1)
          .map(({ category, stage }) => image(tile_x, tile_y, `plant_${category}_${stage}`, tile_y + 1.2)),
        ...(sheltered ? [image(tile_x, tile_y, 'cover', tile_y + 1.3)] : []),
      ]),
    ]
    this.blocked = blockedTiles(this.farm)
    this.route = []
    this.tint()
  }

  private tint() {
    for (const { at, image } of this.ground)
      if (this.placing !== null && placeable(this.farm, this.tile, at, this.placing))
        image.setTint(FREE_TINT).setTintMode(Phaser.TintModes.ADD)
      else image.clearTint()
  }

  private tap(at: Point) {
    const action = tapAction(this.farm, this.blocked, this.tile, at, this.placing)
    if ('place' in action) bridge.emit('tile-tap', action.place)
    else if ('open' in action && action.route === null) {
      this.route = []
      this.asked = action.open
      if (!this.walking) bridge.emit('open-pot', action.open)
    } else {
      this.route = action.route ?? this.route
      this.asked = 'open' in action ? action.open : null
    }
  }

  private walk(hero: Image, next: Point) {
    this.walking = true
    this.foot = 1 - this.foot
    hero.setFrame(`hero_${directionTo(this.tile, next)}_${this.foot}`).setDepth(Math.max(this.tile.y, next.y) + 1.5)
    this.tile = next
    this.tweens.add({
      targets: hero,
      x: next.x * TILE,
      y: next.y * TILE,
      duration: STEP_MS,
      onComplete: () => this.arrive(hero),
    })
  }

  private stand(hero: Image, tile: Point) {
    this.tweens.killTweensOf(hero)
    this.tile = tile
    hero.setPosition(tile.x * TILE, tile.y * TILE)
    this.arrive(hero)
  }

  private arrive(hero: Image) {
    this.walking = false
    hero.setDepth(this.tile.y + 1.5)
    if (this.placing !== null) this.tint()
    const { next, interaction, open } = this.onward()
    if (next) return this.walk(hero, next)
    bridge.emit('interact', interaction)
    this.asked = null
    if (open !== null) bridge.emit('open-pot', open)
  }
}
