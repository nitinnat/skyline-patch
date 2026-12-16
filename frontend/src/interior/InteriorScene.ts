import * as THREE from 'three'
import type { FarmOut, PantryJar, PressedFrame, WeatherNow } from '../api/types'
import { bridge, type FurnishMode, type ScreenBox, type ViewInset } from '../farm/bridge'
import { isTap, TAP_SLOP } from '../farm/edit'
import { disposeOwned, merged } from '../farm/farmModels'
import { walkKeys } from '../farm/farmInput'
import { approach, eyeFor, FOV, frameGround, framePoints, type Ground, groundAt, HERO_TALL, screenOf } from '../farm/follow'
import { type Direction, directionTo, nextTo, type Point } from '../farm/grid'
import { FACING, HeroWalker } from '../farm/heroWalker'
import { fireLit } from '../farm/home'
import { opensLabel, potLabel, Reach, type Target } from '../farm/interact'
import { playLevelBurst, type Stage, type Theatre } from '../world'
import { frostFor, type Ground as Underfoot, lies, setFrost } from '../world/frost'
import { reducedMotion } from '../world/motion'
import { pantryJars } from '../kitchen/pantry'
import { FramePictures, pressedFrames } from '../workshop/framePictures'
import { PantryShelves } from '../kitchen/pantryShelves'
import { RootingJars } from '../kitchen/rootingJars'
import { type LightTone, lightTone, worldLook } from '../world/palette'
import type { SeasonNow } from '../world/season'
import { CALM, createSky, type SkyBackdrop } from '../world/sky'
import { keep } from '../world/shared'
import type { SunPhase } from '../world/sun'
import { approach as ease, CLEAR, lookFor, type WeatherLook, windEast } from '../world/weatherModel'
import { IndoorPlants, type PlacedPot } from './indoorPots'
import { FurnishPlacer, type Room } from './furnishPlacer'
import { Furnishing } from './furnishing'
import { furnitureBlocks, type Grid, gridOf, type Placed, placedIn, windowOf } from './furniture'
import {
  entrance,
  extent,
  type InteriorInteraction,
  type InteriorKey,
  interiorGround,
  type InteriorPlan,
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

type View = { x: number; y: number; w: number; h: number }
// What the interact key does in a room: a tap on a floor tile, or opening an indoor pot.
type InteriorAct = { at: Point } | { pot: number }

const TILT = 0.84
// How much farther than the floor's depth needs the camera may stand to show the whole floor at once.
const WHOLE_REACH = 1.9
// How far inside a cover's edge the gardener is kept, in pixels.
const KEEP_CLEAR = 24
// How far inside the edge of the uncovered view the way out's arrow sits, in pixels.
const ARROW_INSET = 28
const BACKDROP = 0x1b1512
type Tones = Record<'day' | 'dusk' | 'night', THREE.Color>
const SNOW = new THREE.Color(0xeef2f5)
const LABEL_S = 3
// Taps on anything standing above this height mean the floor in front of it, this far back toward the camera.
const FLOOR_TOP = 0.1
const IN_FRONT = 0.35
const tinted = new THREE.Color()
const dulled = new THREE.Color()
const seen = new THREE.Vector3()

const mixed = (out: THREE.Color, tones: Tones, sun: SunPhase | undefined) =>
  sun
    ? out.setRGB(0, 0, 0).add(tinted.copy(tones.day).multiplyScalar(sun.day)).add(tinted.copy(tones.dusk).multiplyScalar(sun.dusk)).add(tinted.copy(tones.night).multiplyScalar(sun.night))
    : out.copy(tones.day)

// The shrubs seen through the windows take the farm's shrub colour for the season, and turn white while snow lies.
const hedgeTones = (season: SeasonNow): Tones => {
  const day = worldLook(season.mix).shrub
  return { day, dusk: day.clone().multiplyScalar(0.62), night: new THREE.Color(0x141e1a) }
}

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
  const garden = merged(group)
  garden.name = 'window-garden'
  return garden
}

// A soft warm pool of light across the front doorway, brightest on the threshold, fading into the room and out onto
// the doorstep.
function doorGlow(plan: InteriorPlan) {
  const size = 64
  const data = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    const d = Math.hypot((i % size) / (size - 1) - 0.5, Math.floor(i / size) / (size - 1) - 0.5) * 2
    data.set([255, 214, 150, Math.round(255 * Math.max(0, 1 - d) ** 2)], i * 4)
  }
  const map = new THREE.DataTexture(data, size, size)
  map.magFilter = map.minFilter = THREE.LinearFilter
  map.needsUpdate = true
  const { inside, outside } = entrance(plan)
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.7, 1.9).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
  )
  glow.position.set(inside.x + 0.5, 0.075, (inside.y + outside.y + 1) / 2)
  glow.name = 'door-glow'
  return glow
}

// A building's inside with the gardener in it: its own fixed game camera, which frames the whole floor where it fits
// and otherwise follows him across it, window light from the real sun and sky, and lamps and a fire for the evening.
export class InteriorScene {
  private readonly finishes = createFinishes()
  private readonly glows: Glows = {
    shade: keep(new THREE.MeshStandardMaterial({ color: 0xe9d6b4, emissive: 0xffa94d, emissiveIntensity: 0.2, roughness: 0.6, side: THREE.DoubleSide })),
    ember: keep(new THREE.MeshStandardMaterial({ color: 0x3a1a0c, emissive: 0xff6a1a, emissiveIntensity: 0, roughness: 0.9 })),
    flame: keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false })),
  }
  private readonly sky: SkyBackdrop
  private readonly overhead = { ...CALM }
  private readonly hedgeMaterial = new THREE.MeshBasicMaterial()
  private readonly hedgeTones: Tones
  private underfoot: Underfoot = 'mild'
  private readonly rainMaterial = new THREE.MeshBasicMaterial({ map: rainOnGlass(), transparent: true, opacity: 0, depthWrite: false })
  private readonly snowMaterial = new THREE.MeshBasicMaterial({ map: snowPast(), transparent: true, opacity: 0, depthWrite: false })
  private readonly room = new THREE.Group()
  private readonly walls: THREE.Object3D
  private readonly glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>
  private fixtures: Fixtures
  private furnished = new THREE.Group()
  private goods = new THREE.Group()
  private goodsKeys = ''
  private goodsStations: Station[] = []
  private opened = false
  private tapped: Point | null = null
  private level: number
  private farm: FarmOut
  private placed: Placed[] = []
  private dressed: Opening[] = []
  private readonly grid: Grid
  private readonly furnishing: Furnishing
  private readonly pantry: PantryShelves
  private jars = pantryJars()
  private readonly pictures: FramePictures
  private frames = pressedFrames()
  private readonly rooting = new RootingJars(this.finishes)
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
  private rest: ViewInset | null = null
  private view: DOMRect
  private readonly resize: ResizeObserver
  private shot: { focus: Ground; distance: number; view: View } | null = null
  private shotsKept: { shape: number; whole: ReturnType<typeof frameGround>; deep: ReturnType<typeof frameGround> }[] = []
  private time = 0
  private label = 0
  // The jar a tap named, whose label floats over it for a while.
  private named: { at: THREE.Vector3; until: number } | null = null
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  private readonly reach = new Reach<InteriorAct>(
    () => this.reachable(),
    (target) => this.hintAt(target),
  )

  constructor(
    private readonly stage: Stage,
    canvas: HTMLCanvasElement,
    private readonly interior: Interior,
    farm: FarmOut,
    private readonly season: SeasonNow,
  ) {
    const { scene } = stage
    scene.fog = null
    scene.background = new THREE.Color(BACKDROP)
    scene.traverse((part) => {
      if (part instanceof THREE.DirectionalLight) part.shadow.camera.layers.enable(SHADOW_ONLY)
    })
    this.view = canvas.getBoundingClientRect()
    this.resize = new ResizeObserver(() => {
      const { width, height } = this.view
      this.view = canvas.getBoundingClientRect()
      if (this.rest && (this.view.width !== width || this.view.height !== height)) this.rest = this.inset
    })
    this.resize.observe(canvas)
    const { plan } = interior
    this.sky = createSky(lightTone(season.mix))
    this.hedgeTones = hedgeTones(season)
    const shell = buildShell(plan, this.finishes)
    this.walls = shell.seen
    this.glow = doorGlow(plan)
    this.room.add(
      this.glow,
      shell.seen,
      shell.shadow,
      paneQuads(shell.panes, -0.09, this.sky.glass),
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
    this.pantry = new PantryShelves(plan, this.finishes)
    this.pantry.set(this.placed, this.jars)
    this.pictures = new FramePictures(plan)
    this.pictures.set(this.placed, this.frames)
    this.rooting.set(this.cuttings())
    this.placer = new FurnishPlacer(plan, this.finishes, this.glows, reducedMotion)
    this.plants = new IndoorPlants({
      plan,
      finishes: this.finishes,
      scene,
      walker: () => this.walker,
      screenAt: (at) => this.screenAt(at),
    })
    this.plants.set(farm.indoor_pots, this.taken())
    this.room.add(this.furnishing.group, this.pantry.group, this.pictures.group, this.rooting.group, this.placer.group, this.plants.group)
    this.lamps = this.fixtures.lamps.map(() => new THREE.PointLight(0xffc27a, 0, 7, 1.8))
    this.placeLights()
    const { width, depth } = extent(plan)
    this.sky.room(width, depth)
    stage.frame(new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(width, WALL_TALL, depth)))
    const door = entrance(plan)
    this.walker = new HeroWalker(
      interiorGround(plan, this.plants.blocked, this.stations()),
      door.inside,
      (rested) => {
        if (!rested) return
        this.faceTapped()
        this.plants.reach()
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
    this.aim(0, true)
  }

  private furnish() {
    const fixtures = this.interior.furnish(this.level, this.finishes, this.glows, this.dressed)
    this.furnished = merged(fixtures.group)
    if (fixtures.flames) this.furnished.add(fixtures.flames)
    if (fixtures.glazing) this.furnished.add(fixtures.glazing)
    this.room.add(this.furnished)
    return fixtures
  }

  // What the building shows of the farm's things, redrawn when they change: the shed's stored decorations on its
  // shelves, the season's pieces on the shop's displays.
  private restock() {
    const { goods } = this.interior
    if (!goods) return
    const keys = goods.keys(this.farm, this.season.season)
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

  // The placed pieces drawn, the pantry's jars on whichever of them are pantry shelves, and the pressings in the frames.
  private showPlaced() {
    const shown = this.shown()
    this.furnishing.set(shown)
    this.pantry.set(shown, this.jars)
    this.pictures.set(shown, this.frames)
  }

  // The cuttings rooting on the sill, which only the cottage's kitchen has.
  private cuttings() {
    return this.interior.plan.key === 'cottage' ? this.farm.rooting : []
  }

  setPantry(jars: PantryJar[]) {
    this.jars = jars
    this.pantry.set(this.shown(), jars)
  }

  setFrames(frames: PressedFrame[]) {
    this.frames = frames
    this.pictures.set(this.shown(), frames)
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
      inView: (at) => this.uncovered(this.screenAt(new THREE.Vector3(at.x, 0, at.y))) !== null,
    }
  }

  // The floor at the middle of the uncovered view.
  private middle() {
    const { x, y, w, h } = this.within(this.inset)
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
    this.showPlaced()
    this.rooting.set(this.cuttings())
    this.plants.set(farm.indoor_pots, this.taken())
    this.walker.setGround(interiorGround(this.interior.plan, this.plants.blocked, this.stations()))
    this.reach.stale()
  }

  // What the interact key can reach in here: what each station stands on, the doorway out, and the indoor pots.
  private reachable(): Target<InteriorAct>[] {
    const { outside } = entrance(this.interior.plan)
    return [
      ...this.stations().map(({ by, opens }) => ({ tiles: by, label: opensLabel(this.farm, opens), act: { at: by[0] } })),
      { tiles: [outside], label: 'Go outside', act: { at: outside } },
      ...this.plants.pots.map(({ pot, at }) => ({ tiles: [at], label: potLabel(this.farm, pot), act: { pot: pot.id } })),
    ]
  }

  // Over a pot's plant, or over the tile of the target nearest him.
  private hintAt({ tiles, act }: Target<InteriorAct>) {
    const pot = 'pot' in act && this.plants.pots.find((placed) => placed.pot.id === act.pot)
    if (pot) return new THREE.Vector3(pot.position.x, pot.position.y + 0.75, pot.position.z)
    const { x, y } = this.walker.tile
    const near = tiles.reduce((best, at) => (Math.hypot(at.x - x, at.y - y) < Math.hypot(best.x - x, best.y - y) ? at : best))
    return new THREE.Vector3(near.x + 0.5, 1.8, near.y + 0.5)
  }

  // The interact key acts on what he faces as a tap on it would, and opens the sheet of an indoor pot.
  act() {
    const target = this.reach.current
    if (!target || this.placer.placing || this.arranging) return
    if ('pot' in target.act) return bridge.emit('open-pot', target.act.pot)
    this.goTo(target.act.at)
  }

  // Where the way out shows, on the doorstep below the gardener's feet, while it is far enough inside the part of the
  // view nothing covers that no cover clips it. Otherwise it is an arrow pinned to the edge of that part, turned toward
  // the door.
  private doorAt() {
    const { outside } = entrance(this.interior.plan)
    const door = this.pixel(seen.set(outside.x + 0.5, 0, outside.y + 0.3).project(this.stage.camera))
    const { clear } = this
    if (this.uncovered(door, ARROW_INSET)) return { ...door, angle: null, clear }
    const { x, y, w, h } = this.within(this.inset)
    const cx = x + w / 2
    const cy = y + h / 2
    const dx = door.x - cx
    const dy = door.y - cy
    const reach = Math.min((w / 2 - ARROW_INSET) / Math.abs(dx), (h / 2 - ARROW_INSET) / Math.abs(dy))
    return { x: cx + dx * reach, y: cy + dy * reach, angle: Math.atan2(dy, dx) * (180 / Math.PI), clear }
  }

  // The part of the view nothing covers, on screen.
  private get clear(): ScreenBox {
    const { left, right, top, bottom } = this.inset
    const { width, height } = this.view
    return { left, right: width - right, top, bottom: height - bottom }
  }

  // A point on screen, if it is in the part of the view nothing covers, at least `margin` pixels inside it.
  private uncovered(spot: { x: number; y: number } | null, margin = 0) {
    const { left, right, top, bottom } = this.clear
    return spot && spot.x > left + margin && spot.x < right - margin && spot.y > top + margin && spot.y < bottom - margin ? spot : null
  }

  private pixel(seen: THREE.Vector3) {
    const { left, top, width, height } = this.view
    return { x: left + ((seen.x + 1) / 2) * width, y: top + ((1 - seen.y) / 2) * height }
  }

  private screenAt(at: THREE.Vector3) {
    const seen = at.clone().project(this.stage.camera)
    return Math.abs(seen.x) <= 1 && Math.abs(seen.y) <= 1 ? this.pixel(seen) : null
  }

  setFurnishMode(mode: FurnishMode | null) {
    this.placer.set(mode, this.roomNow())
    this.showPlaced()
  }

  setArranging(on: boolean) {
    this.arranging = on
  }

  // A press that drags: one on the preview while placing, or on a placed piece while arranging. A preview stays where a
  // tap or a drag put it, so the mouse can go to Place without taking it along.
  grab(clientX: number, clientY: number) {
    const hit = this.floorPoint(clientX, clientY)
    if (this.placer.placing) return hit !== null && this.placer.under({ x: hit.x, y: hit.z })
    if (!this.arranging || !hit) return false
    const id = this.furnishing.pick(this.raycaster.ray)
    if (id === null || !this.placer.grab(id, this.roomNow())) return false
    this.showPlaced()
    return true
  }

  drag(clientX: number, clientY: number) {
    const hit = this.floorPoint(clientX, clientY)
    if (hit) this.placer.follow({ x: hit.x, y: hit.z })
  }

  drop(commit: boolean) {
    this.placer.drop(commit)
  }

  furnishRefused(id: number) {
    this.placer.refused(id, this.roomNow())
  }

  setWeather(now: WeatherNow) {
    this.target = lookFor(now)
    this.temperature = now.temperature_f
  }

  setGround(ground: Underfoot) {
    this.underfoot = ground
  }

  // The camera fits the room to the view as it was first covered after the canvas took its size, and keeps that frame
  // through later changes in what covers it (cards, the Today panel, a phone's sheets, Arrange), panning only when he
  // would be hidden. A sheet open at the side, such as the Shop or the Shed on a laptop, slides the room clear of it.
  setInset(inset: ViewInset) {
    this.inset = inset
    if (this.rest) return
    this.rest = inset
    this.shot = null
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
    this.tapped = null
    this.walker.press(key)
  }

  release(key?: Direction) {
    this.walker.release(key)
  }

  tap(clientX: number, clientY: number) {
    const hit = this.floorPoint(clientX, clientY)
    if (this.placer.placing) return hit && this.placer.follow({ x: hit.x, y: hit.z })
    if (this.arranging) return bridge.emit('piece-picked', this.furnishing.pick(this.raycaster.ray))
    const jar = this.pantry.pick(this.raycaster.ray)
    if (jar) {
      this.named = { at: jar.at, until: this.time + LABEL_S }
      bridge.emit('jar-picked', jar.jar)
    }
    const cutting = this.rooting.pick(this.raycaster.ray)
    if (cutting) {
      this.named = { at: cutting.at, until: this.time + LABEL_S }
      bridge.emit('cutting-picked', cutting.cutting)
    }
    if (!hit) return
    const { at, pot } = this.meant(hit)
    if (pot && this.faces(pot.at)) return bridge.emit('open-pot', pot.pot.id)
    this.goTo(at)
    this.tapped = pot?.at ?? null
    if (!this.walker.moving && !this.walker.destination) this.faceTapped()
  }

  // The walk a tap on a pot began has ended, or there was none to make: beside the pot he turns to it, so the key hint
  // shows over it.
  private faceTapped() {
    const pot = this.tapped
    this.tapped = null
    if (!pot) return
    const { tile } = this.walker
    if (nextTo(tile, pot)) this.walker.turn(directionTo(tile, pot))
  }

  // Standing still beside the pot, turned to it, as the walk a tap on it began leaves him.
  private faces(pot: Point) {
    const { tile, moving, destination, heading } = this.walker
    return !moving && !destination && nextTo(tile, pot) && heading === directionTo(tile, pot)
  }

  private goTo(at: Point) {
    const goal = tapTarget(this.interior.plan, this.plants.blocked, at, this.stations())
    if (!goal) return
    const { tile } = this.walker
    const station = goal.x === tile.x && goal.y === tile.y && !this.walker.moving && this.stationAt(tile)
    if (station) return this.use(station)
    this.walkTo(goal)
  }

  // He walks out through the front door.
  walkOut() {
    this.walkTo(entrance(this.interior.plan).outside)
  }

  private walkTo(goal: Point) {
    this.walker.walkTo(interiorPath(this.interior.plan, this.plants.blocked, this.walker.tile, goal) ?? undefined, null)
  }

  // The floor tile a tap means, along the ray `floorPoint` has just cast: the one under it, or for a tap on a wall or
  // on something standing in the room, the floor just in front of it on the side the camera sees. With it, the
  // indoor pot the tap landed on, if it landed on one.
  private meant(floor: THREE.Vector3): { at: Point; pot: PlacedPot | null } {
    const tileOf = ({ x, z }: THREE.Vector3) => ({ x: Math.floor(x), y: Math.floor(z) })
    const [first] = this.raycaster.intersectObjects([this.walls, this.furnished, this.goods, this.furnishing.group, this.pantry.group, this.rooting.group, this.plants.group])
    if (!first || first.point.y <= FLOOR_TOP) return { at: tileOf(floor), pot: null }
    const { x, z } = first.point
    const apart = (from: { x: number; z: number }) => Math.hypot(from.x - x, from.z - z)
    const pot = this.plants.group.getObjectById(first.object.id)
      ? this.plants.pots.reduce((near, placed) => (apart(placed.position) < apart(near.position) ? placed : near))
      : null
    const back = this.raycaster.ray.direction.clone().setY(0).normalize()
    return { at: tileOf(first.point.addScaledVector(back, -IN_FRONT)), pot }
  }

  private floorPoint(clientX: number, clientY: number) {
    const { left, top, width, height } = this.view
    this.pointer.set(((clientX - left) / width) * 2 - 1, -((clientY - top) / height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointer, this.stage.camera)
    return this.raycaster.ray.intersectPlane(this.floor, new THREE.Vector3())
  }

  // A part of the view, in canvas pixels, inside the given cover.
  private within({ left, right, top, bottom }: ViewInset): View {
    const { width, height } = this.view
    return { x: left, y: top, w: Math.max(1, width - left - right), h: Math.max(1, height - top - bottom) }
  }

  // The part of the view the room is framed in: the resting one, narrowed by whatever sheet is open at the side.
  private framed() {
    return this.within({ ...(this.rest ?? this.inset), right: this.inset.right })
  }

  private floorFrame() {
    const { width, depth } = extent(this.interior.plan)
    return { left: -0.3, right: width + 0.3, top: -0.3 - WALL_TALL * Math.tan(TILT), bottom: depth + 0.6 }
  }

  // The floor framed whole, and its depth alone, in a view of one shape. Framing is worked out by trial, and a frame
  // asks for two shapes, the open view's and the resting one's, which change only as the view does: both are kept.
  // The depth alone runs from the back wall's top to the gardener standing at the front, and no higher, which would
  // leave a band of nothing above the wall.
  private shots(shape: number) {
    const kept = this.shotsKept.find((shot) => shot.shape === shape)
    if (kept) return kept
    const floor = this.floorFrame()
    const middle = (floor.left + floor.right) / 2
    const shot = {
      shape,
      whole: frameGround(floor, shape, HERO_TALL, 0.94, FOV, TILT),
      deep: framePoints(
        [
          { x: middle, y: WALL_TALL, z: floor.top + WALL_TALL * Math.tan(TILT) },
          { x: middle, z: floor.bottom },
          { x: middle, y: HERO_TALL, z: floor.bottom },
        ],
        shape,
        0.94,
        FOV,
        TILT,
      ),
    }
    this.shotsKept = [shot, ...this.shotsKept.slice(0, 1)]
    return shot
  }

  // The whole floor where it fits the resting view at the angle the camera keeps, and still, smaller, beside a sheet;
  // on a narrow screen, unless the plan is framed whole, the floor's whole depth fills the view, which pans from side to
  // side with the gardener and stops at the walls. The back wall's top shows where the ground beyond it would, and only the gardener stands tall at the
  // front, where the walls are cut low. Whatever covers the view now pans it just enough to keep him clear of it.
  framing(hero: Ground) {
    const { depth } = extent(this.interior.plan)
    const open = this.framed()
    const aspect = open.w / open.h
    const floor = this.floorFrame()
    const { whole, deep } = this.shots(aspect)
    const resting = this.within(this.rest ?? this.inset)
    const atRest = this.shots(resting.w / resting.h)
    const fitted = this.interior.plan.whole || atRest.whole.distance <= atRest.deep.distance * WHOLE_REACH
    const { distance } = fitted ? whole : deep
    const z = (fitted ? whole : deep).focus.z
    const [unit] = screenOf({ x: 1, z: depth }, { x: 0, z }, distance, aspect, FOV, TILT)
    const half = 1 / unit
    const x = fitted || half * 2 >= floor.right - floor.left ? whole.focus.x : THREE.MathUtils.clamp(hero.x, floor.left + half, floor.right - half)
    const focus = { x, z }
    const [nx, feet] = screenOf(hero, focus, distance, aspect, FOV, TILT)
    const [, head] = screenOf({ ...hero, y: HERO_TALL }, focus, distance, aspect, FOV, TILT)
    const pixel = (ndcX: number, ndcY: number) => ({ x: open.x + ((ndcX + 1) / 2) * open.w, y: open.y + ((1 - ndcY) / 2) * open.h })
    const at = pixel(nx, feet)
    const tall = at.y - pixel(nx, head).y
    const seen = this.within(this.inset)
    const kept = {
      x: Math.min(Math.max(at.x, seen.x + KEEP_CLEAR), seen.x + seen.w - KEEP_CLEAR),
      y: Math.min(Math.max(at.y, seen.y + KEEP_CLEAR + tall), seen.y + seen.h - KEEP_CLEAR),
    }
    if (kept.x === at.x && kept.y === at.y) return { focus, distance }
    const under = groundAt(focus, distance, aspect, [((kept.x - open.x) / open.w) * 2 - 1, 1 - ((kept.y - open.y) / open.h) * 2], FOV, TILT) ?? hero
    return { focus: { x: focus.x + hero.x - under.x, z: focus.z + hero.z - under.z }, distance }
  }

  tick(dt: number) {
    this.time += dt
    this.walker.tick(dt)
    if (this.placer.tick(dt)) this.showPlaced()
    this.plants.tick(dt)
    const before = this.look
    this.look = ease(before, this.target, dt)
    if (this.look.cloud !== before.cloud || this.look.storm !== before.storm)
      this.stage.setSky({ cloud: this.look.cloud, fog: 0, flash: 0, gloom: this.look.storm * 0.6 })
    const sun: SunPhase | undefined = this.stage.scene.userData.sun
    const still = reducedMotion()
    this.light(dt, sun, still)
    this.aim(dt, still)
    this.glow.material.opacity = still ? 0.5 : 0.42 + 0.16 * Math.sin(this.time * 2.2)
    bridge.emit('door-at', this.placer.placing || this.arranging ? null : this.doorAt())
    this.reach.show(this.walker.tile, this.walker.heading, (at) => this.pixel(seen.copy(at).project(this.stage.camera)))
    if (this.time < this.label) {
      const top = seen.copy(this.walker.body.position).setY(HERO_TALL + 0.3).project(this.stage.camera)
      const { left, top: y0, width, height } = this.view
      bridge.emit('home-at', { x: left + ((top.x + 1) / 2) * width, y: y0 + ((1 - top.y) / 2) * height })
    }
    if (this.named && this.time < this.named.until) bridge.emit('jar-at', this.pixel(seen.copy(this.named.at).project(this.stage.camera)))
  }

  private light(dt: number, sun: SunPhase | undefined, still: boolean) {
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
      flame.scale.y = still ? 1 : 0.85 + 0.15 * Math.sin(this.time * (9 + k * 3.1) + k * 2)
    })
    this.overhead.cloud = this.look.cloud
    this.overhead.fog = this.look.fog
    this.overhead.gloom = this.look.storm * 0.6
    this.sky.tick(dt, sun, this.overhead, windEast(this.look), still, this.stage.scene.userData.moon, this.stage.scene.userData.occasion)
    const hedgeColor = mixed(this.hedgeMaterial.color, this.hedgeTones, sun)
    const lying = lies(this.underfoot) ? 1 : this.look.snow
    hedgeColor.lerp(dulled.copy(SNOW).multiplyScalar(0.4 + 0.5 * (sun?.day ?? 1)), lying * 0.75)
    const [rime, glint] = frostFor(this.underfoot, glow)
    setFrost(Math.max(rime, lying), glint)
    this.rainMaterial.opacity = Math.min(1, this.look.rain * 1.1)
    this.snowMaterial.opacity = this.look.snow
    if (still) return
    const rain = this.rainMaterial.map
    const snow = this.snowMaterial.map
    if (rain) rain.offset.y += dt * 0.05 * this.look.rain
    if (snow) snow.offset.set(Math.sin(this.time * 0.4) * 0.05, snow.offset.y + dt * 0.12)
  }

  private aim(dt: number, still: boolean) {
    const { camera } = this.stage
    const { x: heroX, z: heroZ } = this.walker.body.position
    const goal = this.framing({ x: heroX, z: heroZ })
    const view = this.framed()
    const was = this.shot
    const to = (from: number | undefined, target: number) => (from === undefined || still ? target : approach(from, target, dt, 5))
    this.shot = {
      focus: { x: to(was?.focus.x, goal.focus.x), z: to(was?.focus.z, goal.focus.z) },
      distance: to(was?.distance, goal.distance),
      view: { x: to(was?.view.x, view.x), y: to(was?.view.y, view.y), w: to(was?.view.w, view.w), h: to(was?.view.h, view.h) },
    }
    const { focus, distance } = this.shot
    const { x, y, w, h } = this.shot.view
    const eye = eyeFor(focus, distance, TILT)
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(focus.x, 0, focus.z)
    camera.aspect = w / h
    camera.setViewOffset(w, h, -x, -y, this.view.width, this.view.height)
    camera.near = 0.3
    camera.far = distance * 4
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
  }

  dispose() {
    this.plants.dispose()
    this.resize.disconnect()
    this.walker.dispose()
    this.walker.body.removeFromParent()
    this.placer.dispose()
    this.furnishing.dispose()
    this.pantry.dispose()
    this.pictures.dispose()
    this.rooting.dispose()
    this.room.removeFromParent()
    disposeOwned(this.room)
    for (const material of [...Object.values(this.finishes), ...Object.values(this.glows), this.hedgeMaterial]) material.dispose()
    this.sky.dispose()
    setFrost(0, 0)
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

// What a pointer on the room is doing: pressed and not yet moved, which may still be a tap, or dragging a piece.
type Gesture = { kind: 'idle' } | { kind: 'press'; id: number; x: number; y: number; at: number } | { kind: 'drag'; id: number }

const IDLE: Gesture = { kind: 'idle' }

export function startInterior(
  theatre: Theatre,
  building: InteriorKey,
  farm: FarmOut,
  where: { latitude: number; longitude: number },
  start: { furnishing: FurnishMode | null; arranging: boolean; season: SeasonNow },
) {
  const { canvas } = theatre
  const stage = theatre.stage(where, { tone: INDOOR_LIGHT })
  const scene = new InteriorScene(stage, canvas, INTERIORS[building], farm, start.season)
  scene.setFurnishMode(start.furnishing)
  scene.setArranging(start.arranging)
  let latest = farm
  const stopTick = stage.onTick((dt) => scene.tick(dt))
  let gesture: Gesture = IDLE
  // A drag belongs to the pointer that began it until that pointer ends it; a press not yet moved gives way to a newer one.
  const down = (event: PointerEvent) => {
    if (event.button !== 0 || gesture.kind === 'drag') return
    gesture = { kind: 'press', id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp }
  }
  const move = (event: PointerEvent) => {
    if (gesture.kind === 'idle' || gesture.id !== event.pointerId) return
    if (gesture.kind === 'press') {
      const { id, x, y } = gesture
      if (Math.hypot(event.clientX - x, event.clientY - y) < TAP_SLOP || !scene.grab(x, y)) return
      canvas.setPointerCapture(id)
      gesture = { kind: 'drag', id }
    }
    scene.drag(event.clientX, event.clientY)
  }
  // A lifted pointer taps or puts down what it dragged. A cancelled one, or one whose capture was lost without an end,
  // never taps, and what it dragged goes back.
  const end = (event: PointerEvent, lifted: boolean) => {
    const current = gesture
    if (current.kind === 'idle' || current.id !== event.pointerId) return
    gesture = IDLE
    if (current.kind === 'drag') return scene.drop(lifted)
    if (lifted && isTap(event.clientX - current.x, event.clientY - current.y, event.timeStamp - current.at)) scene.tap(event.clientX, event.clientY)
  }
  const keys = walkKeys(scene)
  const menu = (event: Event) => event.preventDefault()
  const listening = new AbortController()
  const { signal } = listening
  canvas.addEventListener('pointerdown', down, { signal })
  canvas.addEventListener('pointermove', move, { signal })
  canvas.addEventListener('pointerup', (event) => end(event, true), { signal })
  canvas.addEventListener('pointercancel', (event) => end(event, false), { signal })
  canvas.addEventListener('lostpointercapture', (event) => end(event, false), { signal })
  canvas.addEventListener('contextmenu', menu, { signal })
  window.addEventListener('keydown', keys.down)
  window.addEventListener('keyup', keys.up)
  window.addEventListener('blur', keys.blur)
  const offs = [
    bridge.on('set-farm', (next) => {
      latest = next
      scene.setFarm(next)
    }),
    bridge.on('set-weather', (now) => scene.setWeather(now)),
    bridge.on('set-ground', (ground) => scene.setGround(ground)),
    bridge.on('set-view-inset', (inset) => scene.setInset(inset)),
    bridge.on('quest-answered', ({ potId, kind, care }) => scene.plants.visit(potId, kind, care)),
    bridge.on('quests-answered', ({ potIds, kind, care }) => potIds.forEach((potId) => scene.plants.visit(potId, kind, care))),
    bridge.on('resolve-visits', () => scene.plants.resolve()),
    bridge.on('celebrate', () => scene.celebrate()),
    bridge.on('show-upgrade', () => scene.showUpgrade()),
    bridge.on('retry-hero', () => scene.retryHero(latest)),
    bridge.on('set-furnish-mode', (mode) => scene.setFurnishMode(mode)),
    bridge.on('set-arranging', (on) => scene.setArranging(on)),
    bridge.on('furnish-refused', (id) => scene.furnishRefused(id)),
    bridge.on('walk-out', () => scene.walkOut()),
    bridge.on('act', () => scene.act()),
    bridge.on('set-pantry', (jars) => scene.setPantry(jars)),
    bridge.on('set-frames', (frames) => scene.setFrames(frames)),
  ]
  return () => {
    offs.forEach((off) => off())
    window.removeEventListener('keydown', keys.down)
    window.removeEventListener('keyup', keys.up)
    window.removeEventListener('blur', keys.blur)
    stopTick()
    scene.dispose()
    stage.dispose()
    listening.abort()
  }
}
