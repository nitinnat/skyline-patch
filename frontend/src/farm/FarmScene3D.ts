import * as THREE from 'three'
import type { Brood, CareAction, Celebrated, DueFirst, FarmOut, Stage as Growth, QuestKind, WeatherNow, Yard } from '../api/types'
import { sfx } from '../audio'
import { GreenhouseOnFarm } from '../greenhouse/exterior'
import { interiorFor } from '../interior/scenes'
import {
  addAmbientLife,
  animatePlantIn,
  createWeather,
  easeSpread,
  liftCloche,
  playGrowth,
  playLevelBurst,
  playWaterSplash,
  playReaction,
  popMarker,
  settleCloche,
  type Stage,
  type Theatre,
  type Weather,
} from '../world'
import type { CatHome } from '../world/cat'
import { addCat } from '../world/catBody'
import { addShedWatch, type Mice, shedSpots } from '../world/shedWatch'
import type { Habitat } from '../world/flock'
import { frostFor, type Ground, lies, setFrost } from '../world/frost'
import { createBroodLayer } from '../world/broodLayer'
import { hatching, placeBroods } from '../world/broods'
import { hostsOf } from '../world/hosts'
import { playMilestone } from '../world/milestone'
import { reducedMotion, sightOf } from '../world/motion'
import { onPlantModel } from '../world/plantModels'
import { type Flourish, playSeasonFlourish } from '../world/seasonFlourish'
import { grows } from '../world/plants/stage'
import { LITTER, lightTone, PETALS, type WorldLook, worldLook } from '../world/palette'
import { farmDay, monthOf, type SeasonNow } from '../world/season'
import { letGo } from '../world/shared'
import { CALM, createSky, type SkyBackdrop } from '../world/sky'
import { CLEAR, windEast } from '../world/weatherModel'
import { stickPiles } from '../wood/sticks'
import { BAT_KEYS, type BatKey } from '../world/bats'
import { BAT_VISITORS, FIREFLY_VISITOR } from '../world/visitors'
import { type Answered, bridge, type CellRect, type PlaceMode, type SkyGap, type ViewInset } from './bridge'
import { FARM_BUDGET } from './budget'
import {
  cellIn,
  fitsYard,
  groundYard,
  homeOf,
  plantable,
  potRect,
  type Rect,
  rectFrom,
  refusal,
  snapMove,
  type Spring,
  springFor,
  throwOf,
  yardAt,
} from './edit'
import { chimneyTop, cottage, type HomeLook, porchNook, upgradeModel } from './cottage'
import { liftClocheToWater } from './clocheLift'
import { playClearing } from './clearing'
import { claimShot, OpeningShot } from './establishing'
import { type Box, type CameraView, FarmCamera, groundBox, spanning, widened } from './farmCamera'
import { buildDrift, type Drift } from './drift'
import { createInput, type Drop, type Surface, type Thing } from './farmInput'
import { buildLand, drawnFrom, groundShadows, potModel, standBuilding } from './farmLand'
import { decoration } from './decorModels'
import { addHiveBees, beeWeather, hiveEntrances } from './hiveBees'
import { addHens } from './henBody'
import { coops } from './hens'
import { animalErrands, BESIDE, COOP_REACH } from './animalErrands'
import { playGrain } from './grain'
import { contactShadows, disposeOwned, Glow } from './farmModels'
import { FarmOverlay } from './farmOverlay'
import { centre, type FarmPlan, planFarm } from './farmPlan'
import { eyeFor, fogFor, FOV, frameGround, HERO_TALL, HORIZON, nearestFor } from './follow'
import {
  BUILDINGS,
  decorationAt,
  decorationDrop,
  benches,
  type Direction,
  findPath,
  freeForDecoration,
  type Interaction,
  within,
  owned,
  type Owned,
  panelAt,
  placeable,
  type Point,
  pointOf,
  spotKey,
  tapAction,
  tapRoute,
  trapped,
  nearestRoute,
  visitRoute,
} from './grid'
import { tendAt } from './tendAt'
import { FACING, fadesIn, farmGround, HeroWalker, legStep, STEP_S } from './heroWalker'
import { VISITORS } from '../world/visitors'
import { createWatch, watchRoute } from './watch'
import { farmTargets, Reach, type Target } from './interact'
import { changes, edgesBetween, layerOf, priceOf, type Spot, type Stroke, swatchOf, tilesBetween, tilesOnly, type Tool } from './landscape'
import { Landscape } from './landscapeModels'
import { BUILD_S, chimneySmoke, fireLit, type HomeEvent, type HomeState, homeStep, lanternLit, playDust, playRaise } from './home'
import { buildHomestead, doorOf } from './homestead'
import { isLamp, switchOff } from './lamps'
import { isAnimated, LivingDecorations, RIM, yawFor } from './living'
import { createBatField } from './batField'
import { buildMeadow, type Detail, overgrowthPlan, wetMeadow } from './meadow'
import { createFireflyField, fireflyHabitat } from './fireflyField'
import { buildFarmMeadow, type Meadows, meadowHosts, NO_MEADOWS } from './meadowPlot'
import { clientOf, screenOutline } from './outline'
import { PlaceGhost } from './placeGhost'
import { startSpot } from './placement'
import { RoundMark } from './roundMark'
import { heightOf, Sightline, sinkMarkers } from './sightline'
import { tierFor } from './slim'
import { chipYards } from './yardChip'
import { seatOf } from './trail'
import { footprint, type Size, turned, yawOf } from './turns'
import { BedFlash } from '../beds/bedFlash'
import { BedModels, bedGhost } from '../beds/bedModel'
import { bedOfDecoration, bedOfPot } from '../beds/layout'
import { POSTCARD } from './postcard'
import type { Placed } from './tour'
import { walkMap, walkSouth } from './treeShade'
import { frontOf } from './wildLand'
import { woodlandHosts } from './woodland'
import { yardKit } from './yardModels'
import { gatherAt } from '../workshop/gather'
import {
  act,
  actionFor,
  effectAt,
  heldShelter,
  nearestFirst,
  stance,
  touching,
  type QuestVisit,
  type Visit,
  type VisitState,
  withdrawn,
} from './visits'

const LIFT = 0.35
const COTTAGE = BUILDINGS.indexOf('cottage')
const SHED = BUILDINGS.indexOf('shed')
const BLOOMS = new Set(['daisy', 'buttercup', 'bluebell'])
const SETTLE_HOLD_MS = 300
const TOUR_SECONDS = 9
const TOUR_YARDS = 4
const CROSSFADE_SECONDS = 1.2

interface Lifted {
  potId: number
  yard: Yard
  start: Rect
  home: THREE.Vector3
  grab: [number, number]
  rect: Rect
  legal: boolean
  last: [number, number, number]
  velocity: [number, number]
}

interface Settling {
  model: THREE.Object3D
  x: Spring
  y: Spring
  z: Spring
  to: [number, number]
}

// A placed decoration picked up in Arrange, shown by a ghost while the farm leaves it out: `held` while it follows the
// pointer, `saving` while the spot it was dropped on saves, and `returning` while it glides back to where it stood.
interface Carried {
  ghost: PlaceGhost
  start: Point
  grab: Point
  at: Point
  step: 'held' | 'saving' | 'returning'
}

interface Selecting {
  yard: Yard
  from: Point
  rect: Rect
  legal: boolean
}

const sameBox = (a: Rect, b: Rect) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h

const GROWTH_LABEL = 2.6
const MOMENT_REACH = 1.6
const nearPot = ({ x, z }: THREE.Vector3) => ({
  left: x - MOMENT_REACH,
  right: x + MOMENT_REACH,
  top: z - MOMENT_REACH,
  bottom: z + MOMENT_REACH,
})
const HOME_LABEL = 3
const FIRST_LABEL = 3
const FIRST_FLOURISH: Record<DueFirst['kind'], Flourish> = { frost: 'frost', snow: 'winter', flower: 'spring', harvest: 'harvest' }
const flourishArea = ({ left, right, top, bottom }: ReturnType<typeof groundBox>) => ({ x: left, z: top, w: right - left, d: bottom - top })
const ROOF_TOP = 4.4
// The top of a yard's gate sign, the tallest thing on its fence line.
const YARD_TOP = 1.35
const growthBox = new THREE.Box3()
const growthAt = new THREE.Vector3()
const growthNdc = new THREE.Vector3()
const landAt = new THREE.Vector3()
const doorAt = new THREE.Vector3()
const creatureAt = new THREE.Vector3()
// How near a tap must land to a creature on screen to meet it, in CSS pixels.
const TAP_REACH = 32
// How near a cat must be, in tiles, for the interact key to call it with nothing else in reach, and for a tap on it.
const CALL = { near: 3, far: 10 }
// The meeting slots of the bats, which are no creatures of the flock.
const BAT_SLOTS: Record<BatKey, number> = { big_brown_bat: -2, eastern_red_bat: -3 }
// The meeting slot of the firefly swarm, which is no one creature of the flock.
const FIREFLIES = -1
const RIM_TURNS = [0.4, 2.5, 4.6]
const POND_SPOTS = [
  [-0.35, -0.3],
  [0.35, -0.25],
  [0.3, 0.35],
  [-0.3, 0.3],
]
// Where wildlife comes to each piece, across, up and out to the front of it as it stands unturned: over and through the
// trellis arch, at the nest box's hole and on its roof, before the bee hotel's tubes, along the log pile's top and on
// the feeder's platform.
const PIECE_SPOTS: Record<string, [number, number, number][]> = {
  trellis_arch: [[-0.44, 1.25, 0], [0, 2.2, 0], [0.44, 1.25, 0]],
  nest_box: [[0, 1.19, 0.15], [0, 1.37, 0]],
  bee_hotel: [[-0.1, 0.9, 0.2], [0.1, 0.9, 0.2]],
  log_pile: [[-0.2, 0.37, 0.02], [0.2, 0.36, -0.02], [0, 0.34, 0.19]],
  winter_feeder: [[-0.14, 1.22, 0], [0.14, 1.22, 0], [0, 1.22, 0.14]],
}

// Where frogs sit on a pond's bank, clear of its reeds.
const BANK_TURNS = [0.2, 1.3, 3.9, 5]
const SIDES = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

const boundsOf = (farm: FarmOut, low: number, high: number) =>
  new THREE.Box3(new THREE.Vector3(0, low, 0), new THREE.Vector3(farm.layout.width, high, farm.layout.height))

// The 3D farm: land, pots and decorations, the hero and the camera, composed from their own modules. It is the
// surface the input controller drives, and it owns the drag state (a lifted pot, a selection, settling pots).
export class FarmScene3D implements Surface {
  private farm: FarmOut
  private plan: FarmPlan
  private blocked = new Set<string>()
  private footing = new Set<string>()
  // The acts already sketched, as `key:act`, and the visitor he is watching, if any.
  private readonly book = new Set<string>()
  private readonly watch = createWatch(this.book)
  private placing: number | null = null
  private placeTurns = 0
  private ghost: PlaceGhost | null = null
  // A plant model one of the pots waits on has loaded, so the farm is drawn again on the next frame: once, however
  // many loaded since the last.
  private modelsLoaded = false
  private readonly stopModels = onPlantModel((url) => {
    if (drawnFrom(this.plan.pots, this.season, url)) this.modelsLoaded = true
  })
  // Stops the land clearing while `clearing`, and the upgrade being raised while it is.
  private stopClearing = () => {}
  private stopRaise = () => {}
  // Where a finger holds the ghost, from its corner tile, while it drags it.
  private grip: Point | null = null
  private carried: Carried | null = null
  // The farm that arrived with a ghost's spot saved, drawn once the ghost has landed there.
  private landing: FarmOut | null = null
  private editing = false
  private models = new Map<number, THREE.Object3D>()
  private stages = new Map<number, Growth>()
  private hovered: number | null = null
  private sheeted: number | null = null
  private sheetedDecoration: number | null = null
  private todaySheet = false
  private lifted: Lifted | null = null
  private selecting: Selecting | null = null
  private tool: Tool | null = null
  // The spots a landscaping stroke has painted so far, and the tile or grid corner it last reached.
  private stroke: { spots: Map<string, Spot>; last: Point } | null = null
  private landscape: Landscape
  private landscapeKey = ''
  private readonly settling = new Map<number, Settling>()
  private frozenUntil = 0
  private readonly glow = new Glow()
  private readonly living = new LivingDecorations(this.glow)
  private readonly beds = new BedModels()
  private readonly bedFlash = new BedFlash()
  private readonly sightline = new Sightline()
  private readonly greenhouse = new GreenhouseOnFarm(this.glow)
  private readonly inReach = new Reach(() => this.reachable(), (target) => this.hintAt(target))
  private boards: THREE.MeshStandardMaterial[] = []
  private life: ReturnType<typeof addAmbientLife> | null = null
  private readonly bats: ReturnType<typeof createBatField>
  private readonly fireflies: ReturnType<typeof createFireflyField>
  // The garden's latitude and today's date there, for the migrants passing over; none in the tests' scenes.
  private readonly passage?: { latitude: number; day: string }
  private bees: ReturnType<typeof addHiveBees> | null = null
  private hens: ReturnType<typeof addHens> | null = null
  private cats: ReturnType<typeof addCat>[] = []
  private shedWatch: ReturnType<typeof addShedWatch> | null = null
  private mice: Mice | null = null
  private readonly errands: ReturnType<typeof animalErrands>
  // The cats keep this object and reads its porch afresh each time, so building the porch moves it there.
  private readonly catPlace: CatHome = { sunny: [], porch: { x: 0, y: 0, z: 0 }, route: () => null }
  private home: HomeState
  private smoke: ReturnType<typeof chimneySmoke> | null = null
  private lit = 0
  private homestead: ReturnType<typeof buildHomestead> | null = null
  private weather: Weather | null = null
  private readonly sky: SkyBackdrop
  private weatherNow: WeatherNow | null = null
  private ground: Ground = 'mild'
  private land = new THREE.Group()
  private things = new THREE.Group()
  private decorations = new THREE.Group()
  private pickable: THREE.Object3D[] = []
  private shadows = contactShadows(0)
  private grounded: THREE.Object3D[] = []
  private readonly look: WorldLook
  private meadow: ReturnType<typeof buildMeadow>
  private meadowDetails: Detail[] = []
  private meadowKey = ''
  private meadows = NO_MEADOWS
  private overgrowth: ReturnType<typeof buildMeadow>
  private wild: ReturnType<typeof buildLand>['wild'] = new Map()
  private forest: THREE.InstancedMesh[] = []
  // Land clearing after it was bought, and the farm with it bought, drawn once it has cleared.
  private clearing: string | null = null
  private cleared: FarmOut | null = null
  private drift: Drift | null = null
  private time = 0
  private buildings: THREE.Object3D[] = []
  private targets: THREE.Object3D[] = []
  private landKey = ''
  private shownYard: number | null = null
  private shot: OpeningShot | null = null
  private overviewing = false
  private zoomLimit = { nearest: false, farthest: false }
  private view: DOMRect
  private readonly resize: ResizeObserver
  readonly camera: FarmCamera
  private readonly overlay = new FarmOverlay()
  private readonly asking = new RoundMark()
  private readonly walker: HeroWalker
  private visits: Visit[] = []
  private visiting: VisitState | null = null
  private rounding = false
  // The pot a round's stop is asking about.
  private stop: number | null = null
  private pending = false
  private grown: { potId: number; plantId: number }[] = []
  // The label floating over a growing plant or a cottage being built, while it shows.
  private floating: { event: 'growth-at' | 'home-at'; anchor: THREE.Vector3; until: number } | null = null
  private meeting: { slot: number; until: number } | null = null
  // The visitors already in the guide, once the page has read it.
  private known: string[] | null = null
  private broods: Brood[] = []
  private broodLayer: ReturnType<typeof createBroodLayer> | null = null
  // The raised butterflies already let out on the farm this visit.
  private readonly released = new Set<number>()
  private readonly cloches = new Map<number, boolean>()
  private flourish: ReturnType<typeof playSeasonFlourish> | null = null
  private veil: HTMLCanvasElement | null = null
  private readonly raycaster = new THREE.Raycaster()
  private readonly pointer = new THREE.Vector2()
  private readonly floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
  onLost = () => {}

  constructor(
    private readonly stage: Stage,
    private readonly canvas: HTMLCanvasElement,
    farm: FarmOut,
    private readonly season: SeasonNow,
    where: Where | null = null,
  ) {
    this.bats = createBatField(stage.scene, where, 1.6)
    this.fireflies = createFireflyField(stage.scene, where, 1.6)
    if (where) this.passage = { latitude: where.latitude, day: farmDay(where.timezone) }
    this.look = worldLook(season.mix)
    this.sky = createSky(lightTone(season.mix))
    this.meadow = buildMeadow([], this.look)
    this.overgrowth = buildMeadow([], this.look)
    this.landscape = new Landscape(this.look)
    this.farm = farm
    this.plan = planFarm(farm)
    this.home = { kind: 'shown', level: farm.home_level }
    this.view = canvas.getBoundingClientRect()
    this.resize = new ResizeObserver(() => (this.view = canvas.getBoundingClientRect()))
    this.resize.observe(canvas)
    this.camera = new FarmCamera(() => this.view)
    this.walker = new HeroWalker(
      farmGround(farm, this.blocked),
      pointOf(farm.layout.spawn),
      (rested) => {
        if (this.placing !== null) this.retint()
        if (!rested) return
        this.overlay.walkTo(undefined)
        this.reach()
        if (this.watch.state.kind === 'going') this.sitToWatch()
        this.errands.rested()
      },
      (interaction) => this.interact(interaction),
    )
    this.errands = animalErrands({
      hero: this.walker.body,
      act: (action, face) => this.walker.act(action, { at: this.walker.body.position, face }),
      walkTo: (at) => {
        const route = tapRoute(this.farm, this.blocked, this.walker.tile, { x: Math.floor(at.x), y: Math.floor(at.z) }, this.footing)
        if (!route) return false
        this.camera.follow()
        this.walker.walkTo(route, null, STEP_S.hurry)
        this.overlay.walkTo(this.walker.destination)
        return true
      },
      scatter: (from) => this.hens?.scatter(from, COOP_REACH) ?? null,
      listen: (at) => this.bees?.listen(at),
      grain: (to, tosses) => playGrain(this.stage.scene, this.walker.body, to, tosses),
      sound: (name) => sfx.play(name),
      openHive: () => bridge.emit('interact', { kind: 'hive' }),
    })
    this.walker.load({ outfit: farm.outfit, beard: farm.beard })
    const { scene } = stage
    this.sky.horizon(HORIZON.edge, HORIZON.haze)
    scene.add(this.sky.backdrop, this.land, this.landscape.group, this.things, this.decorations, this.living.group, this.greenhouse.group, this.bedFlash.mesh, this.walker.body, this.overlay.group)
    this.overlay.group.add(this.asking.mesh)
    this.draw()
    this.walker.stand(this.walker.tile)
  }

  // What he comes to rest at: a building with an inside takes him in, anything else is the page's to open. On the way
  // to a far door the fade takes him in while he walks on.
  private interact(interaction: Interaction | null, walking = false) {
    const bench = interaction?.kind === 'bench' && benches(this.farm).find(({ key }) => key === interaction.key)
    if (bench) return this.walker.sit(seatOf(bench))
    const inside = interiorFor(interaction)
    if (!inside) return bridge.emit('interact', interaction)
    if (this.placing !== null || this.editing) return
    this.cancelVisits()
    if (!walking) this.walker.stop()
    bridge.emit('enter-building', inside)
  }

  // Back out of a building: he stands on its doorstep facing out, under the farm view he went in from, or else the home
  // view. A door tap leaves the view where it was while he walks in.
  arriveAt(tile: Point, view?: CameraView) {
    this.walker.stand(tile, FACING.down)
    if (view) this.camera.resume(view)
    else this.frameHome()
  }

  retryHero() {
    if (!this.walker.loaded) this.walker.load({ outfit: this.farm.outfit, beard: this.farm.beard })
  }

  setFarm(farm: FarmOut) {
    const held = this.ghost?.held
    if (this.ghost && held) {
      const saved = farm.decorations.find(({ id }) => id === this.ghost?.id)
      if (saved?.x === held.x && saved.y === held.y) this.ghost.send({ type: 'land' })
      else if (this.placing === null) this.ghost.send({ type: 'leave' })
    }
    this.carryThrough(farm)
    if (this.ghost?.phase.kind === 'land' || this.carried?.ghost.phase.kind === 'land') {
      this.landing = farm
      this.frameGhost()
      return
    }
    if (this.clearing) {
      this.cleared = farm
      return
    }
    this.farm = farm
    this.plan = planFarm(farm)
    this.reconcile(this.visiting ? [this.visiting.visit, ...this.visits] : this.visits)
    this.draw()
    if (this.cats.length !== farm.animals.cat) this.placeCats()
    this.sendHome({ type: 'farm', level: farm.home_level })
    if (trapped(farm, this.blocked, this.walker.tile)) {
      this.cancelVisits()
      this.walker.stand(pointOf(farm.layout.spawn))
    } else if (this.visiting?.phase === 'walking') this.reroute(this.visiting.visit)
  }

  // A held ghost outlasts its placement until the next farm says whether it landed.
  setPlaceMode(mode: PlaceMode | null) {
    this.placing = mode?.id ?? null
    this.placeTurns = mode?.turns ?? 0
    const chosen = owned(this.farm).find(({ decoration }) => decoration.id === this.placing)
    const { x, y } = chosen?.decoration ?? { x: null, y: null }
    this.overlay.setMoving(x !== null && y !== null ? { x, y } : null)
    const ghost = this.ghost
    if (ghost && ghost.id !== this.placing && ghost.aiming) ghost.send({ type: 'leave' })
    if (ghost && this.placing !== null && (ghost.id !== this.placing || ghost.phase.kind === 'leave')) this.finishGhost()
    if (this.ghost?.id === this.placing) {
      this.ghost.send(mode?.at ? { type: 'hold', at: mode.at } : { type: 'release' })
      if (this.ghost.aiming) this.ghost.turn(this.placeTurns)
      this.frameGhost()
    }
    this.retint()
    if (!this.ghost) bridge.emit('place-aim', null)
  }

  private ghostModel({ decoration: { id }, item }: Owned) {
    const { key } = item
    const shown = bedOfDecoration(this.farm, id) ? bedGhost(item) : isAnimated(key) ? this.living.preview(key) : null
    shown?.traverse((part) => (part.castShadow = key !== 'stepping_stone'))
    const model = shown ?? decoration(key, this.glow)
    this.stage.scene.add(model)
    return model
  }

  private summon(id: number) {
    const chosen = owned(this.farm).find(({ decoration }) => decoration.id === id)
    const spot = chosen && this.spot(chosen.item)
    if (!chosen || !spot) return
    const model = this.ghostModel(chosen)
    this.ghost = new PlaceGhost(id, chosen.item, model, spot, reducedMotion(), { turns: this.placeTurns })
    const { w, h } = this.ghost.size
    this.camera.reveal({ x: spot.x - 1, y: spot.y - 1, w: w + 2, h: h + 2 })
  }

  private disposeGhost(ghost: PlaceGhost) {
    ghost.model.removeFromParent()
    if (!isAnimated(ghost.item.key)) disposeOwned(ghost.model)
  }

  private dropGhost() {
    if (this.ghost) this.disposeGhost(this.ghost)
    this.ghost = null
  }

  private finishGhost() {
    this.dropGhost()
    const landed = this.landing
    this.landing = null
    if (landed) this.setFarm(landed)
  }

  private spot(item: Size) {
    const { x, z } = this.camera.centre()
    const free = this.plan.ground.grass.filter((at) => this.placeableHere(at))
    return startSpot(free, (at) => footprint(item, at, this.placeTurns), { x, y: z }, this.walker.tile)
  }

  private placeableHere(tile: Point) {
    const { farm, walker, placing, placeTurns, footing } = this
    return placing !== null && placeable(farm, walker.tile, tile, placing, placeTurns, footing)
  }

  // With a landscaping swatch in hand, a resting mouse shows the spot a press would paint. A piece being placed stays
  // where a click or a drag put it.
  aim(clientX: number, clientY: number) {
    if (!this.brushing() || this.stroke) return
    const at = this.brushPoint(clientX, clientY)
    const spots = at && this.tool ? this.spotsTo(this.tool, at, at) : []
    if (this.tool) this.overlay.setStroke(spots, swatchOf(this.tool), 0.35)
  }

  // A press on the ghost, or a tile or two round a small one, takes hold of it to drag.
  grabPreview(clientX: number, clientY: number) {
    const ghost = this.ghost
    const tile = this.tileUnder(clientX, clientY)
    if (!ghost?.aiming || !tile) return false
    const { x, y } = ghost.target
    const { w, h } = ghost.size
    const reach = w * h === 1 ? 1 : 0
    if (!within({ x: x - reach, y: y - reach, w: w + 2 * reach, h: h + 2 * reach }, tile)) return false
    this.grip = { x: x - tile.x, y: y - tile.y }
    return true
  }

  // The ghost follows the pointer: held where it was grabbed, or centred under a tap or a resting mouse.
  steer(clientX: number, clientY: number) {
    const ghost = this.ghost
    const tile = this.tileUnder(clientX, clientY)
    if (!ghost?.aiming || !tile) return
    const { w, h } = ghost.size
    const grip = this.grip ?? { x: -Math.floor((w - 1) / 2), y: -Math.floor((h - 1) / 2) }
    const { width, height } = this.farm.layout
    const at = {
      x: THREE.MathUtils.clamp(tile.x + grip.x, 0, width - w),
      y: THREE.MathUtils.clamp(tile.y + grip.y, 0, height - h),
    }
    if (at.x !== ghost.target.x || at.y !== ghost.target.y) this.aimAt(at)
  }

  private aimAt(tile: Point | null) {
    if (!this.ghost?.aiming) return
    if (tile) this.ghost.aim(tile)
    this.frameGhost(tile !== null)
    bridge.emit('place-aim', tile && { at: tile, fits: this.placeableHere(tile) })
  }

  // The frame under the ghost's spot, green where it fits and red where it does not, and an arch turned the way it
  // would stand there.
  private frameGhost(shown = true) {
    const ghost = this.ghost
    if (!ghost || ghost.phase.kind !== 'hover' || !shown) return this.overlay.setAim(null)
    this.face(ghost)
    this.overlay.setAim({ ...ghost.target, ...ghost.size }, Boolean(ghost.held) || this.placeableHere(ghost.target))
  }

  private face({ model, item, target, turns }: PlaceGhost) {
    model.rotation.y = yawFor(this.farm, { key: item.key, tile: target, turns })
  }

  // A bought upgrade waits for its reward moment, which calls `showUpgrade`.
  holdHome() {
    this.sendHome({ type: 'hold' })
  }

  showUpgrade(level: number) {
    this.sendHome({ type: 'show', level })
  }

  private sendHome(event: HomeEvent) {
    const before = this.home
    this.home = homeStep(before, event)
    if (this.home.kind === 'building' && before.kind !== 'building') this.buildUpgrade(this.home.to)
    else if (this.home.level !== before.level) this.rebuildCottage()
  }

  private homeLook(): HomeLook {
    return { level: this.home.level, season: this.season.season }
  }

  private buildUpgrade(level: number) {
    const building = this.plan.buildings[COTTAGE]
    const anchor = new THREE.Vector3(building.x, ROOF_TOP, building.z)
    this.floating = { event: 'home-at', anchor, until: this.time + BUILD_S + HOME_LABEL }
    const { x, y, w, h } = this.farm.layout.cottage
    this.camera.lookAt([{ x, y: y - 2, w, h: h + 3 }], reducedMotion())
    if (reducedMotion()) return this.sendHome({ type: 'built' })
    const part = standBuilding(upgradeModel(building, this.glow, { ...this.homeLook(), level }), building, this.farm)
    this.stage.scene.add(part)
    playDust(this.stage.scene, new THREE.Box3().setFromObject(part))
    const stop = playRaise(part, () => {
      this.stopRaise = () => {}
      disposeOwned(part)
      this.sendHome({ type: 'built' })
    })
    this.stopRaise = () => {
      stop()
      disposeOwned(part)
    }
  }

  private rebuildCottage() {
    const old = this.buildings[COTTAGE]
    this.glow.forgetLights(old)
    old.removeFromParent()
    disposeOwned(old)
    const building = this.plan.buildings[COTTAGE]
    const model = standBuilding(cottage(building, this.glow, this.homeLook()), building, this.farm)
    this.land.add(model)
    this.buildings[COTTAGE] = model
    this.targets = this.targets.map((target) => (target === old ? model : target))
    this.settleHome()
  }

  // The chimney smoke and the cat's porch, for the cottage as it is drawn.
  private settleHome() {
    this.smoke?.dispose()
    this.smoke = this.home.level >= 3 ? chimneySmoke(chimneyTop(this.plan.buildings[COTTAGE])) : null
    if (this.smoke) this.stage.scene.add(this.smoke.mesh)
    Object.assign(this.catPlace, this.catHome())
  }

  setWeather(now: WeatherNow) {
    this.weatherNow = now
    this.weather?.set(now)
    this.life?.feel(now.temperature_f, now.dry_days, now.yesterday_wind_deg)
    this.bats.feel(now.temperature_f)
  }

  setGround(ground: Ground) {
    this.ground = ground
    this.weather?.lie(lies(ground))
  }

  private setGlow(level: number) {
    this.glow.set(level)
    this.landscape.glow(level)
    for (const board of this.boards) board.emissiveIntensity = 0.12 + 0.6 * level
  }

  // The page's answer to a move: a refused move springs the pot back to the cell the farm has for it at once; an
  // accepted one stays where it was dropped until the next farm draws it there for good.
  moveResult(potId: number, ok: boolean) {
    const model = this.models.get(potId)
    const pot = this.farm.pots.find(({ id }) => id === potId)
    if (ok || !model || !pot || this.lifted?.potId === potId) return
    const { x, y, z } = model.position
    this.settling.set(potId, {
      model,
      x: { value: x, velocity: 0 },
      y: { value: y, velocity: 0 },
      z: { value: z, velocity: 0 },
      to: homeOf(pot),
    })
  }

  // The page's answer to a decoration's move: a refused one glides back to where it stood.
  decorationResult(id: number, ok: boolean) {
    const carried = this.carried
    if (ok || carried?.ghost.id !== id || carried.step !== 'saving') return
    this.carryBack(carried)
  }

  // From the moment a pot or decoration is lifted or a selection starts until a dropped pot has settled, plus a
  // breath, the camera does not move at all.
  private get frozen() {
    return Boolean(
      this.lifted ||
        this.carried?.step === 'held' ||
        this.selecting ||
        this.settling.size ||
        performance.now() < this.frozenUntil,
    )
  }

  setInset(inset: ViewInset) {
    this.camera.setInset(inset, this.frozen)
  }

  setSkyGap(gap: SkyGap) {
    this.sky.gap(gap, this.view.width, this.view.height)
  }

  noteSheet(potId: number | null) {
    this.sheeted = potId
    this.camera.noteSheet(this.sheetSubject(), this.sheetTall())
    this.overlay.select(this.selectedBox())
  }

  // The phone's Today sheet frames his yards in the strip above it, as a pot sheet does its pot; a pot opened from it
  // takes over, keeping the view from before Today to come back to.
  noteToday(open: boolean) {
    this.todaySheet = open
    this.camera.noteSheet(this.sheetSubject(), this.sheetTall())
  }

  private sheetSubject() {
    const yards = chipYards(this.farm)
    return this.potBox() ?? (this.todaySheet && yards.length ? spanning(yards) : null)
  }

  private sheetTall() {
    const model = this.sheeted === null ? undefined : this.models.get(this.sheeted)
    return model ? heightOf(model) : 0
  }

  noteDecorationSheet(id: number | null) {
    this.sheetedDecoration = id
    this.camera.noteSheet(this.decorationBox())
    this.overlay.select(this.selectedBox())
  }

  private potBox() {
    const pot = this.farm.pots.find(({ id }) => id === this.sheeted)
    return pot ? { x: pot.tile_x, y: pot.tile_y, w: pot.w, h: pot.h } : null
  }

  private decorationBox() {
    const placed = owned(this.landing ?? this.farm).find(({ decoration }) => decoration.id === this.sheetedDecoration)
    const { x, y, turns } = placed?.decoration ?? { x: null, y: null, turns: 0 }
    return placed && x !== null && y !== null ? { x, y, ...turned(placed.item, turns) } : null
  }

  // The pot or decoration whose sheet or action bar is open, ringed on the ground.
  private selectedBox() {
    return this.potBox() ?? this.decorationBox()
  }

  frameHome() {
    const arranged = this.editing && this.arrangedYard()
    this.camera.lookAt(arranged ? [arranged] : () => this.homeView(), true)
  }

  // The first open of a garden day eases from a wide shot of the whole farm down to the home view. Reduced motion, a
  // later open that day and arranging open at the home view straight away. The yard switch names the opening view's
  // yard from the start.
  open(timezone: string) {
    if (this.editing || reducedMotion() || !claimShot(timezone)) this.frameHome()
    else {
      this.camera.overview(() => this.overviewBoxes(), true)
      this.shot = new OpeningShot(this.camera, () => this.homeView())
    }
    this.yardInView()
  }

  private homeView(): Box[] {
    const { layout } = this.farm
    const yards = layout.yards.length ? layout.yards : [{ x: layout.spawn[0], y: layout.spawn[1], w: 1, h: 1, area_id: 0 }]
    if (this.camera.aspect() < 1) {
      const score = (yard: Yard) => {
        const pots = this.farm.pots.filter((pot) => yardAt(this.farm, { x: pot.tile_x, y: pot.tile_y }) === yard)
        return [pots.reduce((sum, pot) => sum + pot.open_quest_kinds.length, 0), pots.length]
      }
      const [first] = [...layout.yards].sort((a, b) => {
        const [qa, pa] = score(a)
        const [qb, pb] = score(b)
        return qb - qa || pb - pa
      })
      if (first) return [widened(first)]
    }
    const plain = [...yards, { ...this.walker.tile, w: 1, h: 1 }]
    const wide = [...plain, ...BUILDINGS.map((name) => layout[name])]
    const fits = this.camera.frame(wide).distance <= this.camera.frame(plain).distance * 1.25
    return fits ? wide : plain
  }

  // Every yard, building and owned decoration on the farm: what the opening shot and Overview frame on a wide screen.
  private farmBoxes(): Box[] {
    const { layout } = this.farm
    const decorations = owned(this.farm).flatMap(({ decoration: { x, y, turns }, item }) =>
      x === null || y === null ? [] : [{ x, y, ...turned(item, turns) }],
    )
    return [...layout.yards, ...BUILDINGS.map((name) => layout[name]), ...decorations]
  }

  // A press, a drag, a key, a zoom or a visit takes the camera from the opening shot, which lands on the home view at
  // once, and from Overview.
  private takeOver() {
    if (this.shot) {
      this.shot = null
      this.frameHome()
    }
    this.overviewing = false
  }

  // The season's turn: a slow pan from high over the farm past each yard to the opening view, under the season's
  // flourish. With reduced motion the opening view crossfades in instead. The page hears `tour-ended`, with the
  // postcard, or null when no picture could be taken, when it is over or skipped.
  seasonTour() {
    this.overviewing = false
    const end = this.camera.framing(this.homeView())
    const yards = [...this.farm.layout.yards].sort((a, b) => a.x + a.y - (b.x + b.y)).slice(0, TOUR_YARDS)
    const sights = yards.map((yard) => this.camera.framing([widened(yard)]))
    const box = this.yardsBox()
    const opening = { focus: { x: (box.left + box.right) / 2, z: (box.top + box.bottom) / 2 }, distance: end.distance * 1.45 }
    this.flourish?.dispose()
    this.flourish = playSeasonFlourish(this.stage.scene, this.season.season, flourishArea(box))
    if (reducedMotion()) return this.crossfade(end)
    this.camera.tour({ stops: [opening, ...sights, end], seconds: TOUR_SECONDS })
  }

  private yardsBox() {
    return groundBox(this.farm.layout.yards.length ? this.farm.layout.yards : this.farmBoxes())
  }

  // One of the garden's firsts of the year: its flourish over the yards where the camera already is, named over the
  // cottage.
  showFirst(kind: DueFirst['kind']) {
    this.flourish?.dispose()
    this.flourish = playSeasonFlourish(this.stage.scene, FIRST_FLOURISH[kind], flourishArea(this.yardsBox()))
    const building = this.plan.buildings[COTTAGE]
    this.floating = { event: 'home-at', anchor: new THREE.Vector3(building.x, ROOF_TOP, building.z), until: this.time + FIRST_LABEL }
  }

  // A scene built while the page's moment was up never started the pan, and answers a skip all the same.
  skipTour() {
    if (this.camera.touring) {
      this.flourish?.end()
      this.camera.endTour()
    }
    this.tourEnded()
  }

  // Holds the opening view while a picture of the view before it fades away over it.
  private crossfade(end: Placed) {
    const veil = this.stage.snapshot(this.stage.camera, this.canvas.width, this.canvas.height)
    this.camera.tour({ stops: [end], seconds: CROSSFADE_SECONDS })
    if (!veil) return
    veil.className = 'pointer-events-none absolute inset-0 size-full transition-opacity duration-[1200ms] ease-(--ease-in-out)'
    this.canvas.after(veil)
    this.veil = veil
    requestAnimationFrame(() => (veil.style.opacity = '0'))
  }

  private tourEnded() {
    this.veil?.remove()
    this.veil = null
    bridge.emit('tour-ended', this.postcard())
  }

  // A picture of the cottage and every yard with nothing of the game's own over it, at the postcard's fixed size, the
  // same whatever the screen shows.
  // The whole farm, or close on one pot for a milestone.
  postcard(potId?: number) {
    const { cottage, yards } = this.farm.layout
    const aspect = POSTCARD.width / POSTCARD.height
    const pot = potId === undefined ? undefined : this.models.get(potId)
    const { focus, distance } = pot
      ? frameGround(nearPot(pot.position), aspect, new THREE.Box3().setFromObject(pot).max.y)
      : frameGround(groundBox([cottage, ...yards]), aspect)
    const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.3, distance * 6)
    const eye = eyeFor(focus, distance)
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(focus.x, 0, focus.z)
    camera.updateMatrixWorld()
    tierFor(camera, distance / nearestFor(aspect))
    const marks = pot ? [...this.models.values()].flatMap(({ userData }) => userData.marker ?? []) : []
    return this.stage.snapshot(camera, POSTCARD.width, POSTCARD.height, {
      hide: [this.overlay.group, ...marks],
      fogFrom: [distance * 1.5, distance * 4],
    })
  }

  // Eases to one yard, framed whole in the uncovered area as Arrange frames it; the page's yard switcher sends this. A
  // pan under way keeps the camera, and the switch is told the yard still in view.
  focusYard(areaId: number) {
    const yard = chipYards(this.farm).find(({ area_id }) => area_id === areaId)
    if (this.camera.panning && this.shownYard !== null) return bridge.emit('yard-focused', this.shownYard)
    if (!yard || this.camera.panning) return
    this.camera.lookAt([widened(yard)], false)
    this.reportYard(areaId)
  }

  // The yard Arrange works on: the one last shown, or else the one nearest the middle of the view.
  private arrangedYard() {
    const { yards } = this.farm.layout
    return yards.find(({ area_id }) => area_id === this.shownYard) ?? this.nearestYard()
  }

  // Overview glides out to the whole farm; a second press brings the gardener back, as Find me does.
  overview() {
    if (this.overviewing) return this.findHero()
    this.wholeFarm()
  }

  private wholeFarm() {
    this.overviewing = true
    this.camera.overview(() => this.overviewBoxes(), reducedMotion())
  }

  // The whole farm, or on a portrait screen the yards and the cottage, which leave out the far shop rather than shrink.
  private overviewBoxes(): Box[] {
    const { yards, cottage } = this.farm.layout
    return this.camera.aspect() < 1 ? [...yards, cottage] : this.farmBoxes()
  }

  findHero() {
    this.overviewing = false
    this.camera.findHero()
  }

  zoomBy(ratio: number) {
    this.takeOver()
    const { left, top, width, height } = this.view
    this.camera.zoomAt(left + width / 2, top + height / 2, ratio, this.frozen)
  }

  private reportYard(areaId: number) {
    if (areaId === this.shownYard) return
    this.shownYard = areaId
    bridge.emit('yard-focused', areaId)
  }

  // The yard nearest the middle of the uncovered area, told to the page when the view comes to rest. Through the
  // opening shot it is the yard the shot comes down to.
  private yardInView() {
    const home = this.shot && spanning(this.homeView())
    const nearest = home
      ? this.camera.nearest(chipYards(this.farm), { x: home.x + home.w / 2, z: home.y + home.h / 2 })
      : this.nearestYard()
    if (nearest) this.reportYard(nearest.area_id)
  }

  private nearestYard() {
    return this.camera.nearest(chipYards(this.farm))
  }

  private potUnder(clientX: number, clientY: number, tile: Point | null) {
    const picked = this.stage.pick(clientX, clientY, [...this.models.values()].filter((model) => !this.sightline.seesThrough(model)))
    if (picked) return Number(picked.userData.potId)
    return (tile && this.farm.pots.find(({ tiles }) => tiles.some(([x, y]) => x === tile.x && y === tile.y))?.id) ?? null
  }

  // A pot anywhere, or in Arrange a placed decoration.
  thingUnder(clientX: number, clientY: number): Thing | null {
    const tile = this.tileUnder(clientX, clientY)
    const potId = this.potUnder(clientX, clientY, tile)
    const bed = potId !== null && this.editing ? bedOfPot(this.farm, potId) : undefined
    if (bed) return { kind: 'decoration', id: bed.decoration_id }
    if (potId !== null) return { kind: 'pot', id: potId }
    if (!this.editing) return null
    const picked = this.stage.pick(clientX, clientY, this.pickable)
    const id = picked ? Number(picked.userData.decorationId) : tile && decorationAt(this.farm, tile)
    return id === null ? null : { kind: 'decoration', id }
  }

  tileUnder(clientX: number, clientY: number): Point | null {
    const hit = this.floorPoint(clientX, clientY)
    return hit && { x: Math.floor(hit.x), y: Math.floor(hit.z) }
  }

  plantable(tile: Point) {
    return plantable(this.farm, this.walker.tile, tile, this.footing)
  }

  gatherUnder(clientX: number, clientY: number) {
    const tile = this.tileUnder(clientX, clientY)
    return gatherAt(this.farm, this.meadows, this.potUnder(clientX, clientY, tile), tile)
  }

  visitorUnder(clientX: number, clientY: number) {
    if (!this.life || this.editing || this.placing !== null) return null
    const slot = this.life.creatures.findIndex((c) => {
      if (c.shown < 1 || c.mode === 'leaving') return false
      const { x, y } = this.toClient(creatureAt.set(c.x, c.y, c.z))
      return Math.hypot(x - clientX, y - clientY) < TAP_REACH
    })
    return slot < 0 ? null : { slot, key: VISITORS[this.life.creatures[slot].visitor].key }
  }

  // He walks to the nearest spot he can watch the visitor from without startling it, and sits down on the grass.
  watchVisitor(slot: number) {
    const c = this.life?.creatures[slot]
    if (!c || c.mode === 'leaving' || c.mode === 'away') return
    const route = watchRoute(this.farm, this.blocked, this.walker.tile, c)
    if (!route) return bridge.emit('watch-ended', 'unreachable')
    this.cancelVisits()
    this.camera.follow()
    this.watch.start(slot, c)
    this.walker.walkTo(route, null)
    this.overlay.walkTo(this.walker.destination)
    if (!route.length && !this.walker.moving) this.sitToWatch()
  }

  setSketched(keys: string[]) {
    this.book.clear()
    for (const key of keys) this.book.add(key)
  }

  private sitToWatch() {
    const c = this.watch.state.kind === 'going' && this.life?.creatures[this.watch.state.slot]
    if (!c) return
    const { x, z } = this.walker.body.position
    this.walker.sit({ at: { x, z }, face: Math.atan2(c.x - x, c.z - z) }, true)
    this.watch.sit()
  }

  private endWatch() {
    if (this.watch.state.kind === 'idle') return
    this.watch.end()
    bridge.emit('watch-ended', 'walked')
  }

  private stepWatch(dt: number) {
    const { state } = this.watch
    const c = state.kind !== 'idle' && this.life?.creatures[state.slot]
    if (!c) return
    const step = this.watch.step(c, dt)
    if (step?.kind === 'gone') return bridge.emit('watch-ended', 'left')
    if (step) bridge.emit('sketched', { key: step.key, act: step.act })
    if (this.watch.state.kind !== 'watching') return
    this.walker.faceTowards(c.x, c.z)
    bridge.emit('watch-at', { ...this.toClient(creatureAt.set(c.x, c.y + 0.3, c.z)), ring: this.watch.ring })
  }

  buildingUnder(clientX: number, clientY: number) {
    return this.stage.pick(clientX, clientY, this.buildings) !== null
  }

  lampUnder(clientX: number, clientY: number) {
    if (this.editing) return null
    const picked = this.stage.pick(clientX, clientY, this.pickable)
    const lamp = picked && this.plan.decorations.find(({ id, key }) => id === picked.userData.decorationId && isLamp(key))
    return lamp ? { id: lamp.id, lit: lamp.lit } : null
  }

  hover(potId: number | null) {
    this.hovered = potId
    this.overlay.hover(this.farm.pots.find(({ id }) => id === potId))
  }

  setCursor(cursor: string) {
    this.canvas.style.cursor = cursor
  }

  capture(pointerId: number) {
    this.takeOver()
    this.canvas.setPointerCapture(pointerId)
  }

  panStart(clientX: number, clientY: number) {
    this.takeOver()
    this.camera.panStart(clientX, clientY)
  }

  panMove(clientX: number, clientY: number) {
    this.camera.panMove(clientX, clientY)
  }

  panEnd(fling: boolean) {
    this.camera.panEnd(fling)
  }

  zoomAt(clientX: number, clientY: number, ratio: number) {
    this.takeOver()
    this.camera.zoomAt(clientX, clientY, ratio, this.frozen)
  }

  press(key: Direction) {
    if (this.editing) return
    this.takeOver()
    this.camera.follow()
    this.cancelVisits()
    this.endWatch()
    this.errands.drop()
    this.walker.press(key)
  }

  release(key?: Direction) {
    this.walker.release(key)
  }

  enterEdit() {
    this.setEditMode(true)
  }

  tap(clientX: number, clientY: number) {
    if (this.ghost?.aiming) {
      this.grip = null
      return this.steer(clientX, clientY)
    }
    if (this.meetAt(clientX, clientY) || this.rubAt(clientX, clientY) || this.henAt(clientX, clientY)) return
    const picked = this.stage.pick(clientX, clientY, this.targets)
    const tile: Point | null = picked ? picked.userData.tile : this.tileUnder(clientX, clientY)
    if (tile) this.tapTile(tile)
  }

  // The interact key acts on what he faces as a tap on it would.
  act() {
    if (this.cats.some((cat) => this.rubCat(cat))) return
    if (this.placing === null && !this.editing && this.feedHens()) return
    const target = this.inReach.current
    if (target && !this.editing && this.placing === null) this.tapTile(target.act)
    else if (this.placing === null) this.cats.some((cat) => cat.call(CALL.near))
  }

  // Over a pot's plants, or over a building's door.
  private hintAt({ tiles: [first] }: Target<Point>) {
    const pot = this.farm.pots.find(({ tiles }) => tiles.some(([x, y]) => x === first.x && y === first.y))
    const model = pot && this.models.get(pot.id)
    if (!model) return new THREE.Vector3(first.x + 0.5, 2.1, first.y)
    const box = growthBox.setFromObject(model)
    return box.getCenter(new THREE.Vector3()).setY(box.max.y + 0.15)
  }

  private tapTile(tile: Point) {
    this.cancelVisits()
    this.endWatch()
    this.errands.drop()
    if (panelAt(this.farm, tile)?.kind === 'hive' && this.placing === null && !this.editing)
      return this.errands.send({ kind: 'hive', at: centre(tile) })
    const action = tapAction(this.farm, this.blocked, this.walker.tile, tile, this.footing)
    const opened = panelAt(this.farm, tile)
    const inside = interiorFor(opened)
    if ('open' in action) bridge.emit('open-pot', action.open)
    else if (inside) this.camera.stopFollowing()
    else this.camera.follow()
    if (opened && !inside) bridge.emit('interact', opened)
    const step = opened || 'open' in action ? STEP_S.hurry : STEP_S.stroll
    this.walker.walkTo(action.route ?? ('open' in action ? [] : undefined), inside ? null : opened, step)
    this.overlay.walkTo(this.walker.destination)
    if (inside && action.route && fadesIn(action.route)) this.interact(opened, true)
    else if (inside && action.route?.length === 0 && !this.walker.moving) this.interact(opened)
  }

  // Bought land clears in the world while the camera glides to it, then the farm it was bought in is drawn and the
  // page is told, for the new land card.
  clearLand(key: string) {
    const wild = this.plan.wilds.find(({ land }) => land.key === key)
    const parts = this.wild.get(key)
    if (!wild || !parts || this.clearing) return bridge.emit('land-cleared', key)
    this.clearing = key
    this.cancelVisits()
    this.camera.lookAt([wild.land.rect], reducedMotion())
    sfx.play('grow')
    const { from, along, out } = frontOf(wild)
    this.stopClearing = playClearing(
      {
        scene: this.stage.scene,
        rect: wild.land.rect,
        from: from.addScaledVector(along, 0.5),
        out,
        marker: parts.group,
        decal: parts.decal,
        trees: this.forest,
        overgrowth: this.overgrowth.meshes,
      },
      reducedMotion(),
      () => {
        this.clearing = null
        const cleared = this.cleared
        this.cleared = null
        if (cleared) this.setFarm(cleared)
        bridge.emit('land-cleared', key)
      },
    )
  }

  // A tap on a visitor not yet in the guide meets it, the way walking up to it does.
  private meetAt(clientX: number, clientY: number) {
    const life = this.life
    if (!life || this.placing !== null) return false
    for (const c of life.creatures) {
      if (c.shown < 1) continue
      const { x, y } = this.toClient(creatureAt.set(c.x, c.y, c.z))
      if (Math.hypot(x - clientX, y - clientY) < TAP_REACH && life.meet(c)) return true
    }
    return false
  }

  setMeadows(meadows: Meadows) {
    this.meadows = meadows
    this.regrow()
    this.settleBats()
    this.settleFireflies()
  }

  private settleBats({ ponds } = this.habitat()) {
    const { x, z, d, door } = this.plan.buildings[COTTAGE]
    this.bats.inhabit(ponds, { x: x + door, y: 0, z: z + d / 2 + 3 }, this.meadows.region)
  }

  private settleFireflies({ lamps } = this.habitat()) {
    const grass = this.plan.ground.grass.filter((at) => freeForDecoration(this.farm, at))
    this.fireflies.inhabit(fireflyHabitat(this.farm, this.meadows, grass, lamps), this.meadows.region)
  }

  // He rubs a cat's belly if it is rolled over beside him, kneeling at its side.
  private rubCat(cat: ReturnType<typeof addCat>) {
    if (this.placing !== null || !cat.rub()) return false
    const { x, z } = this.walker.body.position
    const face = Math.atan2(cat.cat.x - x, cat.cat.z - z)
    this.walker.act('pet', { at: { x: cat.cat.x - Math.sin(face) * 0.55, z: cat.cat.z - Math.cos(face) * 0.55 }, face })
    return true
  }

  // A tap on a cat rubs its belly if it is rolled over beside him, and otherwise calls it over.
  private rubAt(clientX: number, clientY: number) {
    const cat = this.cats.find(({ cat }) => {
      const { x, y } = this.toClient(creatureAt.set(cat.x, 0.2, cat.z))
      return Math.hypot(x - clientX, y - clientY) < TAP_REACH
    })
    return cat !== undefined && this.placing === null && (this.rubCat(cat) || cat.call(CALL.far))
  }

  // A tap on a hen out of doors sends him to throw grain for the flock.
  private henAt(clientX: number, clientY: number) {
    if (this.placing !== null || this.editing) return false
    const hen = this.hens?.about.find(({ x, y, z }) => {
      const at = this.toClient(creatureAt.set(x, y + 0.15, z))
      return Math.hypot(at.x - clientX, at.y - clientY) < TAP_REACH
    })
    if (hen) this.errands.send({ kind: 'hens', at: hen })
    return hen !== undefined
  }

  // The interact key beside a hen out of doors throws grain for the flock.
  private feedHens() {
    const { x, z } = this.walker.body.position
    const hen = this.hens?.about.find((at) => Math.hypot(at.x - x, at.z - z) <= BESIDE)
    if (hen) this.errands.send({ kind: 'hens', at: hen })
    return hen !== undefined
  }

  // A count beginning counts every visitor beside him now.
  recount() {
    this.life?.recount()
  }

  setSightings(keys: string[]) {
    this.known = keys
    this.life?.know(keys)
    this.bats.know(keys)
    this.fireflies.know(keys)
  }

  setMice(mice: Mice) {
    this.mice = mice
  }

  setBroods(broods: Brood[]) {
    this.broods = broods
    this.placeBroods()
  }

  // The caterpillars and chrysalises on his plants, and any butterfly raised there that has just come out.
  private placeBroods() {
    const tops = new Map(this.potTops().map(({ pot, at }) => [pot.id, at]))
    this.broodLayer ??= createBroodLayer(this.stage.scene)
    void this.broodLayer.place(placeBroods(this.broods, tops))
    if (!this.life) return
    for (const { id, kind, pot_id, plant_id } of hatching(this.broods, new Date(), this.released)) {
      const top = pot_id === null ? undefined : tops.get(pot_id)
      if (!top) continue
      this.life.emerge(kind, top)
      this.released.add(id)
      const plant = this.farm.pots.flatMap(({ plants }) => plants).find(({ id }) => id === plant_id)
      if (plant) bridge.emit('brood-emerged', { key: kind, plant: plant.name })
    }
  }

  showVisitor(slot: number) {
    this.meeting = { slot, until: this.time + GROWTH_LABEL }
  }

  // Where the new visitor's label sits on screen, just above it, told to the page every frame it shows.
  private placeVisitor() {
    const meeting = this.meeting
    if (!meeting) return
    if (this.time > meeting.until) {
      this.meeting = null
      return
    }
    const bat = BAT_KEYS.find((key) => BAT_SLOTS[key] === meeting.slot)
    const at = bat ? this.bats.at(bat) : meeting.slot === FIREFLIES ? this.fireflies.brightest() : this.life?.where(meeting.slot)
    if (at) bridge.emit('visitor-at', this.toClient(creatureAt.set(at.x, at.y + 0.3, at.z)))
  }

  // Where each plot's tag sits on screen, above the stake of one for sale or over the middle of one he owns, told to
  // the page every frame, or nowhere while that spot is off the canvas. Where each building's door and each yard are
  // go with it, so the page keeps tags off them; a yard's outline runs from its fence out to its gate sign, a tile
  // beyond.
  private placeLandTags() {
    const doors = this.plan.buildings.map(({ x, z, d, door }) => this.toClient(doorAt.set(x + door, 0, z + d / 2)))
    bridge.emit('doors-at', doors)
    const yards = this.farm.layout.yards.map(({ x, y, w, h }) => ({ x: x - 1, y: y - 2, w: w + 2, h: h + 3 }))
    bridge.emit('yards-at', yards.map((yard) => screenOutline(yard, YARD_TOP, this.stage.camera, this.view)))
    const tell = (key: string, anchor: THREE.Vector3) => {
      const { x, y, z } = growthNdc.copy(anchor).project(this.stage.camera)
      const onCanvas = Math.abs(x) < 1 && Math.abs(y) < 1 && z < 1
      bridge.emit('land-at', { key, at: onCanvas ? this.toClient(anchor) : null })
    }
    for (const [key, { stake }] of this.wild) tell(key, stake.getWorldPosition(landAt).setY(1.6))
    for (const { key, owned, rect } of this.farm.land) {
      if (owned) tell(key, landAt.set(rect.x + rect.w / 2, 0.4, rect.y + rect.h / 2))
    }
  }

  splash(potId: number) {
    const model = this.models.get(potId)
    const pot = this.farm.pots.find(({ id }) => id === potId)
    if (!model || !pot) return
    const soil = pot.plants.length ? model.children.find((child) => child.userData.plantId !== undefined) : null
    const at = new THREE.Vector3(model.position.x, (soil?.position.y ?? 0.3) + model.position.y, model.position.z)
    const top = soil ? new THREE.Box3().setFromObject(soil).max.y : 0
    playWaterSplash(this.stage.scene, at, Math.max(pot.w, pot.h), Math.max(0.6, top - at.y))
    const cloche = model.getObjectByName('cloche')
    if (cloche) liftClocheToWater(cloche)
  }

  celebrate() {
    playLevelBurst(this.walker.body)
  }

  visit(potId: number, kind: QuestKind, care: CareAction) {
    const held = heldShelter(kind)
    if (held !== null && !this.cloches.has(potId)) this.cloches.set(potId, held)
    this.visits.push({ potId, kind, care })
    if (!this.visiting) this.nextVisit()
  }

  // He walks to a pot in flower and crouches to cut a bunch from it.
  gather(potId: number) {
    this.visits.push({ potId, kind: 'gather' })
    if (!this.visiting) this.nextVisit()
  }

  visitAll(potIds: number[], kind: QuestKind, care: CareAction) {
    const order = nearestFirst(potIds, this.walker.tile, (from, potId) => this.routeTo({ potId, kind, care }, from))
    for (const potId of order) this.visit(potId, kind, care)
  }

  // A morning round's next stop is the nearest pot of those left; the view holds on the round between its stops.
  stopAt(potIds: number[]) {
    if (this.visiting?.visit.kind === 'stop' || this.visits.some(({ kind }) => kind === 'stop')) return
    this.rounding = true
    this.ask(null)
    const [potId] = nearestFirst(potIds, this.walker.tile, (from, id) =>
      this.routeTo({ potId: id, kind: 'stop' }, from),
    )
    if (potId === undefined) return
    bridge.emit('round-next', potId)
    this.visits.push({ potId, kind: 'stop' })
    if (!this.visiting) this.nextVisit()
  }

  // Ending a round stops him where he is; answers still on their way play out.
  endRound() {
    this.rounding = false
    this.ask(null)
    this.visits = this.visits.filter(({ kind }) => kind !== 'stop')
    if (this.visiting?.visit.kind === 'stop') {
      this.walker.stop()
      this.overlay.walkTo(undefined)
      this.nextVisit()
    } else if (!this.visiting) this.camera.endVisits(reducedMotion())
  }

  private arrive(potId: number) {
    this.ask(potId)
    bridge.emit('round-at', potId)
  }

  // The ring goes round the pot being asked about, or the door of the building it is kept in, and the hint names it.
  private ask(potId: number | null) {
    const spot = potId === null ? null : tendAt(this.farm, potId)?.spot
    this.stop = potId
    this.asking.set(spot ? { x: spot.tile_x, y: spot.tile_y, w: spot.w, h: spot.h } : null)
    this.inReach.stale()
  }

  // During a round the hint offers only the pot being asked about, never whatever he happens to stand beside.
  private reachable() {
    const targets = farmTargets(this.farm)
    if (!this.rounding) return targets
    const pot = this.farm.pots.find(({ id }) => id === this.stop)
    return pot ? targets.filter(({ act }) => pot.tiles.some(([x, y]) => x === act.x && y === act.y)) : []
  }

  private nextVisit() {
    const visit = this.visits.shift()
    this.visiting = visit ? { visit, phase: 'walking' } : null
    if (visit) {
      this.frameVisit(visit)
      const walks = !this.editing && !this.walker.steering && !reducedMotion()
      this.head(visit, walks ? this.routeTo(visit) : null)
    } else if (!this.rounding) this.camera.endVisits(reducedMotion())
    this.announce()
  }

  // The yard switch stays on the yard in view, and moves to the visited pot's yard once he gets there.
  private frameVisit(visit: Visit) {
    this.takeOver()
    const box = this.editing ? null : (this.tending(visit)?.frame ?? null)
    const model = this.models.get(visit.potId)
    const tall = Math.max(HERO_TALL, model ? new THREE.Box3().setFromObject(model).max.y : 0)
    this.camera.visit(box, tall, this.walker.body.position, reducedMotion())
  }

  private announce() {
    const pending = this.visiting !== null
    if (pending === this.pending) return
    this.pending = pending
    bridge.emit('visits-pending', pending)
  }

  private head(visit: Visit, route: Point[] | null) {
    if (!route) {
      this.finish(visit)
      return this.nextVisit()
    }
    this.walker.walkTo(route, null, visit.kind === 'stop' ? legStep(route) : STEP_S.stroll)
    this.overlay.walkTo(this.walker.destination)
    if (!route.length && !this.walker.moving) this.reach()
  }

  // A refresh that leaves the pot unreachable drops the route the visit gave him; a step under way still ends.
  private reroute(visit: Visit) {
    const route = this.routeTo(visit)
    if (!route) {
      this.walker.walkTo([], null)
      this.overlay.walkTo(undefined)
    }
    this.head(visit, route)
  }

  // A round's stop for a pot kept inside walks him to its building's door; other visits go only to pots on the farm.
  private tending({ potId, kind }: Visit) {
    const at = tendAt(this.farm, potId)
    return at && (kind === 'stop' || !at.inside) ? at : null
  }

  // With every side of a building's door cut off, he walks as near to it as he can get.
  private routeTo(visit: Visit, from = this.walker.tile) {
    const at = this.tending(visit)
    if (!at) return null
    const { spot, inside } = at
    const door = { x: spot.tile_x, y: spot.tile_y }
    return visitRoute(this.farm, this.blocked, from, spot, this.footing) ?? (inside ? nearestRoute(this.farm, this.blocked, from, door) : null)
  }

  private reach() {
    if (this.visiting?.phase !== 'walking') return
    const { visit } = this.visiting
    const pot = this.tending(visit)?.spot
    const toward = pot && touching(this.walker.tile, pot)
    if (!toward) {
      this.finish(visit)
      return this.nextVisit()
    }
    const yard = yardAt(this.farm, toward)
    if (yard) this.reportYard(yard.area_id)
    const { left, right } = this.camera.inset
    const free = ({ x, y }: Point) => !this.blocked.has(`${x},${y}`)
    this.walker.act(actionFor(visit.kind), stance(this.walker.tile, pot, free, right > left ? -1 : 1))
    this.visiting = { visit, phase: 'acting', elapsed: 0 }
  }

  private finish(visit: Visit) {
    if (visit.kind === 'stop') return this.arrive(visit.potId)
    if (visit.kind === 'gather') return
    const { potId, kind } = visit
    this.landed(potId)
    if (kind === 'water') this.splash(potId)
    if (!this.showCloche(visit)) return this.react(visit)
    const was = this.models.get(potId)
    const off = kind === 'bring_out' ? was?.getObjectByName('cloche') : undefined
    this.draw()
    const redrawn = this.models.get(potId)
    const on = kind === 'protect' ? redrawn?.getObjectByName('cloche') : undefined
    if (off) liftCloche(this.stage.scene, off)
    if (on) settleCloche(on)
    if (was && redrawn) easeSpread(was, redrawn)
    this.react(visit)
  }

  // The plant's happy reaction to its care, following the pot's model through any redraw while it plays.
  private react({ potId, care }: QuestVisit) {
    playReaction(() => this.models.get(potId), care)
  }

  // Shows the cloche a confirmed answer leaves, until a refreshed farm agrees with it.
  private showCloche({ potId, kind }: Pick<Visit, 'potId' | 'kind'>) {
    if (heldShelter(kind) === null) return false
    this.cloches.set(potId, kind === 'protect')
    this.reconcile(this.visits)
    return true
  }

  private reconcile(pending: Visit[]) {
    for (const [potId, sheltered] of this.cloches) {
      const pot = this.farm.pots.find(({ id }) => id === potId)
      if (!pending.some((visit) => visit.potId === potId) && (!pot || pot.sheltered === sheltered)) this.cloches.delete(potId)
    }
  }

  // Where the answered pot is on screen as its effect lands, for the coins to fly from; null when out of view.
  private landed(potId: number) {
    const at = this.models.get(potId)?.position.clone().project(this.stage.camera)
    const { left, top, width, height } = this.view
    const shown = at && Math.abs(at.x) <= 1 && Math.abs(at.y) <= 1
    bridge.emit('visit-landed', {
      potId,
      at: shown ? { x: left + ((at.x + 1) / 2) * width, y: top + ((1 - at.y) / 2) * height } : null,
    })
  }

  private unlanded() {
    const { visiting } = this
    if (!visiting) return []
    const landed = visiting.phase === 'acting' && visiting.elapsed >= effectAt(visiting.visit.kind)
    return landed ? this.visits : [visiting.visit, ...this.visits]
  }

  private cancelVisits() {
    if (!this.visiting) return
    const unlanded = this.unlanded()
    const cloched = [this.visiting.visit, ...this.visits].filter((visit) => this.showCloche(visit))
    this.visits = []
    this.visiting = null
    this.camera.cancelVisits()
    this.walker.stop()
    this.overlay.walkTo(undefined)
    if (cloched.length) this.draw()
    for (const visit of unlanded) {
      if (visit.kind === 'stop') this.arrive(visit.potId)
      else if (visit.kind !== 'gather') this.landed(visit.potId)
    }
    this.announce()
  }

  // Answers at these pots were undone: their visits still to come are dropped, and one he is on stops where he is
  // unless its effect has landed, so no water or cloche plays on a pot whose quest is open again.
  withdrawVisits(undone: Answered) {
    this.visits = withdrawn(this.visits, undone)
    const { visiting } = this
    if (visiting && this.unlanded()[0] === visiting.visit && !withdrawn([visiting.visit], undone).length) {
      this.walker.stop()
      this.overlay.walkTo(undefined)
      this.nextVisit()
    }
  }

  // The owner raised the sheet over a visit: every answered effect lands now instead of playing out hidden.
  resolveVisits() {
    for (const visit of this.unlanded()) {
      if (visit.kind === 'stop' || visit.kind === 'gather') continue
      if (visit.kind === 'water') this.splash(visit.potId)
      this.react(visit)
    }
    this.cancelVisits()
  }

  // Landscaping eases to a yard's zoom about the middle of the view, and leaves the view where it is after.
  setLandscapeTool(tool: Tool | null) {
    this.endStroke(false)
    if (tool && !this.tool) this.camera.yardZoom()
    this.tool = tool
    this.setCursor(tool ? 'crosshair' : 'grab')
  }

  brushing() {
    return this.editing && this.tool !== null
  }

  // The tile under the pointer for a swatch laid on tiles, or the nearest grid corner for one laid along edges.
  private brushPoint(clientX: number, clientY: number): Point | null {
    const hit = this.floorPoint(clientX, clientY)
    if (!hit || !this.tool) return null
    const snap = tilesOnly(this.tool.group) ? Math.floor : Math.round
    return { x: snap(hit.x), y: snap(hit.z) }
  }

  private spotsTo(tool: Tool, from: Point, to: Point): Spot[] {
    const spots = tilesOnly(tool.group)
      ? tilesBetween(from, to).map((at) => ({ ...at, layer: layerOf(tool.group) }))
      : edgesBetween(from, to)
    return changes(this.farm, tool, spots)
  }

  beginStroke(clientX: number, clientY: number) {
    const at = this.brushPoint(clientX, clientY)
    if (!at) return
    this.stroke = { spots: new Map(), last: at }
    this.strokeTo(at)
  }

  dragStroke(clientX: number, clientY: number) {
    const at = this.brushPoint(clientX, clientY)
    if (at) this.strokeTo(at)
  }

  private strokeTo(at: Point) {
    const { stroke, tool } = this
    if (!stroke || !tool) return
    for (const spot of this.spotsTo(tool, stroke.last, at)) stroke.spots.set(spotKey(spot), spot)
    stroke.last = at
    const spots = [...stroke.spots.values()]
    this.overlay.setStroke(spots, swatchOf(tool))
    bridge.emit('stroke-preview', { count: spots.length, cost: spots.length * priceOf(this.farm, tool.kind) })
  }

  // A stroke let go keeps its spots painted until the farm that has them is drawn, or `clearStroke` says it failed.
  endStroke(commit: boolean): Stroke | null {
    const { stroke, tool } = this
    this.stroke = null
    bridge.emit('stroke-preview', null)
    if (!stroke || !tool || !commit || !stroke.spots.size) {
      this.clearStroke()
      return null
    }
    return { kind: tool.kind, spots: [...stroke.spots.values()] }
  }

  clearStroke() {
    this.overlay.setStroke([])
  }

  setEditMode(on: boolean) {
    this.editing = on
    this.cancelVisits()
    this.walker.stop()
    this.hover(null)
    if (on) {
      this.camera.stopFollowing()
      this.camera.holdView()
    } else {
      this.clearSelection()
      this.camera.releaseView()
    }
    this.overlay.setEditing(on, this.farm)
    this.stage.invalidate()
  }

  clearSelection() {
    this.selecting = null
    this.overlay.clearMark()
  }

  lift(thing: Thing, clientX: number, clientY: number) {
    return thing.kind === 'pot' ? this.liftPot(thing.id, clientX, clientY) : this.carry(thing.id, clientX, clientY)
  }

  private carry(id: number, clientX: number, clientY: number) {
    const chosen = owned(this.farm).find(({ decoration }) => decoration.id === id)
    const tile = this.tileUnder(clientX, clientY)
    if (!chosen || !tile || this.carried) return false
    const { x, y, turns } = chosen.decoration
    if (x === null || y === null) return false
    const start = { x, y }
    const model = this.ghostModel(chosen)
    const ghost = new PlaceGhost(id, chosen.item, model, start, reducedMotion(), { turns, from: 0 })
    this.face(ghost)
    this.carried = { ghost, start, grab: { x: x - tile.x, y: y - tile.y }, at: start, step: 'held' }
    this.hover(null)
    this.drawDecorations()
    this.overlay.setAim({ ...start, ...ghost.size })
    const fits = (at: Point) => placeable(this.farm, this.walker.tile, at, id, turns, this.footing)
    this.overlay.setFree(this.plan.ground.grass.filter(fits))
    return true
  }

  private dragCarried(carried: Carried, clientX: number, clientY: number) {
    const tile = this.tileUnder(clientX, clientY)
    const decoration = this.farm.decorations.find(({ id }) => id === carried.ghost.id)
    if (!tile || !decoration) return
    const at = { x: tile.x + carried.grab.x, y: tile.y + carried.grab.y }
    carried.at = at
    carried.ghost.aim(at)
    this.face(carried.ghost)
    const legal = decorationDrop(this.farm, this.walker.tile, decoration, at, this.footing) !== 'refused'
    this.overlay.setAim({ ...at, ...carried.ghost.size }, legal)
  }

  private putDown(carried: Carried, commit: boolean): Drop {
    this.overlay.setAim(null)
    this.overlay.setFree([])
    const thing: Thing = { kind: 'decoration', id: carried.ghost.id }
    const decoration = this.farm.decorations.find(({ id }) => id === thing.id)
    const outcome =
      commit && decoration ? decorationDrop(this.farm, this.walker.tile, decoration, carried.at, this.footing) : 'stayed'
    if (outcome === 'moved') {
      carried.step = 'saving'
      carried.ghost.send({ type: 'hold', at: carried.at })
      return { kind: 'moved', thing, ...carried.at }
    }
    this.carryBack(carried)
    return outcome === 'refused' ? { kind: 'refused', thing, reason: 'occupied' } : { kind: 'cancelled' }
  }

  private carryBack(carried: Carried) {
    carried.step = 'returning'
    carried.ghost.send({ type: 'hold', at: carried.start })
    this.face(carried.ghost)
  }

  // A farm that arrives while a decoration is carried lands a saving one on the spot it saved, and sends a held one
  // back if the decoration moved under it.
  private carryThrough(farm: FarmOut) {
    const carried = this.carried
    if (!carried) return
    const saved = farm.decorations.find(({ id }) => id === carried.ghost.id)
    const { at, start } = carried
    if (carried.step === 'saving' && saved?.x === at.x && saved.y === at.y) carried.ghost.send({ type: 'land' })
    if (carried.step === 'held' && (saved?.x !== start.x || saved.y !== start.y)) {
      this.overlay.setAim(null)
      this.overlay.setFree([])
      this.onLost()
      this.carryBack(carried)
    }
  }

  private finishCarry(carried: Carried) {
    this.disposeGhost(carried.ghost)
    this.carried = null
    const landed = this.landing
    this.landing = null
    if (landed) this.setFarm(landed)
    else this.drawDecorations()
  }

  private liftPot(potId: number, clientX: number, clientY: number) {
    const pot = this.farm.pots.find(({ id }) => id === potId)
    const model = this.models.get(potId)
    const yard = pot && (yardAt(this.farm, { x: pot.tile_x, y: pot.tile_y }) ?? groundYard(this.farm))
    const point = this.floorPoint(clientX, clientY)
    if (!pot || !model || !yard || !point) return false
    this.settling.delete(potId)
    this.hover(null)
    const start = potRect(yard, pot)
    const home = new THREE.Vector3(pot.tile_x + pot.w / 2, model.position.y, pot.tile_y + pot.h / 2)
    this.lifted = {
      potId,
      yard,
      start,
      home,
      grab: [model.position.x - point.x, model.position.z - point.z],
      rect: start,
      legal: true,
      last: [model.position.x, model.position.z, performance.now()],
      velocity: [0, 0],
    }
    model.position.y = home.y + LIFT
    model.scale.setScalar(1.05)
    this.mark(yard, start, true)
    return true
  }

  dragLift(clientX: number, clientY: number) {
    if (this.carried?.step === 'held') return this.dragCarried(this.carried, clientX, clientY)
    const lifted = this.lifted
    const model = lifted && this.models.get(lifted.potId)
    const point = this.floorPoint(clientX, clientY)
    if (!lifted || !model || !point) return
    const x = point.x + lifted.grab[0]
    const z = point.z + lifted.grab[1]
    const now = performance.now()
    const dt = (now - lifted.last[2]) / 1000
    lifted.velocity = [throwOf(x - lifted.last[0], dt), throwOf(z - lifted.last[1], dt)]
    lifted.last = [x, z, now]
    model.position.set(x, lifted.home.y + LIFT, z)
    lifted.rect = snapMove(lifted.start, x - lifted.home.x, z - lifted.home.z)
    lifted.legal = fitsYard(this.farm, lifted.yard, lifted.rect, lifted.potId, this.footing)
    this.mark(lifted.yard, lifted.rect, lifted.legal)
  }

  drop(commit: boolean): Drop {
    if (this.carried?.step === 'held') return this.putDown(this.carried, commit)
    const lifted = this.lifted
    this.lifted = null
    this.overlay.clearMark()
    if (!lifted) return { kind: 'cancelled' }
    const model = this.models.get(lifted.potId)
    model?.scale.setScalar(1)
    const { rect, start, yard, potId } = lifted
    const shifted = rect.x !== start.x || rect.y !== start.y
    const moved = commit && lifted.legal && shifted
    const to: [number, number] = moved
      ? [yard.x + rect.x + rect.w / 2, yard.y + rect.y + rect.h / 2]
      : [lifted.home.x, lifted.home.z]
    if (model)
      this.settling.set(potId, {
        model,
        x: { value: model.position.x, velocity: lifted.velocity[0] },
        y: { value: model.position.y, velocity: 0 },
        z: { value: model.position.z, velocity: lifted.velocity[1] },
        to,
      })
    const thing: Thing = { kind: 'pot', id: potId }
    if (moved) return { kind: 'moved', thing, x: rect.x, y: rect.y }
    const reason = commit && shifted ? refusal(this.farm, yard, rect, potId) : null
    return reason ? { kind: 'refused', thing, reason } : { kind: 'cancelled' }
  }

  beginSelect(tile: Point) {
    const yard = yardAt(this.farm, tile)
    if (!yard) return false
    const from = cellIn(yard, tile)
    const rect = rectFrom(from, from)
    this.selecting = { yard, from, rect, legal: fitsYard(this.farm, yard, rect, null, this.footing) }
    this.mark(yard, rect, this.selecting.legal)
    return true
  }

  dragSelect(clientX: number, clientY: number) {
    const tile = this.tileUnder(clientX, clientY)
    const selecting = this.selecting
    if (!selecting || !tile) return
    selecting.rect = rectFrom(selecting.from, cellIn(selecting.yard, tile))
    selecting.legal = fitsYard(this.farm, selecting.yard, selecting.rect, null, this.footing)
    this.mark(selecting.yard, selecting.rect, selecting.legal)
  }

  endSelect(commit: boolean): ({ areaId: number } & CellRect) | null {
    const selecting = this.selecting
    this.selecting = null
    if (!selecting || !commit || !selecting.legal) {
      this.overlay.clearMark()
      return null
    }
    this.overlay.lower()
    return { areaId: selecting.yard.area_id, ...selecting.rect }
  }

  clearMark() {
    this.overlay.clearMark()
  }

  private mark(yard: Yard, rect: Rect, legal: boolean) {
    this.overlay.mark(yard, rect, legal, Boolean(this.lifted))
  }

  private settle(dt: number) {
    for (const [potId, motion] of this.settling) {
      motion.x = springFor(motion.x, motion.to[0], dt)
      motion.z = springFor(motion.z, motion.to[1], dt)
      const rest = motion.model.userData.rest ?? 0
      motion.y = springFor(motion.y, rest, dt)
      motion.model.position.set(motion.x.value, motion.y.value, motion.z.value)
      const still = [motion.x, motion.y, motion.z].every(({ velocity }) => Math.abs(velocity) < 0.01)
      if (still && Math.abs(motion.x.value - motion.to[0]) < 0.002 && Math.abs(motion.z.value - motion.to[1]) < 0.002) {
        motion.model.position.set(motion.to[0], rest, motion.to[1])
        this.settling.delete(potId)
        this.frozenUntil = performance.now() + SETTLE_HOLD_MS
      }
    }
  }

  tick(dt: number) {
    if (this.modelsLoaded) {
      this.modelsLoaded = false
      this.draw()
    }
    const level = Number(this.stage.scene.userData.glow ?? 0)
    if (level !== this.glow.level) this.setGlow(level)
    const sun = this.stage.scene.userData.sun
    const fire = this.home.level >= 3 && fireLit(sun, this.weatherNow?.temperature_f ?? null)
    this.lit = THREE.MathUtils.clamp(this.lit + (lanternLit(sun) ? dt : -dt) / 1.5, 0, 1)
    this.glow.setHome(this.lit, fire ? 1 : 0)
    this.smoke?.tick(dt, fire)
    setFrost(...frostFor(this.ground, level))
    const moving = this.lifted || this.settling.size
    this.settle(dt)
    if (moving) groundShadows(this.shadows, this.grounded)
    this.moveGhost(dt)
    wetMeadow(this.weather?.look.wet ?? 0)
    this.time += dt
    this.drift?.tick(this.time)
    this.walker.tick(dt)
    this.asking.tick(dt, reducedMotion())
    const bat = this.bats.tick(this.time, dt, { wet: Number(this.stage.scene.userData.precip ?? 0), hero: this.walker.body.position })
    if (bat) bridge.emit('visitor-met', { key: bat, name: BAT_VISITORS[bat].name, slot: BAT_SLOTS[bat] })
    this.living.tick(dt, {
      hero: this.walker.body.position,
      look: this.weather?.look ?? CLEAR,
      sun: this.stage.scene.userData.sun,
      glow: this.glow.level,
    })
    if (this.fireflies.tick(this.time, { dark: level, wet: Number(this.stage.scene.userData.precip ?? 0), hero: this.walker.body.position }))
      bridge.emit('visitor-met', { key: FIREFLY_VISITOR.key, name: FIREFLY_VISITOR.name, slot: FIREFLIES })
    this.sky.tick(dt, sun, this.weather?.sky ?? CALM, windEast(this.weather?.look ?? CLEAR), reducedMotion(), this.stage.scene.userData.moon, this.stage.scene.userData.occasion)
    if (this.visiting?.phase === 'acting') {
      const { visit } = this.visiting
      const { state, land } = act(this.visiting, dt)
      this.visiting = state
      if (land) this.finish(visit)
      if (!state) this.nextVisit()
    }
    if (this.shot?.step(dt)) this.shot = null
    const touring = this.camera.touring
    if (this.camera.step(dt, { frozen: this.frozen, hero: this.walker.body.position })) this.yardInView()
    if (touring && !this.camera.touring) this.tourEnded()
    const limit = this.camera.atLimit()
    if (limit.nearest !== this.zoomLimit.nearest || limit.farthest !== this.zoomLimit.farthest) {
      this.zoomLimit = limit
      bridge.emit('zoom-limits', limit)
    }
    const { camera, scene } = this.stage
    const { focus, distance } = this.camera
    const eye = eyeFor(focus, distance)
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(focus.x, 0, focus.z)
    camera.near = 0.3
    camera.far = distance * 6
    camera.updateProjectionMatrix()
    scene.userData.zoom = distance / nearestFor(this.camera.aspect())
    tierFor(camera, scene.userData.zoom)
    if (scene.fog instanceof THREE.Fog) fogFor(scene.fog, focus, distance, this.weather?.sky.cloud ?? 0)
    camera.updateMatrixWorld()
    this.bedFlash.tick(dt, this.farm, this.models, camera)
    this.sightline.tick(this.sheeted, this.farm.pots, this.models, this.camera)
    scene.userData.behind = sinkMarkers(this.walker.body.position, this.farm.pots, this.models, this.camera, dt)
    this.offerGrowth()
    this.placeLabel()
    this.placeVisitor()
    this.stepWatch(dt)
    this.placeLandTags()
    this.inReach.show(this.walker.tile, this.walker.heading, (at) => this.toClient(at))
  }

  // A growth moment waits until its plant shows on the farm with nothing over it, then joins the page's reward queue,
  // which calls `showGrowth` when its turn comes.
  private offerGrowth() {
    if (!this.grown.length) return
    this.grown = this.grown.filter(({ potId, plantId }) => {
      const plant = this.plantOf(potId, plantId)
      const grew = this.farm.pots.find(({ id }) => id === potId)?.plants.find(({ id }) => id === plantId)
      if (!plant || !grew) return false
      const foot = plant.getWorldPosition(growthAt)
      const top = growthBox.setFromObject(plant).max.y
      if (!this.uncovered(foot) || !this.uncovered(foot.setY(top))) return true
      bridge.emit('plant-grew', { potId, plantId, name: grew.name, stage: grew.stage })
      return false
    })
  }

  showGrowth(potId: number, plantId: number) {
    const plant = this.plantOf(potId, plantId)
    if (!plant) return
    const top = growthBox.setFromObject(plant).max.y
    this.floating = { event: 'growth-at', anchor: plant.getWorldPosition(new THREE.Vector3()).setY(top), until: this.time + GROWTH_LABEL }
    playGrowth(plant)
  }

  // A moment for a plant that did not change stage, such as its first fruit, waits to be in view as growth does.
  offerPlant(potId: number, plantId: number) {
    if (!this.grown.some((grown) => grown.plantId === plantId)) this.grown.push({ potId, plantId })
  }

  showMilestone(potId: number, plantId: number, milestone: Celebrated) {
    const plant = this.plantOf(potId, plantId)
    if (!plant) return
    const top = growthBox.setFromObject(plant).max.y
    this.floating = { event: 'growth-at', anchor: plant.getWorldPosition(new THREE.Vector3()).setY(top), until: this.time + GROWTH_LABEL }
    playMilestone(plant, milestone)
  }

  // Where the floating label sits on screen, just above what it names, told to the page every frame it shows.
  private placeLabel() {
    if (!this.floating) return
    if (this.time > this.floating.until) {
      this.floating = null
      return
    }
    const { x, y } = this.toClient(this.floating.anchor)
    bridge.emit(this.floating.event, { x, y })
  }

  private plantOf(potId: number, plantId: number) {
    return this.models.get(potId)?.children.find(({ userData }) => userData.plantId === plantId)
  }

  private toClient(point: THREE.Vector3) {
    return clientOf(growthNdc.copy(point).project(this.stage.camera), this.view)
  }

  // On the canvas and not under any sheet, card or HUD control.
  private uncovered(point: THREE.Vector3) {
    const { x, y } = this.toClient(point)
    const { left, top, right, bottom } = this.view
    return x > left && x < right && y > top && y < bottom && document.elementFromPoint(x, y) === this.canvas
  }

  private draw() {
    this.inReach.stale()
    const { blocked, ground } = walkMap(this.farm, this.plan)
    this.blocked = blocked
    this.footing = ground
    // The walkway and the farm path are both authored once the balcony kit arrives, so its arrival rebuilds them together.
    const kit = Boolean(yardKit())
    const key = JSON.stringify([this.farm.layout, kit, this.farm.door_wreath])
    if (key !== this.landKey) {
      this.landKey = key
      this.rebuildLand()
    }
    const laid = JSON.stringify([this.farm.landscape, this.farm.layout.rows, kit])
    if (laid !== this.landscapeKey) {
      this.landscapeKey = laid
      this.landscape.set(this.farm)
      this.clearStroke()
    }
    this.greenhouse.set(this.farm)
    const before = new Map([...this.models].map(([id, model]) => [id, model.userData.marker as THREE.Object3D | undefined]))
    const held = this.lifted && this.models.get(this.lifted.potId)?.position.clone()
    const first = !this.stages.size && !this.models.size
    const old = this.things
    this.stage.scene.remove(old)
    this.things = new THREE.Group()
    this.settling.clear()
    this.models = new Map()
    const pots = this.plan.pots.map((planned) => {
      const { pot, x, z, bed } = planned
      const shown = { ...planned, pot: { ...pot, sheltered: this.cloches.get(pot.id) ?? pot.sheltered } }
      const model = this.beds.model(shown, this.farm, this.season) ?? potModel(shown, this.season)
      model.position.set(x, bed ? 0.02 : 0.05, z)
      model.userData.tile = { x: pot.tile_x, y: pot.tile_y }
      model.userData.rest = model.position.y
      this.models.set(pot.id, model)
      const gone = before.get(pot.id)
      if (gone && !model.userData.marker) {
        model.add(gone)
        void popMarker(gone)
      }
      return model
    })
    this.beds.sweep()
    letGo(old)
    const stages = new Map<number, Growth>()
    for (const [potId, model] of this.models)
      for (const plant of model.children) {
        const { plantId, stage } = plant.userData
        if (plantId === undefined) continue
        stages.set(plantId, stage)
        const before = this.stages.get(plantId)
        if (first || before === stage) continue
        if (!before || !grows(before, stage)) animatePlantIn(plant)
        else if (!this.grown.some((grown) => grown.plantId === plantId)) this.grown.push({ potId, plantId })
      }
    this.stages = stages
    this.shadows.dispose()
    this.grounded = pots.filter(({ userData }) => userData.shadow)
    this.shadows = contactShadows(this.grounded.length)
    groundShadows(this.shadows, this.grounded)
    this.things.add(this.shadows, ...pots)
    this.stage.scene.add(this.things)
    this.drawDecorations()
    this.regrow()
    this.walker.setGround(farmGround(this.farm, this.blocked))
    this.overlay.walkTo(this.walker.destination)
    if (this.editing) this.overlay.setEditing(true, this.farm)
    this.keepHeld(held)
    this.hover(this.hovered !== null && this.models.has(this.hovered) ? this.hovered : null)
    this.overlay.select(this.selectedBox())
    this.retint()
    const habitat = this.habitat()
    this.life?.inhabit(habitat)
    this.settleBats(habitat)
    this.settleFireflies(habitat)
    this.bees?.inhabit(hiveEntrances(this.plan.decorations), habitat.blooms)
    this.hens?.inhabit(coops(this.plan.decorations))
    this.placeBroods()
  }

  // Every placed decoration but one being carried; the living ones merge into their layer.
  private drawDecorations() {
    for (const { decoration_id, pot_id } of this.farm.beds) {
      const model = this.models.get(pot_id)
      if (model) model.visible = decoration_id !== this.carried?.ghost.id
    }
    const shown = this.plan.decorations.filter(({ id }) => id !== this.carried?.ghost.id && !bedOfDecoration(this.farm, id))
    const proxies = this.living.set(
      shown.filter(({ key }) => isAnimated(key)),
      this.farm,
    )
    const models = shown.filter(({ key }) => !isAnimated(key)).map((planned) => {
      const model = decoration(planned.key, this.glow)
      if (!planned.lit) switchOff(model, this.glow)
      model.name = planned.key
      model.position.set(planned.x, 0, planned.z)
      model.rotation.y = yawOf(planned.turns)
      model.userData.tile = planned.tile
      model.userData.decorationId = planned.id
      return model
    })
    const sticks = stickPiles(this.farm).map(({ tile, x, z, turn }) => {
      const model = decoration('fallen_sticks', this.glow)
      model.position.set(x, 0, z)
      model.rotation.y = turn
      model.userData.tile = tile
      return model
    })
    this.decorations.children.forEach(disposeOwned)
    this.decorations.clear()
    if (models.length || sticks.length) this.decorations.add(...models, ...sticks)
    this.pickable = [...models, ...proxies]
    const stakes = [...this.wild.values()].map(({ stake }) => stake)
    this.targets = [...this.models.values(), ...this.pickable, ...this.buildings, ...this.greenhouse.targets, ...stakes, ...sticks]
  }

  // Each pot with a model, and the middle of its top: the plant's highest leaf, or the rim of an empty pot.
  private potTops() {
    return this.plan.pots.flatMap(({ pot, x, z }) => {
      const model = this.models.get(pot.id)
      return model ? [{ pot, at: { x, y: new THREE.Box3().setFromObject(model).max.y, z } }] : []
    })
  }

  // Where the wildlife goes, kept to the yards and a few tiles around them so it lives where the gardener walks:
  // blooming pots, flower beds and meadow flowers, open grass and paths, ground beside the trees, fence posts, just in
  // front of every lit lamp, the rims of bird baths, the air over ponds and their banks, the banks of the brook on his own
  // land, up and over trellis arches, and on the habitat pieces.
  private habitat(): Habitat {
    const { yards } = this.farm.layout
    const land = this.farm.land.filter(({ owned }) => owned)
    const near = (x: number, z: number, reach: number) =>
      yards.some((yard) => x > yard.x - reach && x < yard.x + yard.w + reach && z > yard.y - reach && z < yard.y + yard.h + reach) ||
      land.some(({ rect }) => within(rect, { x, y: z }))
    const open = [...this.plan.ground.grass.filter((at) => freeForDecoration(this.farm, at)), ...this.plan.ground.path]
    const trees = new Set(this.plan.trees.map(({ x, z }) => `${Math.floor(x)},${Math.floor(z)}`))
    const besideTree = ({ x, y }: Point) => [-1, 1].some((d) => trees.has(`${x + d},${y}`) || trees.has(`${x},${y + d}`))
    const lamps: THREE.Vector3[] = []
    this.stage.scene.updateMatrixWorld()
    for (const root of [this.land, this.decorations])
      root.traverse((part) => {
        if (part instanceof THREE.Mesh && part.material === this.glow.lamp)
          lamps.push(new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3()))
      })
    const placed = (item: string) => this.plan.decorations.filter(({ key }) => key === item)
    const tops = this.potTops()
    const around = (item: string) =>
      placed(item).flatMap((piece) => {
        const turn = yawFor(this.farm, piece)
        const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
        return PIECE_SPOTS[item].map(([across, y, out]) => ({ x: piece.x + across * cos + out * sin, y, z: piece.z - across * sin + out * cos }))
      })
    const brook = this.plan.scenery.b
    const water = new Set(brook.map(({ x, y }) => `${x},${y}`))
    const blooms = [
      ...tops.filter(({ pot }) => pot.plants.some(({ stage }) => stage === 'blooming')).map(({ at }) => at),
      ...placed('flower_bed').map(({ x, z }) => ({ x, y: 0.5, z })),
    ]
    return {
      flowers: [
        ...blooms,
        ...this.meadowDetails
          .filter(({ kind, x, z }) => BLOOMS.has(kind) && near(x, z, 4))
          .map(({ x, z, scale }) => ({ x, y: 0.38 * scale, z })),
      ],
      blooms,
      baths: placed('bird_bath').flatMap(({ x, z }) =>
        RIM_TURNS.map((a) => ({ x: x + Math.cos(a) * RIM.radius, y: RIM.height, z: z + Math.sin(a) * RIM.radius })),
      ),
      ponds: placed('pond').flatMap(({ x, z }) => POND_SPOTS.map(([dx, dz]) => ({ x: x + dx, y: 0.32, z: z + dz }))),
      banks: [
        ...placed('pond').flatMap(({ x, z }) => BANK_TURNS.map((a) => ({ x: x + Math.cos(a) * 0.95, y: 0.03, z: z - Math.sin(a) * 0.95 }))),
        ...brook
          .filter((at) => land.some(({ rect }) => within(rect, at)))
          .flatMap(({ x, y }) =>
            SIDES.filter(([dx, dy]) => !water.has(`${x + dx},${y + dy}`)).map(([dx, dy]) => ({ x: x + 0.5 + dx * 0.45, y: 0, z: y + 0.5 + dy * 0.45 })),
          ),
      ],
      arches: around('trellis_arch'),
      nests: around('nest_box'),
      hotels: around('bee_hotel'),
      logs: around('log_pile'),
      feeders: around('winter_feeder'),
      ground: open.filter(({ x, y }) => near(x + 0.5, y + 0.5, 2)).map(({ x, y }) => ({ x: x + 0.5, y: 0, z: y + 0.5 })),
      shelter: open.filter(besideTree).map(({ x, y }) => ({ x: x + 0.5, y: 0, z: y + 0.5 })),
      perches: this.plan.posts.map(({ x, y }) => ({ x: x + 0.5, y: 0.8, z: y + 0.5 })),
      lamps: [
        ...lamps.map(({ x, y, z }) => ({ x, y, z: z + 0.25 })),
        ...this.plan.decorations.filter(({ key, lit }) => key === 'lamp_post' && lit).map(({ x, z }) => ({ x, y: 2.28, z: z + 0.25 })),
      ],
      hosts: hostsOf(
        tops.flatMap(({ pot, at }) => pot.plants.map((plant) => ({ ...plant, at }))),
        [
          ...meadowHosts(this.farm, this.meadows),
          ...woodlandHosts(this.farm, this.meadows.plots, this.meadows.shrubs, this.meadows.today, this.look.mix),
        ],
      ),
    }
  }

  private regrow() {
    const { layout, pots, decorations, landscape } = this.farm
    const key = JSON.stringify([
      layout.rows,
      pots.map(({ tiles }) => tiles),
      decorations.map(({ x, y, turns }) => [x, y, turns]),
      landscape,
      this.meadows,
      this.farm.land.map(({ trail }) => trail),
    ])
    if (key === this.meadowKey) return
    this.meadowKey = key
    this.stage.scene.remove(this.meadow.group)
    this.meadow.dispose()
    const bought = this.farm.land.filter(({ owned }) => owned).map(({ rect }) => rect)
    const meadow = buildFarmMeadow(this.farm, this.meadows, this.look, bought)
    this.meadow = meadow
    this.meadowDetails = meadow.details
    this.stage.scene.add(this.meadow.group)
  }

  // A pot held while the farm refreshes stays in the hand only if its yard and its footprint are exactly as they were
  // when the drag began; a selection stays only if its yard has not moved or changed size. Otherwise the drag ends
  // here, the input controller is told and the page says why.
  private keepHeld(held: THREE.Vector3 | null | undefined) {
    const lifted = this.lifted
    if (lifted) {
      const pot = this.farm.pots.find(({ id }) => id === lifted.potId)
      const model = this.models.get(lifted.potId)
      const yard = pot && (yardAt(this.farm, { x: pot.tile_x, y: pot.tile_y }) ?? groundYard(this.farm))
      const before = lifted.yard
      const same =
        pot && yard && sameBox(yard, before) && yard.area_id === before.area_id && sameBox(potRect(yard, pot), lifted.start)
      if (model && held && yard && same) {
        model.position.copy(held)
        model.scale.setScalar(1.05)
        lifted.yard = yard
        lifted.legal = fitsYard(this.farm, yard, lifted.rect, lifted.potId, this.footing)
        this.mark(yard, lifted.rect, lifted.legal)
      } else {
        this.lifted = null
        this.overlay.clearMark()
        this.onLost()
        bridge.emit('move-pot-refused', { potId: lifted.potId, reason: 'changed' })
      }
    }
    const selecting = this.selecting
    if (selecting) {
      const yard = this.farm.layout.yards.find(({ area_id }) => area_id === selecting.yard.area_id)
      if (yard && sameBox(yard, selecting.yard)) {
        selecting.yard = yard
        selecting.legal = fitsYard(this.farm, yard, selecting.rect, null, this.footing)
        this.mark(yard, selecting.rect, selecting.legal)
      } else {
        this.clearSelection()
        this.onLost()
      }
    }
  }

  private rebuildLand() {
    const { scene } = this.stage
    scene.remove(this.land)
    disposeOwned(this.land)
    this.glow.forgetLights()
    const { land, buildings, boards, trees, wild, forest } = buildLand(this.plan, this.farm, this.glow, this.look, this.homeLook())
    this.land = land
    this.buildings = buildings
    this.wild = wild
    this.forest = forest
    scene.remove(this.overgrowth.group)
    this.overgrowth.dispose()
    const wilds = this.plan.wilds
    this.overgrowth = buildMeadow(
      overgrowthPlan(wilds.flatMap(({ tiles }) => tiles)),
      this.look,
      1.05,
      wilds.map(({ land }) => land.rect),
    )
    scene.add(this.overgrowth.group)
    this.boards = boards
    this.setGlow(this.glow.level)
    scene.add(land)
    const { width, height } = this.farm.layout
    const yards = chipYards(this.farm)
    bridge.emit(
      'yards',
      yards.map(({ area_id, name }) => ({ areaId: area_id, name })),
    )
    this.camera.setMap(this.plan.world.right, this.plan.world.bottom, yards, walkSouth(this.farm, this.footing))
    this.overlay.setLayout(this.farm)
    this.drift?.dispose()
    this.drift = this.shed(trees)
    if (this.drift) scene.add(this.drift.mesh)
    this.life?.dispose()
    this.life = addAmbientLife(scene, new THREE.Box3(new THREE.Vector3(2, 0.3, 2), new THREE.Vector3(width - 2, 3, height - 2)), {
      scale: 1.6,
      winter: this.season.mix.winter > 0.5,
      season: this.season.season,
      month: monthOf(this.season),
      ...this.passage,
      hero: this.walker.body.position,
      sound: (name) => sfx.play(name),
      meet: ({ key, name }, slot) => bridge.emit('visitor-met', { key, name, slot }),
      about: (keys) => bridge.emit('visitors-about', keys),
      near: ({ key }) => bridge.emit('visitor-near', key),
      laid: ({ key }, { plant, plantId }) => {
        if (plantId !== null) bridge.emit('visitor-laid', { key, plant, plantId })
      },
      sight: sightOf(this.stage.camera),
    })
    this.life.feel(this.weatherNow?.temperature_f ?? null, this.weatherNow?.dry_days ?? null, this.weatherNow?.yesterday_wind_deg ?? null)
    this.bees?.dispose()
    this.bees = addHiveBees(
      scene,
      () => {
        const { userData } = this.stage.scene
        return this.weatherNow !== null && beeWeather(this.weatherNow, Number(userData.precip ?? 0), Number(userData.glow ?? 0))
      },
      { season: this.season.season, hero: this.walker.body.position, sound: (name, options) => sfx.play(name, options) },
    )
    this.hens?.dispose()
    this.hens = addHens(scene)
    if (this.known) this.life.know(this.known)
    this.placeBroods()
    this.homestead?.dispose()
    this.homestead = buildHomestead(this.plan, this.farm, this.glow, this.season.season)
    scene.add(this.homestead.group)
    this.settleHome()
    this.placeCats()
    this.shedWatch?.dispose()
    this.shedWatch = addShedWatch(scene, shedSpots(this.plan.buildings[SHED]), {
      cat: () => this.cats[0] ?? null,
      mice: () => this.mice,
      hero: this.walker.body.position,
    })
    this.weather?.dispose()
    this.weather = createWeather(this.stage, boundsOf(this.farm, 0, 14), { scale: 1 })
    if (this.weatherNow) this.weather.set(this.weatherNow)
    this.weather.lie(this.ground === 'snowed')
    this.stage.frame(boundsOf(this.farm, 0, 3))
  }

  // One for each cat the farm has, the one it came with and any he adopted.
  private placeCats() {
    for (const cat of this.cats) cat.dispose()
    this.cats = Array.from({ length: this.farm.animals.cat }, (_, index) =>
      addCat(this.stage.scene, this.catPlace, {
        hero: this.walker.body.position,
        sound: () => sfx.play('mew'),
        wild: this.life,
        sight: sightOf(this.stage.camera),
        index,
      }),
    )
  }

  // The cat's sunny spots are open grass away from the trees' shade and clear of fences and buildings; its porch is
  // under the eave beside the cottage door. It walks the same tiles the gardener does.
  private catHome(): CatHome {
    const { rows } = this.farm.layout
    const near = (x: number, y: number, reach: number, kinds: string) => {
      for (let dy = -reach; dy <= reach; dy++)
        for (let dx = -reach; dx <= reach; dx++) if (kinds.includes(rows[y + dy]?.[x + dx] ?? '')) return true
      return false
    }
    const sunny = this.plan.ground.grass
      .filter((at) => freeForDecoration(this.farm, at) && !near(at.x, at.y, 2, 't') && !near(at.x, at.y, 1, 'fCSH'))
      .map(({ x, y }) => ({ x: x + 0.5, y: 0, z: y + 0.5 }))
    const door = doorOf(this.plan)
    const nook = this.home.level >= 2 ? porchNook(this.plan.buildings[COTTAGE]) : undefined
    const porch = nook ?? (door ? { x: door.x + 0.78, y: 0, z: door.front + 0.24 } : sunny[0])
    const tile = ({ x, z }: { x: number; z: number }) => ({ x: Math.floor(x), y: Math.floor(z) })
    const route: CatHome['route'] = (from, to) => {
      const end = tile(to)
      const goal = this.blocked.has(`${end.x},${end.y}`) ? { x: end.x, y: end.y + 1 } : end
      const path = findPath(this.farm, this.blocked, tile(from), goal)
      return path && [...path.map(({ x, y }) => ({ x: x + 0.5, y: 0, z: y + 0.5 })), to]
    }
    return { sunny, porch, nook, route }
  }

  // Autumn's leaves fall from every leafy broadleaf; spring's petals from the trees in blossom. They lie on grass only.
  private shed(trees: ReturnType<typeof buildLand>['trees']) {
    const { rows } = this.farm.layout
    const onGround = (x: number, z: number) => 'gt'.includes(rows[Math.floor(z)]?.[Math.floor(x)] ?? 'p')
    const { season } = this.season
    const spots = this.plan.ground.grass.filter(({ x, y }) => rows[y][x] === 'g')
    if (season === 'autumn') {
      const sources = trees.filter(({ pine, bare }) => !pine && !bare)
      return sources.length
        ? buildDrift(sources, {
            shape: 'leaf',
            colors: LITTER,
            falling: 120,
            resting: 500,
            size: 0.26,
            spots,
            scattered: Math.round(spots.length / 3),
            onGround,
          })
        : null
    }
    const sources = trees.filter(({ blossom }) => blossom)
    return season === 'spring' && sources.length
      ? buildDrift(sources, { shape: 'petal', colors: PETALS, falling: 50, resting: 200, size: 0.17, spots: [], scattered: 0, onGround })
      : null
  }

  private moveGhost(dt: number) {
    const beat = this.ghost?.tick(dt)
    if (beat === 'impact') sfx.play('place')
    if (beat === 'done') this.finishGhost()
    const carried = this.carried
    if (!carried) return
    if (carried.step === 'returning' && carried.ghost.held && carried.ghost.over) carried.ghost.send({ type: 'land' })
    const carriedBeat = carried.ghost.tick(dt)
    if (carriedBeat === 'impact') sfx.play('place')
    if (carriedBeat === 'done') this.finishCarry(carried)
  }

  private retint() {
    if (this.placing !== null && !this.ghost) this.summon(this.placing)
    const free =
      this.placing === null
        ? []
        : this.plan.ground.grass.filter((at) => this.placeableHere(at))
    this.overlay.setFree(free)
    const ghost = this.ghost
    if (ghost?.aiming && ghost.id === this.placing) this.aimAt(ghost.target)
    else this.frameGhost(Boolean(ghost?.held))
    this.stage.invalidate()
  }

  private floorPoint(clientX: number, clientY: number) {
    const { left, top, width, height } = this.view
    this.pointer.set(((clientX - left) / width) * 2 - 1, -((clientY - top) / height) * 2 + 1)
    this.raycaster.setFromCamera(this.pointer, this.stage.camera)
    return this.raycaster.ray.intersectPlane(this.floor, new THREE.Vector3())
  }

  dispose() {
    this.stopModels()
    this.stopRaise()
    if (this.clearing) {
      this.stopClearing()
      bridge.emit('land-cleared', this.clearing)
    }
    if (this.pending) bridge.emit('visits-pending', false)
    this.endWatch()
    this.resize.disconnect()
    this.walker.dispose()
    this.living.dispose()
    this.beds.dispose()
    this.bedFlash.dispose()
    this.sightline.dispose()
    this.greenhouse.dispose()
    this.life?.dispose()
    this.bats.dispose()
    this.fireflies.dispose()
    this.bees?.dispose()
    this.hens?.dispose()
    this.broodLayer?.dispose()
    for (const cat of this.cats) cat.dispose()
    this.shedWatch?.dispose()
    this.homestead?.dispose()
    this.smoke?.dispose()
    this.drift?.dispose()
    this.weather?.dispose()
    this.sky.dispose()
    this.dropGhost()
    if (this.carried) this.disposeGhost(this.carried.ghost)
    disposeOwned(this.decorations)
    this.flourish?.dispose()
    this.veil?.remove()
    setFrost(0, 0)
    this.asking.dispose()
    this.overlay.dispose()
    this.shadows.dispose()
    this.meadow.dispose()
    this.overgrowth.dispose()
    this.landscape.dispose()
    disposeOwned(this.land)
    letGo(this.things)
    this.glow.dispose()
  }
}

function frameRate(canvas: HTMLCanvasElement, stage: Stage) {
  const readout = document.createElement('p')
  readout.className = 'pointer-events-none absolute top-40 left-1/2 -translate-x-1/2 whitespace-nowrap rounded lg:top-2 bg-ink/60 px-2 py-1 text-xs text-paper tabular-nums'
  canvas.after(readout)
  let frames = 0
  let since = performance.now()
  const stop = stage.onTick(() => {
    frames++
    const now = performance.now()
    if (now - since < 1000) return
    const { calls, triangles } = stage.drawn()
    const millions = (n: number) => `${(n / 1e6).toFixed(2)}M`
    readout.textContent =
      `${Math.round((frames * 1000) / (now - since))} fps · ${calls}/${FARM_BUDGET.calls} calls · ` +
      `${millions(triangles)}/${millions(FARM_BUDGET.triangles)} tris`
    frames = 0
    since = now
  })
  return () => {
    stop()
    readout.remove()
  }
}

export interface Where {
  latitude: number
  longitude: number
  timezone: string
}

export interface StartState {
  editing: boolean
  placing: PlaceMode | null
  season: SeasonNow
  at?: Point
  view?: { current: CameraView | undefined }
}

export function startFarm(theatre: Theatre, farm: FarmOut, where: Where, { editing, placing, season, at, view }: StartState) {
  const { canvas } = theatre
  canvas.style.cursor = 'grab'
  const stage = theatre.stage(where, { tone: lightTone(season.mix) })
  const scene = new FarmScene3D(stage, canvas, farm, season, where)
  const input = createInput(scene, editing)
  scene.onLost = input.lost
  if (editing) scene.setEditMode(true)
  const stopTick = stage.onTick((dt) => scene.tick(dt))
  if (at) scene.arriveAt(at, view?.current)
  else if (view?.current) scene.camera.resume(view.current)
  else scene.open(where.timezone)
  scene.setPlaceMode(placing)
  const stopRate = new URLSearchParams(window.location.search).has('fps') ? frameRate(canvas, stage) : () => {}

  const menu = (event: Event) => event.preventDefault()
  const listening = new AbortController()
  const { signal } = listening
  canvas.addEventListener('pointerdown', input.down, { signal })
  canvas.addEventListener('pointermove', input.move, { signal })
  canvas.addEventListener('pointerup', input.up, { signal })
  canvas.addEventListener('pointercancel', input.cancel, { signal })
  canvas.addEventListener('pointerleave', input.leave, { signal })
  canvas.addEventListener('wheel', input.wheel, { passive: false, signal })
  canvas.addEventListener('contextmenu', menu, { signal })
  window.addEventListener('keydown', input.keyDown)
  window.addEventListener('keyup', input.keyUp)
  window.addEventListener('blur', input.blur)

  const offs = [
    bridge.on('set-farm', (next) => scene.setFarm(next)),
    bridge.on('set-place-mode', (next) => scene.setPlaceMode(next)),
    bridge.on('set-weather', (now) => scene.setWeather(now)),
    bridge.on('set-ground', (ground) => scene.setGround(ground)),
    bridge.on('set-view-inset', (inset) => scene.setInset(inset)),
    bridge.on('set-sky-gap', (gap) => scene.setSkyGap(gap)),
    bridge.on('move-pot-result', ({ potId, ok }) => scene.moveResult(potId, ok)),
    bridge.on('move-decoration-result', ({ id, ok }) => scene.decorationResult(id, ok)),
    bridge.on('clear-selection', () => scene.clearSelection()),
    bridge.on('set-landscape-tool', (tool) => scene.setLandscapeTool(tool)),
    bridge.on('clear-stroke', () => scene.clearStroke()),
    bridge.on('focus-yard', (areaId) => scene.focusYard(areaId)),
    bridge.on('sheet-pot', (potId) => scene.noteSheet(potId)),
    bridge.on('sheet-today', (open) => scene.noteToday(open)),
    bridge.on('sheet-decoration', (id) => scene.noteDecorationSheet(id)),
    bridge.on('zoom-by', (ratio) => scene.zoomBy(ratio)),
    bridge.on('find-hero', () => scene.findHero()),
    bridge.on('overview', () => scene.overview()),
    bridge.on('retry-hero', () => scene.retryHero()),
    bridge.on('quest-answered', ({ potId, kind, care }) => scene.visit(potId, kind, care)),
    bridge.on('gather-at', (potId) => scene.gather(potId)),
    bridge.on('quests-answered', ({ potIds, kind, care }) => scene.visitAll(potIds, kind, care)),
    bridge.on('resolve-visits', () => scene.resolveVisits()),
    bridge.on('answers-undone', (undone) => scene.withdrawVisits(undone)),
    bridge.on('round-to', (potIds) => scene.stopAt(potIds)),
    bridge.on('round-end', () => scene.endRound()),
    bridge.on('celebrate', () => scene.celebrate()),
    bridge.on('season-tour', () => scene.seasonTour()),
    bridge.on('skip-tour', () => scene.skipTour()),
    bridge.on('snap-postcard', (take) => take(scene.postcard())),
    bridge.on('snap-moment', ({ potId, take }) => take(scene.postcard(potId))),
    bridge.on('offer-plant', ({ potId, plantId }) => scene.offerPlant(potId, plantId)),
    bridge.on('show-milestone', ({ potId, plantId, milestone }) => scene.showMilestone(potId, plantId, milestone)),
    bridge.on('show-first', (kind) => scene.showFirst(kind)),
    bridge.on('clear-land', (key) => scene.clearLand(key)),
    bridge.on('show-growth', ({ potId, plantId }) => scene.showGrowth(potId, plantId)),
    bridge.on('set-sightings', (keys) => scene.setSightings(keys)),
    bridge.on('set-sketched', (keys) => scene.setSketched(keys)),
    bridge.on('watch-visitor', (slot) => scene.watchVisitor(slot)),
    bridge.on('set-meadows', (meadows) => scene.setMeadows(meadows)),
    bridge.on('set-broods', (broods) => scene.setBroods(broods)),
    bridge.on('set-mice', (mice) => scene.setMice(mice)),
    bridge.on('count-began', () => scene.recount()),
    bridge.on('show-visitor', (slot) => scene.showVisitor(slot)),
    bridge.on('hold-home', () => scene.holdHome()),
    bridge.on('show-upgrade', (level) => scene.showUpgrade(level)),
    bridge.on('act', () => scene.act()),
    bridge.on('set-edit-mode', (on) => {
      if (on === input.editing) return
      input.setEditing(on)
      scene.setEditMode(on)
    }),
  ]
  return () => {
    offs.forEach((off) => off())
    window.removeEventListener('keydown', input.keyDown)
    window.removeEventListener('keyup', input.keyUp)
    window.removeEventListener('blur', input.blur)
    input.dispose()
    stopTick()
    stopRate()
    if (view) view.current = scene.camera.snapshot()
    scene.dispose()
    stage.dispose()
    listening.abort()
    canvas.style.cursor = ''
  }
}
