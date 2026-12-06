import * as THREE from 'three'
import type { FarmOut, WeatherNow } from '../api/types'
import { bridge, type FurnishMode, type ViewInset } from '../farm/bridge'
import { isTap, TAP_SLOP } from '../farm/edit'
import { disposeOwned, merged } from '../farm/farmModels'
import { forHero, keyOf } from '../farm/farmInput'
import { approach, eyeFor, FOV, frameGround, HERO_TALL } from '../farm/follow'
import { type Direction, directionTo, type Point } from '../farm/grid'
import { FACING, HeroWalker } from '../farm/heroWalker'
import { fireLit } from '../farm/home'
import { createStage, playLevelBurst, type Stage } from '../world'
import { reducedMotion } from '../world/motion'
import type { LightTone } from '../world/palette'
import type { Season } from '../world/season'
import type { SunPhase } from '../world/sun'
import { approach as ease, CLEAR, lookFor, type WeatherLook } from '../world/weatherModel'
import { IndoorPlants } from './indoorPots'
import { FurnishPlacer, type Room } from './furnishPlacer'
import { Furnishing } from './furnishing'
import { furnitureBlocks, type Grid, gridOf, type Placed, placedIn, windowOf } from './furniture'
import {
  entrance,
  extent,
  type InteriorInteraction,
  type InteriorKey,
  interiorGround,
  interiorPath,
  type Opening,
  type Station,
  tapTarget,
} from './plan'
import { type Fixtures, type Glows, type Interior, INTERIORS } from './registry'
import { buildShell, createFinishes, paneQuads, type Pane, SHADOW_ONLY, WALL_TALL } from './shell'
import { rainOnGlass, snowPast } from './windowWeather'

// The light indoors: soft and warm, the sun a shaft through the windows, low enough to reach in, and the night dim
// enough for the lamps and the fire to carry the room.
export const INDOOR_LIGHT: LightTone = {
  day: { sky: 0xfff1dc, ground: 0x8a6a4c, sun: 0xfff0d6, fog: 0x1f1915, hemi: 0.62, power: 3.4, env: 0.3 },
  dusk: { sky: 0xe0b08a, ground: 0x4a3326, sun: 0xffa868, fog: 0x1f1915, hemi: 0.4, power: 2.4, env: 0.16 },
  night: { sky: 0x4a5374, ground: 0x2a1e18, sun: 0x9fb2e8, fog: 0x1f1915, hemi: 0.2, power: 0.5, env: 0.06 },
  noon: 30,
  dusky: 0.8,
}

const TILT = 0.84
const NARROWEST = 7.2
// How much farther than a room's width the camera may stand to show the whole floor at once.
const WHOLE_REACH = 1.4
const BACKDROP = 0x1b1512
const SKY = { day: new THREE.Color(0xcfe5f5), dusk: new THREE.Color(0xf2b98a), night: new THREE.Color(0x1d2642) }
const HEDGE = { day: new THREE.Color(0x6a9550), dusk: new THREE.Color(0x46573a), night: new THREE.Color(0x141e1a) }
const GREY = new THREE.Color(0xc3c8cc)
const SNOW = new THREE.Color(0xeef2f5)
const LABEL_S = 3
const tinted = new THREE.Color()

const mixed = (out: THREE.Color, tones: typeof SKY, sun: SunPhase | undefined) =>
  sun
    ? out.setRGB(0, 0, 0).add(tinted.copy(tones.day).multiplyScalar(sun.day)).add(tinted.copy(tones.dusk).multiplyScalar(sun.dusk)).add(tinted.copy(tones.night).multiplyScalar(sun.night))
    : out.copy(tones.day)

// A row of rounded shrubs along the foot of a window, the garden seen through it.
function hedge(panes: Pane[], material: THREE.Material) {
  const shapes = panes
    .filter(({ shown }) => shown)
    .map(({ centre, width, height, turn }, k) => {
      const shape = new THREE.Shape()
      const foot = -height / 2
      shape.moveTo(-width / 2, foot)
      for (let i = 0; i <= 48; i++) {
        const x = -width / 2 + (i / 48) * width
        const bump = Math.abs(Math.sin((i / 48) * Math.PI * 3.5 + k * 1.7))
        shape.lineTo(x, foot + height * (0.2 + 0.09 * Math.sqrt(bump) + 0.03 * Math.sin(i * 0.9 + k)))
      }
      shape.lineTo(width / 2, foot)
      const geometry = new THREE.ShapeGeometry(shape)
      return geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(turn).setPosition(centre).multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.085)))
    })
  const group = new THREE.Group()
  for (const geometry of shapes) group.add(new THREE.Mesh(geometry, material))
  return merged(group)
}

// A building's inside with the gardener in it: its own fixed game camera, which frames the whole floor where it fits
// and otherwise follows him across it, window light from the real sun and sky, and lamps and a fire for the evening.
export class InteriorScene {
  private readonly finishes = createFinishes()
  private readonly glows: Glows = {
    shade: new THREE.MeshStandardMaterial({ color: 0xe9d6b4, emissive: 0xffa94d, emissiveIntensity: 0.2, roughness: 0.6, side: THREE.DoubleSide }),
    ember: new THREE.MeshStandardMaterial({ color: 0x3a1a0c, emissive: 0xff6a1a, emissiveIntensity: 0, roughness: 0.9 }),
    flame: new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }),
  }
  private readonly skyMaterial = new THREE.MeshBasicMaterial({ vertexColors: true })
  private readonly hedgeMaterial = new THREE.MeshBasicMaterial()
  private readonly rainMaterial = new THREE.MeshBasicMaterial({ map: rainOnGlass(), transparent: true, opacity: 0, depthWrite: false })
  private readonly snowMaterial = new THREE.MeshBasicMaterial({ map: snowPast(), transparent: true, opacity: 0, depthWrite: false })
  private readonly room = new THREE.Group()
  private fixtures: Fixtures
  private furnished = new THREE.Group()
  private goods = new THREE.Group()
  private goodsKeys = ''
  private goodsStations: Station[] = []
  private opened = false
  private level: number
  private farm: FarmOut
  private placed: Placed[] = []
  private dressed: Opening[] = []
  private readonly grid: Grid
  private readonly furnishing: Furnishing
  private readonly placer: FurnishPlacer
  private arranging = false
  private readonly walker: HeroWalker<InteriorInteraction>
  readonly plants: IndoorPlants
  private readonly lamps: THREE.PointLight[]
  private readonly fire = new THREE.PointLight(0xff8a3a, 0, 6, 1.6)
  private look: WeatherLook = CLEAR
  private target: WeatherLook = CLEAR
  private temperature: number | null = null
  private fireOn = 0
  private inset: ViewInset = { left: 0, right: 0, top: 0, bottom: 0 }
  private view: DOMRect
  private readonly resize: ResizeObserver
  private focusX: number | null = null
  private time = 0
  private label = 0
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

  constructor(
    private readonly stage: Stage,
    canvas: HTMLCanvasElement,
    private readonly interior: Interior,
    farm: FarmOut,
    private readonly season: Season,
  ) {
    const { scene } = stage
    scene.fog = null
    scene.background = new THREE.Color(BACKDROP)
    scene.traverse((part) => {
      if (part instanceof THREE.DirectionalLight) part.shadow.camera.layers.enable(SHADOW_ONLY)
    })
    this.view = canvas.getBoundingClientRect()
    this.resize = new ResizeObserver(() => (this.view = canvas.getBoundingClientRect()))
    this.resize.observe(canvas)
    const { plan } = interior
    const shell = buildShell(plan, this.finishes)
    this.room.add(
      shell.seen,
      shell.shadow,
      paneQuads(shell.panes, -0.09, this.skyMaterial, (t) => new THREE.Color(1, 1, 1).lerp(new THREE.Color(0.78, 0.86, 0.95), t)),
      hedge(shell.panes, this.hedgeMaterial),
      paneQuads(shell.panes, -0.06, this.snowMaterial),
      paneQuads(shell.panes, -0.04, this.rainMaterial),
    )
    this.level = farm.home_level
    this.farm = farm
    this.placed = placedIn(farm, plan.key)
    this.dressed = this.dressing()
    this.fixtures = this.furnish()
    this.restock()
    this.grid = gridOf(plan, this.fixtures.blocked, interior.hung)
    this.furnishing = new Furnishing(plan, this.finishes, this.glows)
    this.furnishing.set(this.placed)
    this.placer = new FurnishPlacer(plan, this.finishes, this.glows, reducedMotion)
    this.plants = new IndoorPlants({
      plan,
      finishes: this.finishes,
      scene,
      walker: () => this.walker,
      screenAt: (at) => this.screenAt(at),
    })
    this.plants.set(farm.indoor_pots, this.taken())
    this.room.add(this.furnishing.group, this.placer.group, this.plants.group)
    this.lamps = this.fixtures.lamps.map(() => new THREE.PointLight(0xffc27a, 0, 7, 1.8))
    this.placeLights()
    const { width, depth } = extent(plan)
    stage.frame(new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(width, WALL_TALL, depth)))
    const door = entrance(plan)
    this.walker = new HeroWalker(
      interiorGround(plan, this.plants.blocked, this.stations()),
      door.inside,
      (rested) => {
        if (rested) this.plants.reach()
      },
      (interaction) => {
        if (interaction?.kind === 'leave') return bridge.emit('leave-building', null)
        const station = interaction && this.stationAt(this.walker.tile)
        if (station) return this.use(station)
        if (!this.opened) return
        this.opened = false
        bridge.emit('interact', null)
      },
    )
    this.walker.load({ outfit: farm.outfit, beard: farm.beard })
    scene.add(this.room, this.walker.body, this.fire, ...this.lamps)
    if (reducedMotion()) this.walker.stand(door.inside, FACING[door.facing])
    else {
      this.walker.stand(door.outside, FACING[door.facing])
      this.walker.walkTo([door.inside], null)
    }
  }

  private furnish() {
    const fixtures = this.interior.furnish(this.level, this.finishes, this.glows, this.dressed)
    this.furnished = merged(fixtures.group)
    if (fixtures.flames) this.furnished.add(fixtures.flames)
    this.room.add(this.furnished)
    return fixtures
  }

  // What the building shows of the farm's things, redrawn when they change: the shed's stored decorations on its
  // shelves, the season's pieces on the shop's displays.
  private restock() {
    const { goods } = this.interior
    if (!goods) return
    const keys = goods.keys(this.farm, this.season)
    if (keys.join() === this.goodsKeys) return
    this.goodsKeys = keys.join()
    this.goods.removeFromParent()
    disposeOwned(this.goods)
    const shown = goods.display(keys, this.finishes)
    this.goods = merged(shown.group)
    this.goodsStations = shown.stations
    this.room.add(this.goods)
  }

  private stations() {
    return [...this.fixtures.stations, ...this.goodsStations]
  }

  private stationAt({ x, y }: Point) {
    return this.stations().find(({ at }) => at.x === x && at.y === y)
  }

  // He turns to what the station is for, and the page opens its panel.
  private use({ at, by, opens }: Station) {
    const distance = ({ x, y }: Point) => Math.abs(x - at.x) + Math.abs(y - at.y)
    this.walker.turn(directionTo(at, by.reduce((near, tile) => (distance(tile) < distance(near) ? tile : near))))
    this.opened = true
    bridge.emit('interact', opens)
  }

  // The windows bought curtains hang at, whose plain ones come down.
  private dressing() {
    return this.placed.flatMap(({ piece, at }) => (piece.spot === 'window' ? (windowOf(this.interior.plan, at) ?? []) : []))
  }

  // The floor the fixtures and furniture take, which the indoor pots fill round.
  private taken() {
    return [...this.fixtures.blocked, ...furnitureBlocks(this.placed)]
  }

  private shown() {
    return this.placed.filter(({ id }) => id !== this.placer.hidden)
  }

  private roomNow(): Room {
    const { farm } = this
    return {
      pieceOf: (id) => {
        const owned = farm.furniture.find((furniture) => furniture.id === id)
        return farm.pieces.find((piece) => piece.key === owned?.item_key)
      },
      placed: this.placed,
      grid: this.grid,
      fixed: this.fixtures.blocked,
      hero: this.walker.tile,
      middle: this.middle(),
    }
  }

  // The floor at the middle of the uncovered view.
  private middle() {
    const { x, y, w, h } = this.uncovered()
    const hit = this.floorPoint(this.view.left + x + w / 2, this.view.top + y + h / 2)
    return hit ? { x: hit.x, y: hit.z } : { x: this.walker.tile.x + 0.5, y: this.walker.tile.y + 0.5 }
  }

  private placeLights() {
    this.lamps.forEach((lamp, k) => lamp.position.copy(this.fixtures.lamps[k]))
    if (this.fixtures.fire) this.fire.position.copy(this.fixtures.fire)
  }

  // A home upgrade bought while inside is built into the room straight away (the hearth, the loft ladder), and so is
  // every piece of furniture placed, moved or stored.
  setFarm(farm: FarmOut) {
    this.farm = farm
    this.placed = placedIn(farm, this.interior.plan.key)
    const dressed = this.dressing()
    const refit = farm.home_level !== this.level || dressed.length !== this.dressed.length || dressed.some((opening, k) => opening !== this.dressed[k])
    if (refit) {
      this.level = farm.home_level
      this.dressed = dressed
      this.furnished.removeFromParent()
      disposeOwned(this.furnished)
      this.fixtures = this.furnish()
      this.placeLights()
    }
    this.restock()
    this.placer.refresh(this.roomNow())
    this.furnishing.set(this.shown())
    this.plants.set(farm.indoor_pots, this.taken())
    this.walker.setGround(interiorGround(this.interior.plan, this.plants.blocked, this.stations()))
  }

  private screenAt(at: THREE.Vector3) {
    const seen = at.clone().project(this.stage.camera)
    const { left, top, width, height } = this.view
    return Math.abs(seen.x) <= 1 && Math.abs(seen.y) <= 1 ? { x: left + ((seen.x + 1) / 2) * width, y: top + ((1 - seen.y) / 2) * height } : null
  }

  setFurnishMode(mode: FurnishMode | null) {
    this.placer.set(mode, this.roomNow())
    this.furnishing.set(this.shown())
  }

  setArranging(on: boolean) {
    this.arranging = on
  }

  hover(clientX: number, clientY: number) {
    const hit = this.placer.placing && this.floorPoint(clientX, clientY)
    if (hit) this.placer.follow({ x: hit.x, y: hit.z })
  }

  // A press that drags: the preview while placing, or a placed piece picked up while arranging.
  grab(clientX: number, clientY: number) {
    if (this.placer.placing) return true
    if (!this.arranging || !this.floorPoint(clientX, clientY)) return false
    const id = this.furnishing.pick(this.raycaster.ray)
    if (id === null || !this.placer.grab(id, this.roomNow())) return false
    this.furnishing.set(this.shown())
    return true
  }

  drag(clientX: number, clientY: number) {
    const hit = this.floorPoint(clientX, clientY)
    if (hit) this.placer.follow({ x: hit.x, y: hit.z })
  }

  drop() {
    this.placer.drop()
  }

  setWeather(now: WeatherNow) {
    this.target = lookFor(now)
    this.temperature = now.temperature_f
  }

  setInset(inset: ViewInset) {
    this.inset = inset
  }

  retryHero(farm: FarmOut) {
    if (!this.walker.loaded) this.walker.load({ outfit: farm.outfit, beard: farm.beard })
  }

  celebrate() {
    playLevelBurst(this.walker.body)
  }

  // Floats the next home-upgrade label over the gardener, since the cottage it names is all round him.
  showUpgrade() {
    this.label = this.time + LABEL_S
  }

  press(key: Direction) {
    this.walker.press(key)
  }

  release(key?: Direction) {
    this.walker.release(key)
  }

  tap(clientX: number, clientY: number) {
    const { plan } = this.interior
    const hit = this.floorPoint(clientX, clientY)
    if (this.placer.placing) return hit && this.placer.follow({ x: hit.x, y: hit.z })
    if (this.arranging) return bridge.emit('piece-picked', this.furnishing.pick(this.raycaster.ray))
    const { blocked } = this.plants
    const goal = hit && tapTarget(plan, blocked, { x: Math.floor(hit.x), y: Math.floor(hit.z) }, this.stations())
    if (!goal) return
    const { tile } = this.walker
    const station = goal.x === tile.x && goal.y === tile.y && !this.walker.moving && this.stationAt(tile)
    if (station) return this.use(station)
    this.walker.walkTo(interiorPath(plan, blocked, tile, goal) ?? undefined, null)
  }

  private floorPoint(clientX: number, clientY: number) {
    const { left, top, width, height } = this.view
    this.pointer.set(((clientX - left) / width) * 2 - 1, -((clientY - top) / height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointer, this.stage.camera)
    return this.raycaster.ray.intersectPlane(this.floor, new THREE.Vector3())
  }

  // The uncovered part of the view, in canvas pixels.
  private uncovered() {
    const { width, height } = this.view
    const { left, right, top, bottom } = this.inset
    return { x: left, y: top, w: Math.max(1, width - left - right), h: Math.max(1, height - top - bottom) }
  }

  // The whole floor where it fits the uncovered view at the angle the camera keeps; on a narrow screen as much of it
  // as a room's width, following the gardener from side to side and stopping at the walls. The back wall's top shows
  // where the ground beyond it would, and only the gardener stands tall at the front, where the walls are cut low.
  framing(heroX: number) {
    const { width, depth } = extent(this.interior.plan)
    const { w, h } = this.uncovered()
    const aspect = w / h
    const floor = { left: -0.3, right: width + 0.3, top: -0.3 - WALL_TALL * Math.tan(TILT), bottom: depth + 0.6 }
    const whole = frameGround(floor, aspect, HERO_TALL, 0.94, FOV, TILT)
    const span = Math.min(NARROWEST, floor.right - floor.left)
    const close = frameGround({ ...floor, left: 0, right: span }, aspect, HERO_TALL, 0.94, FOV, TILT)
    if (whole.distance <= close.distance * WHOLE_REACH) return whole
    const half = span / 2
    const x = THREE.MathUtils.clamp(heroX, floor.left + half, floor.right - half)
    return { focus: { x, z: close.focus.z }, distance: close.distance }
  }

  tick(dt: number) {
    this.time += dt
    this.walker.tick(dt)
    if (this.placer.tick(dt)) this.furnishing.set(this.shown())
    this.plants.tick(dt)
    const before = this.look
    this.look = ease(before, this.target, dt)
    if (this.look.cloud !== before.cloud || this.look.storm !== before.storm)
      this.stage.setSky({ cloud: this.look.cloud, fog: 0, flash: 0, gloom: this.look.storm * 0.6 })
    const sun: SunPhase | undefined = this.stage.scene.userData.sun
    this.light(dt, sun)
    this.aim(dt)
    if (this.time < this.label) {
      const top = this.walker.body.position.clone().setY(HERO_TALL + 0.3).project(this.stage.camera)
      const { left, top: y0, width, height } = this.view
      bridge.emit('home-at', { x: left + ((top.x + 1) / 2) * width, y: y0 + ((1 - top.y) / 2) * height })
    }
  }

  private light(dt: number, sun: SunPhase | undefined) {
    const still = reducedMotion()
    const glow = Number(this.stage.scene.userData.glow ?? 0)
    const lamps = THREE.MathUtils.clamp(glow + this.look.cloud * 0.45, 0, 1)
    this.glows.shade.emissiveIntensity = 0.1 + 0.9 * lamps
    for (const lamp of this.lamps) lamp.intensity = lamps * 5
    const lit = this.fixtures.fire !== null && fireLit(sun, this.temperature)
    this.fireOn = THREE.MathUtils.clamp(this.fireOn + (lit ? dt : -dt) / 2, 0, 1)
    const flicker = still ? 1 : 0.86 + 0.08 * Math.sin(this.time * 11.3) + 0.06 * Math.sin(this.time * 23.7 + 1.3)
    this.fire.intensity = this.fireOn * 4.5 * flicker
    this.glows.ember.emissiveIntensity = this.fireOn * 1.8 * flicker
    this.glows.flame.opacity = this.fireOn * 0.85
    this.fixtures.flames?.children.forEach((flame, k) => {
      flame.scale.y = (0.3 + 0.08 * k) * (still ? 1 : 0.85 + 0.15 * Math.sin(this.time * (9 + k * 3.1) + k * 2))
    })
    const sky = mixed(this.skyMaterial.color, SKY, sun)
    sky.lerp(GREY.clone().multiplyScalar(0.35 + 0.65 * (sun?.day ?? 1)), this.look.cloud * 0.7)
    sky.lerp(SNOW.clone().multiplyScalar(0.45 + 0.55 * (sun?.day ?? 1)), this.look.snow * 0.6)
    const hedgeColor = mixed(this.hedgeMaterial.color, HEDGE, sun)
    hedgeColor.lerp(SNOW.clone().multiplyScalar(0.4 + 0.5 * (sun?.day ?? 1)), this.look.snow * 0.75)
    this.rainMaterial.opacity = Math.min(1, this.look.rain * 1.1)
    this.snowMaterial.opacity = this.look.snow
    if (still) return
    const rain = this.rainMaterial.map
    const snow = this.snowMaterial.map
    if (rain) rain.offset.y += dt * 0.05 * this.look.rain
    if (snow) snow.offset.set(Math.sin(this.time * 0.4) * 0.05, snow.offset.y + dt * 0.12)
  }

  private aim(dt: number) {
    const { camera } = this.stage
    const hero = this.walker.body.position.x
    const goal = this.framing(hero)
    this.focusX = this.focusX === null || reducedMotion() ? goal.focus.x : approach(this.focusX, goal.focus.x, dt, 5)
    const focus = { x: this.focusX, z: goal.focus.z }
    const eye = eyeFor(focus, goal.distance, TILT)
    const { x, y, w, h } = this.uncovered()
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(focus.x, 0, focus.z)
    camera.aspect = w / h
    camera.setViewOffset(w, h, -x, -y, this.view.width, this.view.height)
    camera.near = 0.3
    camera.far = goal.distance * 4
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  dispose() {
    this.plants.resolve()
    this.resize.disconnect()
    this.walker.dispose()
    this.walker.body.removeFromParent()
    this.placer.dispose()
    this.furnishing.dispose()
    this.room.removeFromParent()
    disposeOwned(this.room)
    for (const material of [...Object.values(this.finishes), ...Object.values(this.glows), this.skyMaterial, this.hedgeMaterial]) material.dispose()
    for (const material of [this.rainMaterial, this.snowMaterial]) {
      material.map?.dispose()
      material.dispose()
    }
    for (const light of [this.fire, ...this.lamps]) {
      light.removeFromParent()
      light.dispose()
    }
  }
}

export function startInterior(
  parent: HTMLElement,
  building: InteriorKey,
  farm: FarmOut,
  where: { latitude: number; longitude: number },
  start: { furnishing: FurnishMode | null; arranging: boolean; season: Season },
) {
  const canvas = document.createElement('canvas')
  canvas.className = 'size-full'
  const stage = createStage(canvas, where, { tone: INDOOR_LIGHT })
  parent.append(canvas)
  const scene = new InteriorScene(stage, canvas, INTERIORS[building], farm, start.season)
  scene.setFurnishMode(start.furnishing)
  scene.setArranging(start.arranging)
  let latest = farm
  const stopTick = stage.onTick((dt) => scene.tick(dt))
  let press: { id: number; x: number; y: number; at: number; dragging: boolean } | null = null
  const down = (event: PointerEvent) => {
    if (event.button === 0) press = { id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp, dragging: false }
  }
  const up = (event: PointerEvent) => {
    if (press?.dragging) scene.drop()
    else if (press?.id === event.pointerId && isTap(event.clientX - press.x, event.clientY - press.y, event.timeStamp - press.at))
      scene.tap(event.clientX, event.clientY)
    press = null
  }
  const keyDown = (event: KeyboardEvent) => {
    const direction = keyOf(event)
    if (!direction || !forHero(event)) return
    event.preventDefault()
    scene.press(direction)
  }
  const keyUp = (event: KeyboardEvent) => {
    const direction = keyOf(event)
    if (direction) scene.release(direction)
  }
  const move = (event: PointerEvent) => {
    if (press?.id === event.pointerId && !press.dragging && Math.hypot(event.clientX - press.x, event.clientY - press.y) >= TAP_SLOP) {
      press.dragging = scene.grab(press.x, press.y)
      if (press.dragging) canvas.setPointerCapture(event.pointerId)
    }
    if (press?.dragging) scene.drag(event.clientX, event.clientY)
    else if (event.pointerType === 'mouse') scene.hover(event.clientX, event.clientY)
  }
  const blur = () => scene.release()
  const menu = (event: Event) => event.preventDefault()
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('contextmenu', menu)
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', blur)
  const offs = [
    bridge.on('set-farm', (next) => {
      latest = next
      scene.setFarm(next)
    }),
    bridge.on('set-weather', (now) => scene.setWeather(now)),
    bridge.on('set-view-inset', (inset) => scene.setInset(inset)),
    bridge.on('quest-answered', ({ potId, kind, care }) => scene.plants.visit(potId, kind, care)),
    bridge.on('quests-answered', ({ potIds, kind, care }) => potIds.forEach((potId) => scene.plants.visit(potId, kind, care))),
    bridge.on('resolve-visits', () => scene.plants.resolve()),
    bridge.on('celebrate', () => scene.celebrate()),
    bridge.on('show-upgrade', () => scene.showUpgrade()),
    bridge.on('retry-hero', () => scene.retryHero(latest)),
    bridge.on('set-furnish-mode', (mode) => scene.setFurnishMode(mode)),
    bridge.on('set-arranging', (on) => scene.setArranging(on)),
  ]
  return () => {
    offs.forEach((off) => off())
    window.removeEventListener('keydown', keyDown)
    window.removeEventListener('keyup', keyUp)
    window.removeEventListener('blur', blur)
    stopTick()
    scene.dispose()
    stage.dispose()
    canvas.remove()
  }
}
