import * as THREE from 'three'
import { sfx } from '../audio'
import type { FarmOut, QuestKind, Yard } from '../api/types'
import {
  buildBedPatch,
  buildCloche,
  buildHero,
  buildMarker,
  buildPlant,
  buildPot,
  createStage,
  createWeather,
  type Hero,
  POT_DIMS,
  addAmbientLife,
  animatePlantIn,
  playWaterSplash,
  popMarker,
  setPlantSway,
  soilHeight,
  type Stage,
} from '../world'
import { lightFor } from '../world/light'
import { reducedMotion } from '../world/motion'
import { sunPhase } from '../world/sun'
import { bridge, type CellRect, type ViewInset } from './bridge'
import {
  type Box2,
  cellIn,
  fitsYard,
  freeCells,
  gateInset,
  homeOf,
  insetMatters,
  refusal,
  ringTiles,
  HOLD_MS,
  isTap,
  potRect,
  type Rect,
  rectFrom,
  snapMove,
  type Spring,
  springFor,
  TAP_MS,
  throwOf,
  TAP_SLOP,
  yardAt,
} from './edit'
import { buildingModel, decoration, FENCE, gate, Glow, paint, part, TREE } from './farmModels'
import { plantSpots } from '../garden/sceneModel'
import { centre, type FarmPlan, footprintScale, planFarm, type PlannedPot } from './farmPlan'
import {
  approach,
  clampDistance,
  coast,
  eyeFor,
  FOV,
  frameGround,
  type Ground,
  groundAt,
  MEDIUM,
  viewLimits,
  reach,
  rubberBand,
  shortestTurn,
  zoomToward,
} from './follow'
import {
  arrival,
  blockedTiles,
  BUILDINGS,
  type Direction,
  directionTo,
  type Interaction,
  panelAt,
  interactionAt,
  placeable,
  type Point,
  pointOf,
  tapAction,
  tapRoute,
  trapped,
} from './grid'
import { act, actionFor, heldShelter, type Visit, type VisitState } from './visits'

const STEP_S = 0.2
const HERO_SCALE = 1.45
const MARKER_SCALE = 1.25
const LIFT = 0.35
const LONG_PRESS_MS = 400
const SETTLE_HOLD_MS = 300
const RIM = 0.6
const LEGAL = 0x8fdc5a
const ILLEGAL = 0xe0402a
const KEYS: Record<string, Direction> = {
  ArrowUp: 'up',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowDown: 'down',
  w: 'up',
  a: 'left',
  d: 'right',
  s: 'down',
}
const FACING: Record<Direction, number> = { up: Math.PI, down: 0, left: -Math.PI / 2, right: Math.PI / 2 }
const HIT = new THREE.CylinderGeometry(0.45, 0.45, 1.4, 8)
const HIDDEN = new THREE.MeshBasicMaterial({ visible: false })
const GROUND_COLORS = {
  grass: [0x7bc369, 0x88cc73],
  path: [0xdcbc86, 0xe2c38f],
  yard: [0xddd0b0, 0xe6d9bb],
  soil: [0x6b4a32, 0x725037],
} as const

interface Place {
  latitude: number
  longitude: number
}

// Painted boards for names: a pale board with dark, bold lettering, and the face lit from within as the evening
// glow rises, so it reads by day and by night.
function signMaker(textures: THREE.Texture[], boards: THREE.MeshStandardMaterial[]) {
  return (text: string, w: number, h: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = Math.round((512 * h) / w)
    const context = canvas.getContext('2d')
    if (context) {
      context.fillStyle = '#fbf3e1'
      context.fillRect(0, 0, canvas.width, canvas.height)
      let size = Math.round(canvas.height * 0.68)
      context.font = `800 ${size}px system-ui, sans-serif`
      while (context.measureText(text).width > canvas.width * 0.9 && size > 12) {
        size -= 2
        context.font = `800 ${size}px system-ui, sans-serif`
      }
      context.fillStyle = '#2b1d14'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(text, canvas.width / 2, canvas.height * 0.54)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    textures.push(texture)
    const board = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.9,
      emissive: 0xffffff,
      emissiveMap: texture,
      emissiveIntensity: 0.12,
    })
    boards.push(board)
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), board)
  }
}

function instanced(geometry: THREE.BufferGeometry, material: THREE.Material, count: number, shadow = true) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(count, 1))
  mesh.count = count
  mesh.castShadow = shadow
  mesh.receiveShadow = true
  return mesh
}

const matrix = new THREE.Matrix4()
const turnQuaternion = new THREE.Quaternion()
const up = new THREE.Vector3(0, 1, 0)
const at = new THREE.Vector3()
const scale = new THREE.Vector3()
const place = (x: number, y: number, z: number, size = 1, turn = 0) =>
  matrix.compose(at.set(x, y, z), turnQuaternion.setFromAxisAngle(up, turn), scale.setScalar(size))

const shade = new THREE.Color()
const tone = (from: number, to: number, k: number) => shade.setHex(from).lerp(new THREE.Color(to), k)
const noise = (x: number, y: number) => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453
  return n - Math.floor(n)
}

function buildLand(plan: FarmPlan, farm: FarmOut, glow: Glow, sign: ReturnType<typeof signMaker>) {
  const land = new THREE.Group()
  const { width, depth } = plan
  part(land, new THREE.BoxGeometry(width, 1.2, depth), paint(0x9a7650, 1), width / 2, -0.61, depth / 2)
  part(land, new THREE.BoxGeometry(width - 4, 1.4, depth - 4), paint(0x7b6a5c, 1), width / 2, -1.8, depth / 2, false)

  const tile = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const flagstone = new THREE.BoxGeometry(0.9, 0.05, 0.9)
  const heights = { grass: 0, path: 0.008, yard: 0.025, soil: 0.012 }
  for (const kind of ['grass', 'path', 'yard', 'soil'] as const) {
    const tiles = plan.ground[kind]
    const material = new THREE.MeshStandardMaterial({ roughness: 1 })
    const mesh = instanced(kind === 'yard' ? flagstone : tile, material, tiles.length, false)
    const [from, to] = GROUND_COLORS[kind]
    tiles.forEach(({ x, y }, i) => {
      mesh.setMatrixAt(i, place(x + 0.5, heights[kind], y + 0.5))
      mesh.setColorAt(i, tone(from, to, noise(x, y)))
    })
    land.add(mesh)
  }
  const grout = instanced(tile, paint(0xa89c80, 1), plan.ground.yard.length, false)
  plan.ground.yard.forEach(({ x, y }, i) => grout.setMatrixAt(i, place(x + 0.5, 0.006, y + 0.5)))
  land.add(grout)
  for (const yard of farm.layout.yards.filter(({ kind }) => kind === 'bed')) {
    const edge = paint(0x8f6238)
    const long = new THREE.BoxGeometry(yard.w + 0.12, 0.12, 0.08)
    const short = new THREE.BoxGeometry(0.08, 0.12, yard.h)
    for (const z of [yard.y - 0.03, yard.y + yard.h + 0.03]) part(land, long, edge, yard.x + yard.w / 2, 0.06, z)
    for (const x of [yard.x - 0.03, yard.x + yard.w + 0.03]) part(land, short, edge, x, 0.06, yard.y + yard.h / 2)
  }

  const trunks = instanced(TREE.trunk(), paint(0x7a5a3a), plan.trees.length)
  plan.trees.forEach(({ x, z, scale: size, turn }, i) => trunks.setMatrixAt(i, place(x, 0, z, size, turn)))
  land.add(trunks)
  for (const pine of [false, true]) {
    const trees = plan.trees.filter((tree) => tree.pine === pine)
    const layers = pine ? TREE.pine() : TREE.round()
    const colors = pine ? TREE.pineColors : TREE.roundColors
    layers.forEach((layer, k) => {
      const mesh = instanced(layer, new THREE.MeshStandardMaterial({ roughness: 0.85 }), trees.length)
      trees.forEach(({ x, z, scale: size, turn }, i) => {
        mesh.setMatrixAt(i, place(x, 0, z, size, turn))
        mesh.setColorAt(i, tone(colors[k], 0x2f6a3a, noise(x * 3, z * 7) * 0.35))
      })
      land.add(mesh)
    })
  }

  const posts = instanced(FENCE.post(), FENCE.material(), plan.posts.length)
  plan.posts.forEach(({ x, y }, i) => posts.setMatrixAt(i, place(x + 0.5, 0.39, y + 0.5)))
  const rails = instanced(FENCE.rail(), FENCE.material(), plan.rails.length * 2)
  plan.rails.forEach(({ x, z, along }, i) =>
    [0.3, 0.58].forEach((y, k) => rails.setMatrixAt(i * 2 + k, place(x, y, z, 1, along === 'x' ? 0 : Math.PI / 2))),
  )
  land.add(posts, rails)

  for (const { x, z, name, side } of plan.gates) {
    const arch = gate(name, sign, side)
    arch.position.set(x, 0, z)
    land.add(arch)
  }
  const buildings: THREE.Object3D[] = []
  for (const building of plan.buildings) {
    const model = buildingModel(building, glow, sign)
    model.position.set(building.x, 0, building.z)
    const { x, y } = farm.layout[building.name]
    model.userData.tile = { x, y }
    land.add(model)
    buildings.push(model)
  }
  return { land, targets: buildings }
}

function potModel({ pot, bed, mark }: PlannedPot) {
  const group = new THREE.Group()
  const { pot: [sx, sy, sz], plant: grown } = footprintScale(pot)
  const vessel = bed ? buildBedPatch(pot.size) : buildPot(pot.size, pot.id)
  const across = POT_DIMS[pot.size].radius * 2.5
  if (bed) vessel.scale.set((pot.w * 0.96) / across, 1, (pot.h * 0.96) / across)
  else vessel.scale.set(sx, sy, sz)
  group.add(vessel)
  const base = bed ? 0.03 : soilHeight(pot.size) * sy
  const reach = bed ? 0.42 : POT_DIMS[pot.size].radius * 1.1
  const spots = plantSpots(pot.plants.length)
  const leaves = new THREE.Box3()
  pot.plants.forEach((plant, i) => {
    const model = buildPlant(plant, plant.stage)
    model.scale.setScalar(grown)
    const [dx, dz] = spots[i]
    model.position.set(dx * reach * (bed ? pot.w : sx), base, dz * reach * (bed ? pot.h : sz))
    if (pot.sheltered) setPlantSway(model, false)
    model.userData.plantId = plant.id
    model.userData.stage = plant.stage
    group.add(model)
    leaves.expandByObject(model)
  })
  if (pot.sheltered) {
    const cloche = buildCloche(pot.size)
    const bell = new THREE.Box3().setFromObject(cloche)
    const lip = POT_DIMS[pot.size].radius * 1.12
    const rim = bed ? [pot.w * 0.48, pot.h * 0.48] : [lip * sx, lip * sz]
    const core = (low: number, high: number) => Math.max(-low, high) * 0.72
    const spread = leaves.isEmpty() ? [0, 0] : [core(leaves.min.x, leaves.max.x), core(leaves.min.z, leaves.max.z)]
    const top = leaves.isEmpty() ? base + 0.3 : leaves.max.y
    cloche.scale.set(
      Math.max(rim[0], spread[0]) / bell.max.x,
      (top + 0.08) / bell.max.y,
      Math.max(rim[1], spread[1]) / bell.max.z,
    )
    group.add(cloche)
  }
  if (mark) {
    const marker = buildMarker(mark)
    marker.scale.setScalar(MARKER_SCALE)
    marker.position.y = new THREE.Box3().setFromObject(group).max.y + 0.4
    group.add(marker)
    group.userData.marker = marker
  }
  part(group, HIT, HIDDEN, 0, 0.7, 0, false).scale.set(pot.w, 1, pot.h)
  group.userData.potId = pot.id
  return group
}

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

function yardGrid(yards: Yard[]) {
  const points: number[] = []
  for (const { x, y, w, h } of yards) {
    for (let i = 0; i <= w; i++) points.push(x + i, 0.07, y, x + i, 0.07, y + h)
    for (let j = 0; j <= h; j++) points.push(x, 0.07, y + j, x + w, 0.07, y + j)
  }
  return new THREE.LineSegments(
    new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)),
    new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.5 }),
  )
}

// A square outline one unit across, flat on the ground: stretched over a footprint it reads as a frame, not a fill.
function frameGeometry(border = 0.07) {
  const outer = new THREE.Shape([
    new THREE.Vector2(-0.5, -0.5),
    new THREE.Vector2(0.5, -0.5),
    new THREE.Vector2(0.5, 0.5),
    new THREE.Vector2(-0.5, 0.5),
  ])
  const inner = 0.5 - border
  outer.holes.push(
    new THREE.Path([
      new THREE.Vector2(-inner, -inner),
      new THREE.Vector2(-inner, inner),
      new THREE.Vector2(inner, inner),
      new THREE.Vector2(inner, -inner),
    ]),
  )
  return new THREE.ShapeGeometry(outer).rotateX(-Math.PI / 2)
}

export class FarmScene3D {
  private farm: FarmOut
  private plan: FarmPlan
  private tile: Point
  private blocked = new Set<string>()
  private route: Point[] = []
  private walking = false
  private placing: number | null = null
  private asked: number | null = null
  private editing = false
  private grid: THREE.LineSegments | null = null
  private models = new Map<number, THREE.Object3D>()
  private hovered: number | null = null
  private lifted: Lifted | null = null
  private selecting: { yard: Yard; from: Point; rect: Rect; legal: boolean } | null = null
  private readonly settling = new Map<number, Settling>()
  private readonly outline = new THREE.Mesh(
    new THREE.RingGeometry(0.5, 0.57, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.9, depthWrite: false }),
  )
  private readonly marquee = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.55, depthWrite: false }),
  )
  private readonly rim = new THREE.Mesh(
    frameGeometry(0.06),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, depthTest: false }),
  )
  private readonly destination = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.24, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xfff6dc, transparent: true, opacity: 0.85, depthWrite: false }),
  )
  private plantable: THREE.InstancedMesh | null = null
  private paved: THREE.InstancedMesh | null = null
  private frozenUntil = 0
  private opened: Interaction | null = null
  private sheetPot: number | null = null
  private beforeSheet: { focus: Ground; distance: number } | null = null
  private readonly moving = new THREE.Mesh(
    frameGeometry(0.08),
    new THREE.MeshBasicMaterial({ color: 0xfff1b8, transparent: true, opacity: 0.85, depthWrite: false }),
  )
  private zoomTarget: number | null = null
  private held: Direction[] = []
  private hero: Hero | null = null
  private readonly body = new THREE.Group()
  private gone = false
  private readonly glow = new Glow()
  private readonly textures: THREE.Texture[] = []
  private readonly boards: THREE.MeshStandardMaterial[] = []
  private readonly life: ReturnType<typeof addAmbientLife>
  private stages = new Map<number, string>()
  private readonly tint: THREE.InstancedMesh
  private land = new THREE.Group()
  private things = new THREE.Group()
  private targets: THREE.Object3D[] = []
  private landTargets: THREE.Object3D[] = []
  private landKey = ''
  private step = { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1 }
  private facing = 0
  private pose: 'idle' | 'walk' = 'idle'
  private visits: Visit[] = []
  private visiting: VisitState | null = null
  private cloches = new Map<number, boolean>()
  private focus: Ground = { x: 0, z: 0 }
  private raw: Ground = { x: 0, z: 0 }
  private velocity: Ground = { x: 0, z: 0 }
  private distance = 20
  private following = false
  private panning: { grab: Ground; last: [number, number, number] } | null = null
  private readonly scratch = new THREE.PerspectiveCamera()
  private inset: ViewInset = { left: 0, right: 0, top: 0, bottom: 0 }
  private glide: Ground = { x: 0, z: 0 }
  private waitingInset: ViewInset | null = null
  private clock = 0
  private glowLevel = 0
  private readonly raycaster = new THREE.Raycaster()
  private readonly floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

  constructor(
    private readonly stage: Stage,
    private readonly canvas: HTMLCanvasElement,
    farm: FarmOut,
  ) {
    this.farm = farm
    this.plan = planFarm(farm)
    this.tile = pointOf(farm.layout.spawn)
    const { scene } = stage
    if (scene.fog instanceof THREE.Fog) scene.background = scene.fog.color
    buildHero({ outfit: farm.outfit, beard: farm.beard }).then((hero) => {
      if (this.gone) return
      hero.object.scale.setScalar(HERO_SCALE)
      hero.play(this.pose)
      this.body.add(hero.object)
      this.hero = hero
      stage.invalidate()
    })
    this.life = addAmbientLife(
      scene,
      new THREE.Box3(new THREE.Vector3(2, 0.3, 2), new THREE.Vector3(farm.layout.width - 2, 3, farm.layout.height - 2)),
      { size: 1.6 },
    )
    this.tint = instanced(
      frameGeometry(0.08),
      new THREE.MeshBasicMaterial({ color: 0xfff4d6, transparent: true, opacity: 0.45, depthWrite: false }),
      farm.layout.width * farm.layout.height,
      false,
    )
    this.tint.count = 0
    this.outline.visible = false
    this.marquee.visible = false
    this.marquee.renderOrder = 3
    this.rim.visible = false
    this.rim.renderOrder = 6
    this.destination.visible = false
    this.moving.visible = false
    scene.add(this.moving)
    scene.add(this.land, this.things, this.body, this.life.object, this.tint, this.outline, this.marquee)
    scene.add(this.rim, this.destination)
    this.draw()
    this.stand(this.tile)
  }

  setFarm(farm: FarmOut) {
    this.farm = farm
    this.plan = planFarm(farm)
    this.draw()
    if (trapped(farm, this.blocked, this.tile)) this.stand(pointOf(farm.layout.spawn))
    else if (this.visiting?.phase === 'walking') this.route = this.routeTo(this.visiting.visit.potId) ?? []
  }

  setPlaceMode(placing: number | null) {
    this.placing = placing
    const decoration = this.farm.decorations.find(({ id }) => id === placing)
    this.moving.visible = Boolean(decoration && decoration.x !== null && decoration.y !== null)
    if (decoration?.x != null && decoration.y != null)
      this.moving.position.set(decoration.x + 0.5, 0.08, decoration.y + 0.5)
    this.retint()
  }

  setGlow(level: number) {
    this.glowLevel = level
    this.glow.set(level)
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

  // From the moment a pot is lifted or a selection starts until a dropped pot has settled, plus a breath, the camera
  // does not move at all.
  private get frozen() {
    return Boolean(this.lifted || this.selecting || this.settling.size || performance.now() < this.frozenUntil)
  }

  setInset(inset: ViewInset) {
    const { apply, waiting } = gateInset(this.frozen, this.waitingInset, inset)
    this.waitingInset = waiting
    if (apply) this.placeInset(apply)
  }

  // A changed inset glides the view so the ground at the middle of the old uncovered area ends up at the middle of
  // the new one: what the owner was looking at stays in sight as a panel opens or closes.
  // A pot sheet that rises over most of a phone screen moves the view to the tapped pot, centred above the sheet,
  // and its closing brings the earlier view back.
  noteSheet(potId: number) {
    this.sheetPot = potId
  }

  private placeInset(inset: ViewInset) {
    const first = !this.inset.left && !this.inset.right && !this.inset.top && !this.inset.bottom
    const rect = this.canvas.getBoundingClientRect()
    const tall = inset.bottom > rect.height * 0.4
    const pot = this.farm.pots.find(({ id }) => id === this.sheetPot)
    if (tall && pot && !this.beforeSheet) {
      this.beforeSheet = { focus: { ...this.focus }, distance: this.distance }
      this.inset = inset
      const around = { x: pot.tile_x - 1.5, y: pot.tile_y - 1.5, w: pot.w + 3, h: pot.h + 3 }
      return this.lookAt(this.frameBoxes([around]), false)
    }
    if (!tall && this.beforeSheet) {
      const { focus, distance } = this.beforeSheet
      this.beforeSheet = null
      this.sheetPot = null
      this.inset = inset
      this.glide = { x: focus.x - this.focus.x, z: focus.z - this.focus.z }
      this.zoomTarget = distance
      return
    }
    const middle = ({ left, right, top, bottom }: ViewInset) =>
      this.groundUnder(
        rect.left + left + (rect.width - left - right) / 2,
        rect.top + top + (rect.height - top - bottom) / 2,
        rect,
        this.focus,
      )
    const before = middle(this.inset)
    const after = middle(inset)
    const matters = insetMatters(this.inset, inset, rect.width, rect.height, this.yardBoxes())
    this.inset = inset
    if (first && !this.following && !this.panning) return this.frameHome()
    if (matters && before && after)
      this.glide = { x: this.glide.x + before.x - after.x, z: this.glide.z + before.z - after.z }
  }

  // Where each yard lies on screen now, for deciding whether a new HUD inset would cover one.
  private yardBoxes(): Box2[] {
    const rect = this.canvas.getBoundingClientRect()
    const corner = new THREE.Vector3()
    return this.farm.layout.yards.map(({ x, y, w, h }) => {
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
      for (const [cx, cz] of [
        [x, y],
        [x + w, y],
        [x, y + h],
        [x + w, y + h],
      ]) {
        corner.set(cx, 0, cz).project(this.stage.camera)
        const sx = ((corner.x + 1) / 2) * rect.width
        const sy = ((1 - corner.y) / 2) * rect.height
        box.left = Math.min(box.left, sx)
        box.right = Math.max(box.right, sx)
        box.top = Math.min(box.top, sy)
        box.bottom = Math.max(box.bottom, sy)
      }
      return box
    })
  }

  // How far the view's centre must sit from a point for that point to show in the middle of the uncovered area.
  private shift(): Ground {
    return this.shiftFrom(this.focus)
  }

  private shiftFrom(focus: Ground): Ground {
    const rect = this.canvas.getBoundingClientRect()
    const { left, right, top, bottom } = this.inset
    const middle = this.groundUnder(rect.left + rect.width / 2, rect.top + rect.height / 2, rect, focus)
    const open = this.groundUnder(
      rect.left + left + (rect.width - left - right) / 2,
      rect.top + top + (rect.height - top - bottom) / 2,
      rect,
      focus,
    )
    return middle && open ? { x: middle.x - open.x, z: middle.z - open.z } : { x: 0, z: 0 }
  }

  // The opening view: the yards and buildings on a wide screen, the yard nearest the hero and the hero on a narrow one,
  // framed inside the part of the screen the HUD leaves uncovered.
  frameHome() {
    const { layout } = this.farm
    const yards = layout.yards.length ? layout.yards : [{ x: layout.spawn[0], y: layout.spawn[1], w: 1, h: 1, area_id: 0 }]
    if (this.aspect() < 1) {
      const busy = (yard: Yard) =>
        this.farm.pots.filter((pot) => yardAt(this.farm, { x: pot.tile_x, y: pot.tile_y }) === yard)
      const score = (yard: Yard) => {
        const pots = busy(yard)
        return [pots.reduce((sum, pot) => sum + pot.open_quest_kinds.length, 0), pots.length]
      }
      const [first] = [...layout.yards].sort((a, b) => {
        const [qa, pa] = score(a)
        const [qb, pb] = score(b)
        return qb - qa || pb - pa
      })
      if (first) {
        this.lookAt(this.frameBoxes([first]), true)
        return this.reportYard(first.area_id)
      }
    }
    const hero = { x: this.tile.x, y: this.tile.y, w: 1, h: 1 }
    const plain = this.frameBoxes([...yards, hero])
    const wide = this.frameBoxes([...yards, hero, ...BUILDINGS.map((name) => layout[name])])
    this.lookAt(wide.distance <= plain.distance * 1.25 ? wide : plain, true)
  }

  // Eases to one yard, filling the uncovered area with it; the page's yard switcher sends this.
  focusYard(areaId: number) {
    const yard = this.farm.layout.yards.find(({ area_id }) => area_id === areaId)
    if (!yard) return
    this.lookAt(this.frameBoxes([yard]), false)
    this.reportYard(areaId)
  }

  private shownYard: number | null = null

  private reportYard(areaId: number) {
    if (areaId === this.shownYard) return
    this.shownYard = areaId
    bridge.emit('yard-focused', areaId)
  }

  // The yard nearest the middle of the uncovered area, told to the page when it changes after a pan.
  private yardInView() {
    const middle = { x: this.focus.x - this.shift().x, z: this.focus.z - this.shift().z }
    const [nearest] = [...this.farm.layout.yards].sort(
      (a, b) =>
        Math.hypot(a.x + a.w / 2 - middle.x, a.y + a.h / 2 - middle.z) -
        Math.hypot(b.x + b.w / 2 - middle.x, b.y + b.h / 2 - middle.z),
    )
    if (nearest) this.reportYard(nearest.area_id)
  }

  // What the pointer would do here: open a pot or a building, or grab the ground.
  cursorAt(clientX: number, clientY: number, rect: DOMRect) {
    if (this.potUnder(clientX, clientY, rect) !== null) return 'pointer'
    return this.stage.pick(clientX, clientY, this.landTargets) ? 'pointer' : 'grab'
  }

  // The camera that shows these boxes whole inside the part of the canvas the HUD leaves uncovered.
  private frameBoxes(boxes: { x: number; y: number; w: number; h: number }[]) {
    const { left: coverLeft, right: coverRight, top: coverTop, bottom: coverBottom } = this.inset
    const width = Math.max(this.canvas.clientWidth - coverLeft - coverRight, 1)
    const height = Math.max(this.canvas.clientHeight - coverTop - coverBottom, 1)
    const full = Math.max(this.canvas.clientHeight, 1) / height
    const { focus, distance } = frameGround(
      {
        left: Math.min(...boxes.map(({ x }) => x)) - 0.6,
        right: Math.max(...boxes.map(({ x, w }) => x + w)) + 0.6,
        top: Math.min(...boxes.map(({ y }) => y)) - 0.6,
        bottom: Math.max(...boxes.map(({ y, h }) => y + h)) + 0.6,
      },
      width / height,
    )
    return { centre: focus, distance: distance * full }
  }

  private lookAt({ centre, distance }: { centre: Ground; distance: number }, now: boolean) {
    const target = this.clampDistance(distance)
    const shiftAt = (from: Ground) => {
      const keep = this.distance
      this.distance = target
      const shift = this.shiftFrom(from)
      this.distance = keep
      return shift
    }
    const shift = shiftAt(centre)
    const limits = viewLimits(target, this.aspect(), this.plan.width, this.plan.depth)
    const clamp = (at: number, [low, high]: number[]) => Math.min(high, Math.max(low, at))
    const goal = { x: clamp(centre.x + shift.x, limits.x), z: clamp(centre.z + shift.z, limits.z) }
    this.following = false
    this.velocity = { x: 0, z: 0 }
    if (now) {
      this.distance = target
      this.focus = goal
      this.raw = { ...goal }
      this.glide = { x: 0, z: 0 }
      this.zoomTarget = null
      return
    }
    this.glide = { x: goal.x - this.focus.x, z: goal.z - this.focus.z }
    this.zoomTarget = target
  }

  private clampDistance(distance: number) {
    return clampDistance(distance, this.aspect())
  }

  findHero() {
    this.following = true
    this.panning = null
    this.zoomTarget = this.clampDistance(MEDIUM)
  }

  private aspect() {
    return Math.max(this.canvas.clientWidth, 1) / Math.max(this.canvas.clientHeight, 1)
  }

  private groundUnder(clientX: number, clientY: number, rect: DOMRect, focus: Ground) {
    const ndc: [number, number] = [
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    ]
    return groundAt(focus, this.distance, rect.width / Math.max(rect.height, 1), ndc)
  }

  panStart(clientX: number, clientY: number, rect: DOMRect) {
    const grab = this.groundUnder(clientX, clientY, rect, this.focus)
    if (!grab) return
    this.following = false
    this.raw = { ...this.focus }
    this.velocity = { x: 0, z: 0 }
    this.panning = { grab, last: [this.raw.x, this.raw.z, performance.now()] }
  }

  panMove(clientX: number, clientY: number, rect: DOMRect) {
    const panning = this.panning
    const under = panning && this.groundUnder(clientX, clientY, rect, this.raw)
    if (!panning || !under) return
    this.raw = { x: this.raw.x + panning.grab.x - under.x, z: this.raw.z + panning.grab.z - under.z }
    const now = performance.now()
    const dt = Math.max((now - panning.last[2]) / 1000, 0.004)
    const blend = Math.min(1, dt * 20)
    this.velocity = {
      x: this.velocity.x + ((this.raw.x - panning.last[0]) / dt - this.velocity.x) * blend,
      z: this.velocity.z + ((this.raw.z - panning.last[1]) / dt - this.velocity.z) * blend,
    }
    panning.last = [this.raw.x, this.raw.z, now]
  }

  panEnd(fling: boolean) {
    if (!this.panning) return
    this.yardInView()
    if (!fling || performance.now() - this.panning.last[2] > 80) this.velocity = { x: 0, z: 0 }
    this.panning = null
    this.focus = { ...this.focus }
  }

  zoomAt(clientX: number, clientY: number, rect: DOMRect, ratio: number) {
    const point = this.groundUnder(clientX, clientY, rect, this.focus)
    const next = this.clampDistance(this.distance * ratio)
    this.zoomTarget = null
    if (point) this.focus = zoomToward(this.focus, point, next / this.distance)
    this.raw = { ...this.focus }
    this.distance = next
  }

  press(key: Direction) {
    if (this.editing) return
    this.following = true
    this.held = [...this.held.filter((held) => held !== key), key]
  }

  release(key?: Direction) {
    this.held = key ? this.held.filter((held) => held !== key) : []
  }

  tap(clientX: number, clientY: number, rect: DOMRect) {
    const tile = this.tileAt(clientX, clientY, rect)
    if (!tile) return
    this.cancelVisits()
    const action = tapAction(this.farm, this.blocked, this.tile, tile, this.placing)
    if ('place' in action) return bridge.emit('tile-tap', action.place)
    this.following = true
    this.asked = null
    if ('open' in action) bridge.emit('open-pot', action.open)
    this.opened = panelAt(this.farm, tile)
    if (this.opened) bridge.emit('interact', this.opened)
    this.route = action.route ?? ('open' in action ? [] : this.route)
    const end = this.route.at(-1)
    this.destination.visible = Boolean(end)
    if (end) this.destination.position.set(end.x + 0.5, 0.05, end.y + 0.5)
  }

  splash(potId: number) {
    const model = this.models.get(potId)
    const pot = this.farm.pots.find(({ id }) => id === potId)
    if (!model || !pot) return
    const soil = pot.plants.length ? model.children.find((child) => child.userData.plantId !== undefined) : null
    const at = new THREE.Vector3(model.position.x, (soil?.position.y ?? 0.3) + model.position.y, model.position.z)
    playWaterSplash(this.stage.scene, at, Math.max(pot.w, pot.h))
  }

  // The hero walks beside the pot of an answered quest and acts it out; the splash or cloche change lands with the
  // action. Answers queue up in order. A pot he cannot see or reach, or reduced motion, gets its effect at once.
  visit(potId: number, kind: QuestKind) {
    const held = heldShelter(kind)
    if (held !== null) this.cloches.set(potId, held)
    this.visits.push({ potId, kind })
    if (!this.visiting) this.nextVisit()
  }

  private nextVisit() {
    for (let visit = this.visits.shift(); visit; visit = this.visits.shift()) {
      const route = !this.editing && !reducedMotion() && this.onScreen(visit.potId) ? this.routeTo(visit.potId) : null
      if (!route) {
        this.finish(visit)
        continue
      }
      this.visiting = { visit, phase: 'walking' }
      this.following = true
      this.asked = null
      this.route = route
      const end = route.at(-1)
      this.destination.visible = Boolean(end)
      if (end) this.destination.position.set(end.x + 0.5, 0.05, end.y + 0.5)
      if (!this.walking && !end) this.reach()
      return
    }
    this.visiting = null
  }

  private routeTo(potId: number) {
    const pot = this.farm.pots.find(({ id }) => id === potId)
    return pot ? tapRoute(this.farm, this.blocked, this.tile, { x: pot.tile_x, y: pot.tile_y }) : null
  }

  private onScreen(potId: number) {
    const model = this.models.get(potId)
    if (!model) return false
    const { x, y } = model.position.clone().project(this.stage.camera)
    return Math.abs(x) <= 1 && Math.abs(y) <= 1
  }

  private reach() {
    if (this.visiting?.phase !== 'walking') return
    const { visit } = this.visiting
    const pot = this.farm.pots.find(({ id }) => id === visit.potId)
    if (pot) this.facing = FACING[directionTo(this.tile, { x: pot.tile_x, y: pot.tile_y })]
    this.hero?.play(actionFor(visit.kind))
    this.visiting = { visit, phase: 'acting', elapsed: 0 }
  }

  private finish({ potId, kind }: Visit) {
    if (kind === 'water') this.splash(potId)
    if (this.cloches.delete(potId)) this.draw()
  }

  private cancelVisits() {
    this.visits = []
    this.visiting = null
    if (!this.cloches.size) return
    this.cloches.clear()
    this.draw()
  }

  setEditMode(on: boolean) {
    this.editing = on
    this.cancelVisits()
    this.route = []
    this.asked = null
    this.held = []
    this.hover(null)
    if (this.grid) {
      this.stage.scene.remove(this.grid)
      this.grid.geometry.dispose()
      this.grid = null
    }
    for (const mesh of [this.plantable, this.paved]) if (mesh) this.stage.scene.remove(mesh)
    this.plantable = this.paved = null
    if (on) {
      this.grid = yardGrid(this.farm.layout.yards)
      this.stage.scene.add(this.grid)
      this.plantable = this.cellTint(freeCells(this.farm), 0x9fd77a, 0.3, 0.062)
      this.paved = this.cellTint(ringTiles(this.farm), 0x2a2018, 0.3, 0.062)
      this.stage.scene.add(this.plantable, this.paved)
    } else this.clearSelection()
    this.destination.visible = false
    this.stage.invalidate()
  }

  clearSelection() {
    this.selecting = null
    this.marquee.visible = false
    this.rim.visible = false
  }

  private cellTint(tiles: Point[], color: number, opacity: number, y: number) {
    const mesh = instanced(
      new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
      tiles.length,
      false,
    )
    tiles.forEach(({ x, y: z }, i) => mesh.setMatrixAt(i, place(x + 0.5, y, z + 0.5)))
    return mesh
  }

  potUnder(clientX: number, clientY: number, rect: DOMRect) {
    const picked = this.stage.pick(clientX, clientY, [...this.models.values()])
    if (picked) return Number(picked.userData.potId)
    const tile = this.groundAt(clientX, clientY, rect)
    return (tile && this.farm.pots.find(({ tiles }) => tiles.some(([x, y]) => x === tile.x && y === tile.y))?.id) ?? null
  }

  hover(potId: number | null) {
    this.hovered = potId
    const pot = potId === null ? undefined : this.farm.pots.find(({ id }) => id === potId)
    this.outline.visible = Boolean(pot)
    if (pot) {
      this.outline.scale.set(pot.w, 1, pot.h)
      this.outline.position.set(pot.tile_x + pot.w / 2, 0.05, pot.tile_y + pot.h / 2)
    }
    return potId
  }

  lift(potId: number, clientX: number, clientY: number, rect: DOMRect) {
    const pot = this.farm.pots.find(({ id }) => id === potId)
    const model = this.models.get(potId)
    const yard = pot && yardAt(this.farm, { x: pot.tile_x, y: pot.tile_y })
    const point = this.floorPoint(clientX, clientY, rect)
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

  dragLift(clientX: number, clientY: number, rect: DOMRect) {
    const lifted = this.lifted
    const model = lifted && this.models.get(lifted.potId)
    const point = this.floorPoint(clientX, clientY, rect)
    if (!lifted || !model || !point) return
    const x = point.x + lifted.grab[0]
    const z = point.z + lifted.grab[1]
    const now = performance.now()
    const dt = (now - lifted.last[2]) / 1000
    lifted.velocity = [throwOf(x - lifted.last[0], dt), throwOf(z - lifted.last[1], dt)]
    lifted.last = [x, z, now]
    model.position.set(x, lifted.home.y + LIFT, z)
    lifted.rect = snapMove(lifted.start, x - lifted.home.x, z - lifted.home.z)
    lifted.legal = fitsYard(this.farm, lifted.yard, lifted.rect, lifted.potId)
    this.mark(lifted.yard, lifted.rect, lifted.legal)
  }

  drop(commit: boolean): { moved: ({ potId: number } & Point) | null; refused: 'outside' | 'occupied' | null } {
    const lifted = this.lifted
    if (!lifted) return { moved: null, refused: null }
    this.lifted = null
    this.marquee.visible = false
    this.rim.visible = false
    const model = this.models.get(lifted.potId)
    model?.scale.setScalar(1)
    const { rect, start, yard, potId } = lifted
    const moved = commit && lifted.legal && (rect.x !== start.x || rect.y !== start.y)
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
    const shifted = rect.x !== start.x || rect.y !== start.y
    const refused = commit && shifted && !lifted.legal ? refusal(this.farm, yard, rect, potId) : null
    return { moved: moved ? { potId, x: rect.x, y: rect.y } : null, refused }
  }

  beginSelect(tile: Point) {
    const yard = yardAt(this.farm, tile)
    if (!yard) return false
    const from = cellIn(yard, tile)
    const rect = rectFrom(from, from)
    this.selecting = { yard, from, rect, legal: fitsYard(this.farm, yard, rect) }
    this.mark(yard, rect, this.selecting.legal)
    return true
  }

  dragSelect(clientX: number, clientY: number, rect: DOMRect) {
    const tile = this.groundAt(clientX, clientY, rect)
    const selecting = this.selecting
    if (!selecting || !tile) return
    selecting.rect = rectFrom(selecting.from, cellIn(selecting.yard, tile))
    selecting.legal = fitsYard(this.farm, selecting.yard, selecting.rect)
    this.mark(selecting.yard, selecting.rect, selecting.legal)
  }

  endSelect(commit: boolean): ({ areaId: number } & CellRect) | null {
    const selecting = this.selecting
    this.selecting = null
    this.rim.visible = false
    if (!selecting || !commit || !selecting.legal) {
      this.marquee.visible = false
      return null
    }
    return { areaId: selecting.yard.area_id, ...selecting.rect }
  }

  clearMark() {
    this.marquee.visible = false
    this.rim.visible = false
  }

  private mark(yard: Yard, rect: Rect, legal: boolean) {
    const material = this.marquee.material
    if (material instanceof THREE.MeshBasicMaterial) material.color.setHex(legal ? LEGAL : ILLEGAL)
    this.marquee.scale.set(rect.w - 0.06, 1, rect.h - 0.06)
    this.marquee.position.set(yard.x + rect.x + rect.w / 2, 0.066, yard.y + rect.y + rect.h / 2)
    this.marquee.visible = true
    const frame = this.rim.material
    if (frame instanceof THREE.MeshBasicMaterial) frame.color.setHex(legal ? LEGAL : ILLEGAL)
    this.rim.scale.set(rect.w, 1, rect.h)
    this.rim.position.set(this.marquee.position.x, RIM, this.marquee.position.z)
    this.rim.visible = Boolean(this.lifted)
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
    this.clock += dt
    const held = this.heldDirection()
    if (held) {
      this.route = []
      this.asked = null
      this.cancelVisits()
    }
    if (this.visiting?.phase === 'acting') {
      const { visit } = this.visiting
      const { state, land } = act(this.visiting, dt)
      this.visiting = state
      if (land) this.finish(visit)
      if (!state) this.nextVisit()
    }
    this.settle(dt)
    if (!this.frozen && this.waitingInset) {
      const inset = this.waitingInset
      this.waitingInset = null
      this.placeInset(inset)
    }
    if (this.walking) this.advance(dt)
    else {
      if (held) this.facing = FACING[held]
      const { next } = this.onward()
      if (next) {
        if (!this.opened) bridge.emit('interact', null)
        this.walk(next)
      }
    }
    const pose = this.walking ? 'walk' : 'idle'
    if (pose !== this.pose) this.hero?.play(pose)
    this.pose = pose
    const hero = this.body
    hero.rotation.y += shortestTurn(hero.rotation.y, this.facing) * Math.min(1, dt * 14)
    this.hero?.update(dt)
    this.aim(dt)
  }

  private aim(dt: number) {
    const { camera, scene } = this.stage
    const frozen = this.frozen
    if (!frozen && this.zoomTarget !== null) {
      this.distance = approach(this.distance, this.zoomTarget, dt, 4)
      if (Math.abs(this.distance - this.zoomTarget) < 0.05) this.zoomTarget = null
    }
    const half = reach(this.distance, camera.fov, camera.aspect)
    if (!frozen && Math.abs(this.glide.x) + Math.abs(this.glide.z) > 0.001) {
      const part = 1 - Math.exp(-8 * dt)
      const step = { x: this.glide.x * part, z: this.glide.z * part }
      this.glide = { x: this.glide.x - step.x, z: this.glide.z - step.z }
      this.focus = { x: this.focus.x + step.x, z: this.focus.z + step.z }
      this.raw = { x: this.raw.x + step.x, z: this.raw.z + step.z }
    }
    // The screen never shows the void past the map: the view's centre stays where its edges are all on the map.
    const shift = this.shift()
    const limits = viewLimits(this.distance, camera.aspect, this.plan.width, this.plan.depth)
    const [left, right] = limits.x
    const [top, bottom] = limits.z
    const clamp = (at: number, low: number, high: number) => Math.min(high, Math.max(low, at))
    if (this.panning)
      this.focus = {
        x: rubberBand(this.raw.x, left, right, half.x * 0.15),
        z: rubberBand(this.raw.z, top, bottom, half.z * 0.15),
      }
    else if (!frozen) {
      if (this.following && !this.editing) {
        const hero = this.body.position
        this.focus = {
          x: approach(this.focus.x, hero.x + shift.x, dt, 5),
          z: approach(this.focus.z, hero.z + shift.z, dt, 5),
        }
        this.velocity = { x: 0, z: 0 }
      } else ({ focus: this.focus, velocity: this.velocity } = coast(this.focus, this.velocity, dt))
      const held = { x: clamp(this.focus.x, left, right), z: clamp(this.focus.z, top, bottom) }
      if (held.x !== this.focus.x) this.velocity.x = 0
      if (held.z !== this.focus.z) this.velocity.z = 0
      this.focus = { x: approach(this.focus.x, held.x, dt, 12), z: approach(this.focus.z, held.z, dt, 12) }
    }
    const eye = eyeFor(this.focus, this.distance)
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(this.focus.x, 0, this.focus.z)
    camera.near = 0.3
    camera.far = this.distance * 6
    camera.updateProjectionMatrix()
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = this.distance * 1.5
      scene.fog.far = this.distance * 4
    }
  }

  private heldDirection() {
    return this.held.at(-1)
  }

  private onward() {
    const step = arrival(this.farm, this.blocked, this.tile, this.heldDirection(), this.route, this.asked)
    this.route.shift()
    return step
  }

  private draw() {
    const key = JSON.stringify(this.farm.layout)
    if (key !== this.landKey) {
      this.landKey = key
      this.stage.scene.remove(this.land)
      this.textures.splice(0).forEach((texture) => texture.dispose())
      const { land, targets } = buildLand(this.plan, this.farm, this.glow, signMaker(this.textures, this.boards))
      this.land = land
      this.landTargets = targets
      this.stage.scene.add(land)
      bridge.emit(
        'yards',
        this.farm.layout.yards.map(({ area_id, name }) => ({ areaId: area_id, name })),
      )
      const box = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(this.plan.width, 3, this.plan.depth))
      this.stage.frame(box)
    }
    const before = new Map([...this.models].map(([id, model]) => [id, model.userData.marker as THREE.Object3D | undefined]))
    const first = !this.stages.size && !this.models.size
    this.stage.scene.remove(this.things)
    this.things = new THREE.Group()
    this.settling.clear()
    this.lifted = null
    this.models = new Map()
    const pots = this.plan.pots.map((planned) => {
      const { pot, x, z, bed } = planned
      const sheltered = this.cloches.get(pot.id) ?? pot.sheltered
      const model = potModel({ ...planned, pot: { ...pot, sheltered } })
      model.position.set(x, bed ? 0.02 : 0.05, z)
      model.userData.tile = { x: pot.tile_x, y: pot.tile_y }
      model.userData.rest = model.position.y
      this.models.set(pot.id, model)
      const gone = before.get(pot.id)
      if (gone && !model.userData.marker) {
        model.add(gone)
        popMarker(gone)
      }
      return model
    })
    const stages = new Map<number, string>()
    for (const model of this.models.values())
      for (const plant of model.children)
        if (plant.userData.plantId !== undefined) {
          stages.set(plant.userData.plantId, plant.userData.stage)
          if (!first && this.stages.get(plant.userData.plantId) !== plant.userData.stage) animatePlantIn(plant)
        }
    this.stages = stages
    this.hover(this.hovered !== null && this.models.has(this.hovered) ? this.hovered : null)
    if (this.editing) this.setEditMode(true)
    const decorations = this.plan.decorations.map(({ key: item, x, z }) => {
      const model = decoration(item, this.glow)
      model.position.set(x, 0, z)
      model.traverse((child) => {
        child.castShadow = item !== 'stepping_stone'
      })
      model.userData.tile = { x: Math.floor(x), y: Math.floor(z) }
      return model
    })
    this.things.add(...pots, ...decorations)
    this.stage.scene.add(this.things)
    this.targets = [...pots, ...decorations, ...this.landTargets]
    this.blocked = blockedTiles(this.farm)
    this.route = []
    this.retint()
  }

  private retint() {
    const legal =
      this.placing === null
        ? []
        : this.plan.ground.grass.filter((at) => placeable(this.farm, this.tile, at, this.placing))
    legal.forEach(({ x, y }, i) => this.tint.setMatrixAt(i, place(x + 0.5, 0.03, y + 0.5)))
    this.tint.count = legal.length
    this.tint.instanceMatrix.needsUpdate = true
    this.tint.computeBoundingSphere()
    this.stage.invalidate()
  }

  private tileAt(clientX: number, clientY: number, rect: DOMRect): Point | null {
    const picked = this.stage.pick(clientX, clientY, this.targets)
    return picked ? picked.userData.tile : this.groundAt(clientX, clientY, rect)
  }

  groundAt(clientX: number, clientY: number, rect: DOMRect): Point | null {
    const hit = this.floorPoint(clientX, clientY, rect)
    return hit && { x: Math.floor(hit.x), y: Math.floor(hit.z) }
  }

  private floorPoint(clientX: number, clientY: number, rect: DOMRect) {
    this.raycaster.setFromCamera(
      new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
      this.stage.camera,
    )
    return this.raycaster.ray.intersectPlane(this.floor, new THREE.Vector3())
  }

  private walk(next: Point) {
    this.walking = true
    this.facing = FACING[directionTo(this.tile, next)]
    this.step.from.copy(this.body.position)
    const { x, z } = centre(next)
    this.step.to.set(x, 0.02, z)
    this.step.t = 0
    this.tile = next
  }

  private advance(dt: number) {
    this.step.t = Math.min(1, this.step.t + dt / STEP_S)
    this.body.position.lerpVectors(this.step.from, this.step.to, this.step.t)
    if (this.step.t < 1) return
    this.arrive()
    const door = !this.walking && interactionAt(this.farm, this.tile)
    if (door && door.kind !== 'plant') sfx.play('door', { bell: door.kind === 'shop' })
  }

  private stand(tile: Point) {
    this.tile = tile
    const { x, z } = centre(tile)
    this.body.position.set(x, 0.02, z)
    this.step.t = 1
    this.arrive()
  }

  private arrive() {
    this.walking = false
    if (this.placing !== null) this.retint()
    const { next, interaction, open } = this.onward()
    if (next) return this.walk(next)
    this.destination.visible = false
    this.reach()
    if (interaction?.kind !== this.opened?.kind || !interaction) bridge.emit('interact', interaction)
    this.opened = null
    this.asked = null
    if (open !== null) bridge.emit('open-pot', open)
  }

  dispose() {
    this.gone = true
    this.life.dispose()
    this.textures.forEach((texture) => texture.dispose())
  }
}

function viewButtons(parent: HTMLElement, canvas: HTMLCanvasElement, scene: FarmScene3D) {
  const holder = document.createElement('div')
  holder.className = 'absolute top-2 right-2 grid gap-2'
  const zoom = (ratio: number) => () => {
    const rect = canvas.getBoundingClientRect()
    scene.zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, rect, ratio)
  }
  for (const [label, text, act] of [
    ['Zoom in', '+', zoom(1 / 1.35)],
    ['Zoom out', '−', zoom(1.35)],
    ['Find me', '◎', () => scene.findHero()],
  ] as const) {
    const button = document.createElement('button')
    button.type = 'button'
    button.ariaLabel = label
    button.title = label
    button.textContent = text
    button.className = 'grid size-11 place-items-center rounded-full bg-ink/60 text-2xl leading-none text-paper'
    button.addEventListener('click', act)
    holder.append(button)
  }
  parent.append(holder)
  return holder
}

function frameRate(parent: HTMLElement, stage: Stage) {
  const readout = document.createElement('p')
  readout.className = 'pointer-events-none absolute top-2 left-2 rounded bg-ink/60 px-2 py-1 text-xs text-paper tabular-nums'
  parent.append(readout)
  let frames = 0
  let time = 0
  const stop = stage.onTick((dt) => {
    frames++
    time += dt
    if (time < 1) return
    readout.textContent = `${Math.round(frames / time)} fps`
    frames = 0
    time = 0
  })
  return () => {
    stop()
    readout.remove()
  }
}

export function startFarm(parent: HTMLElement, farm: FarmOut, place: Place) {
  const canvas = document.createElement('canvas')
  canvas.className = 'size-full'
  canvas.style.cursor = 'grab'
  const stage = createStage(canvas, place)
  parent.append(canvas)
  const scene = new FarmScene3D(stage, canvas, farm)
  const relight = () => scene.setGlow(lightFor(sunPhase(place.latitude, place.longitude, new Date())).glow)
  relight()
  const glowTimer = window.setInterval(relight, 60000)
  const stopTick = stage.onTick((dt) => scene.tick(dt))
  scene.frameHome()
  const weather = createWeather(
    stage,
    new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(farm.layout.width, 14, farm.layout.height)),
    { scale: 1 },
  )
  const buttons = viewButtons(parent, canvas, scene)
  const stopRate = new URLSearchParams(window.location.search).has('fps') ? frameRate(parent, stage) : () => {}

  type Edit =
    | {
        kind: 'press'
        id: number
        x: number
        y: number
        at: number
        potId: number | null
        tile: Point | null
        timer: number
      }
    | { kind: 'lift'; id: number; potId: number }
    | { kind: 'select'; id: number }
  let editing = false
  let edit: Edit | null = null
  const touches = new Map<number, { x: number; y: number }>()
  let press: { id: number; x: number; y: number; at: number; timer: number; potId: number | null } | null = null
  let pan: number | null = null
  let pinch: { spread: number } | null = null
  const box = () => canvas.getBoundingClientRect()

  const startLift = (id: number, potId: number, x: number, y: number) => {
    edit = null
    if (!scene.lift(potId, x, y, box())) return
    edit = { kind: 'lift', id, potId }
    canvas.setPointerCapture(id)
  }
  const editDown = (event: PointerEvent) => {
    if (edit || event.button !== 0) return
    const { clientX: x, clientY: y, pointerId: id } = event
    const potId = scene.potUnder(x, y, box())
    const tile = scene.groundAt(x, y, box())
    scene.clearMark()
    const timer =
      event.pointerType === 'touch' && potId !== null ? window.setTimeout(() => startLift(id, potId, x, y), HOLD_MS) : 0
    edit = { kind: 'press', id, x, y, at: event.timeStamp, potId, tile, timer }
  }
  const editMove = (event: PointerEvent) => {
    const current = edit
    if (!current || current.id !== event.pointerId) return
    const { clientX: x, clientY: y } = event
    if (current.kind === 'lift') return scene.dragLift(x, y, box())
    if (current.kind === 'select') return scene.dragSelect(x, y, box())
    if (Math.hypot(x - current.x, y - current.y) < TAP_SLOP) return
    window.clearTimeout(current.timer)
    edit = null
    if (current.potId !== null) {
      startLift(current.id, current.potId, current.x, current.y)
      scene.dragLift(x, y, box())
    } else if (current.tile && scene.beginSelect(current.tile)) {
      edit = { kind: 'select', id: current.id }
      canvas.setPointerCapture(event.pointerId)
      scene.dragSelect(x, y, box())
    }
  }
  const editUp = (event: PointerEvent, report: boolean) => {
    const current = edit
    if (!current || current.id !== event.pointerId) return
    edit = null
    if (current.kind === 'lift') {
      const { moved, refused } = scene.drop(report)
      if (moved) bridge.emit('move-pot', moved)
      if (refused) bridge.emit('move-pot-refused', { potId: current.potId, reason: refused })
      return
    }
    if (current.kind === 'select') {
      const picked = scene.endSelect(report)
      if (picked) bridge.emit('select-cells', picked)
      return
    }
    window.clearTimeout(current.timer)
    if (!report || !isTap(event.clientX - current.x, event.clientY - current.y, event.timeStamp - current.at)) return
    if (current.potId !== null) return bridge.emit('open-pot', current.potId)
    if (current.tile && scene.beginSelect(current.tile)) {
      const picked = scene.endSelect(true)
      if (picked) bridge.emit('select-cells', picked)
    }
  }

  const cancelEdit = () => {
    const current = edit
    edit = null
    if (current?.kind === 'press') window.clearTimeout(current.timer)
    if (current?.kind === 'lift') scene.drop(false)
    if (current?.kind === 'select') scene.endSelect(false)
  }
  const middle = () => {
    const [a, b] = [...touches.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  // Held still on a pot outside Edit, the press becomes a lift: the scene goes into edit mode itself, tells the page,
  // and the same finger or button keeps dragging the pot.
  const longPress = (id: number, potId: number, x: number, y: number) => {
    if (press?.id !== id || editing) return
    press = null
    editing = true
    leave()
    scene.setEditMode(true)
    bridge.emit('pot-long-press', potId)
    startLift(id, potId, x, y)
  }

  const down = (event: PointerEvent) => {
    const { clientX: x, clientY: y, pointerId: id } = event
    touches.set(id, { x, y })
    if (touches.size === 2) {
      cancelEdit()
      press = null
      scene.panEnd(false)
      pan = null
      const centre = middle()
      scene.panStart(centre.x, centre.y, box())
      pinch = { spread: centre.spread }
      return
    }
    if (touches.size > 2) return
    canvas.setPointerCapture(id)
    if (event.button === 2) {
      scene.panStart(x, y, box())
      pan = id
      return
    }
    if (editing) return editDown(event)
    if (event.button !== 0) return
    const potId = scene.potUnder(x, y, box())
    const timer = potId === null ? 0 : window.setTimeout(() => longPress(id, potId, x, y), LONG_PRESS_MS)
    press = { id, x, y, at: event.timeStamp, timer, potId }
  }
  const move = (event: PointerEvent) => {
    const { clientX: x, clientY: y, pointerId: id } = event
    if (touches.has(id)) touches.set(id, { x, y })
    if (pinch) {
      if (touches.size < 2) return
      const centre = middle()
      scene.zoomAt(centre.x, centre.y, box(), pinch.spread / Math.max(centre.spread, 1))
      scene.panMove(centre.x, centre.y, box())
      pinch.spread = centre.spread
      return
    }
    if (pan === id) return scene.panMove(x, y, box())
    if (editing && edit) return editMove(event)
    if (press?.id === id) {
      if (Math.hypot(x - press.x, y - press.y) < TAP_SLOP) return
      window.clearTimeout(press.timer)
      if (press.potId !== null && event.pointerType === 'mouse') {
        longPress(id, press.potId, press.x, press.y)
        return scene.dragLift(x, y, box())
      }
      scene.panStart(press.x, press.y, box())
      scene.panMove(x, y, box())
      pan = id
      press = null
      canvas.style.cursor = 'grabbing'
      return
    }
    if (event.pointerType === 'mouse' && !touches.size) {
      const potId = scene.hover(scene.potUnder(x, y, box()))
      canvas.style.cursor = potId !== null && editing ? 'grab' : scene.cursorAt(x, y, box())
    }
  }
  const lift = (event: PointerEvent, report: boolean) => {
    const { clientX: x, clientY: y, pointerId: id } = event
    if (!touches.delete(id)) return
    if (pinch) {
      if (touches.size < 2) {
        pinch = null
        scene.panEnd(false)
      }
      return
    }
    if (pan === id) {
      pan = null
      canvas.style.cursor = 'grab'
      return scene.panEnd(report)
    }
    if (editing) return editUp(event, report)
    if (press) window.clearTimeout(press.timer)
    if (press?.id === id && report && isTap(x - press.x, y - press.y, event.timeStamp - press.at))
      scene.tap(x, y, box())
    press = null
  }
  const up = (event: PointerEvent) => lift(event, true)
  const cancel = (event: PointerEvent) => lift(event, false)
  const wheel = (event: WheelEvent) => {
    event.preventDefault()
    scene.zoomAt(event.clientX, event.clientY, box(), Math.exp(event.deltaY * 0.0015))
  }
  const menu = (event: Event) => event.preventDefault()
  const leave = () => {
    scene.hover(null)
    canvas.style.cursor = ''
  }
  const keyDown = (event: KeyboardEvent) => {
    const key = KEYS[event.key]
    if (!key || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
    event.preventDefault()
    scene.press(key)
  }
  const keyUp = (event: KeyboardEvent) => {
    const key = KEYS[event.key]
    if (key) scene.release(key)
  }
  const blur = () => scene.release()
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', cancel)
  canvas.addEventListener('pointerleave', leave)
  canvas.addEventListener('wheel', wheel, { passive: false })
  canvas.addEventListener('contextmenu', menu)
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', blur)

  const offs = [
    bridge.on('set-farm', (next) => scene.setFarm(next)),
    bridge.on('set-place-mode', (placing) => scene.setPlaceMode(placing)),
    bridge.on('set-weather', (now) => weather.set(now)),
    bridge.on('set-view-inset', (inset) => scene.setInset(inset)),
    bridge.on('move-pot-result', ({ potId, ok }) => scene.moveResult(potId, ok)),
    bridge.on('clear-selection', () => scene.clearSelection()),
    bridge.on('focus-yard', (areaId) => scene.focusYard(areaId)),
    bridge.on('open-pot', (potId) => scene.noteSheet(potId)),
    bridge.on('quest-answered', ({ potId, kind }) => {
      scene.visit(potId, kind)
    }),
    bridge.on('set-edit-mode', (on) => {
      if (on === editing) return
      cancelEdit()
      editing = on
      press = null
      leave()
      scene.setEditMode(on)
    }),
  ]
  return () => {
    offs.forEach((off) => off())
    window.removeEventListener('keydown', keyDown)
    window.removeEventListener('keyup', keyUp)
    window.removeEventListener('blur', blur)
    window.clearInterval(glowTimer)
    stopTick()
    stopRate()
    weather.dispose()
    buttons.remove()
    scene.dispose()
    stage.dispose()
    canvas.remove()
  }
}
