import * as THREE from 'three'
import { sfx } from '../audio'
import type { FarmOut } from '../api/types'
import {
  buildBedPatch,
  buildCloche,
  buildHero,
  buildMarker,
  buildPlant,
  buildPot,
  createStage,
  type Hero,
  POT_DIMS,
  soilHeight,
  type Stage,
} from '../world'
import { lightFor } from '../world/light'
import { sunPhase } from '../world/sun'
import { bridge } from './bridge'
import { buildingModel, decoration, FENCE, fireflies, gate, Glow, paint, part, TREE } from './farmModels'
import { plantSpots } from '../garden/sceneModel'
import { centre, type FarmPlan, footprintScale, planFarm, type PlannedPot } from './farmPlan'
import {
  approach,
  distanceFor,
  eyeFor,
  keepInside,
  mapDirection,
  reach,
  shortestTurn,
  START_ZOOM,
  tiltFor,
  tilesAcross,
  ZOOMS,
} from './follow'
import {
  arrival,
  blockedTiles,
  type Direction,
  directionTo,
  type Interaction,
  interactionAt,
  placeable,
  type Point,
  pointOf,
  tapAction,
  trapped,
} from './grid'

const STEP_S = 0.2
const HERO_SCALE = 1.45
const MARKER_SCALE = 1.25
const TAP_SLOP = 6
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

function signMaker(textures: THREE.Texture[]) {
  return (text: string, w: number, h: number) => {
    const canvas = document.createElement('canvas')
    canvas.width = 512
    canvas.height = Math.round((512 * h) / w)
    const context = canvas.getContext('2d')
    if (context) {
      context.fillStyle = '#f3e3c3'
      context.fillRect(0, 0, canvas.width, canvas.height)
      let size = Math.round(canvas.height * 0.6)
      context.font = `600 ${size}px system-ui, sans-serif`
      while (context.measureText(text).width > canvas.width * 0.88 && size > 12) {
        size -= 2
        context.font = `600 ${size}px system-ui, sans-serif`
      }
      context.fillStyle = '#5b4636'
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(text, canvas.width / 2, canvas.height * 0.54)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    textures.push(texture)
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9 }))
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

  for (const { x, z, name } of plan.gates) {
    const arch = gate(name, sign)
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
  pot.plants.forEach((plant, i) => {
    const model = buildPlant(plant, plant.stage)
    model.scale.setScalar(grown)
    const [dx, dz] = spots[i]
    model.position.set(dx * reach * (bed ? pot.w : sx), base, dz * reach * (bed ? pot.h : sz))
    group.add(model)
  })
  if (pot.sheltered) {
    const cloche = buildCloche(pot.size)
    const bell = new THREE.Box3().setFromObject(cloche).max.y
    const plants = new THREE.Box3().setFromObject(group).max.y
    cloche.scale.set(sx, Math.max(1, (plants + 0.08) / bell), sz)
    group.add(cloche)
  }
  if (mark) {
    const marker = buildMarker(mark)
    marker.scale.setScalar(MARKER_SCALE)
    marker.position.y = new THREE.Box3().setFromObject(group).max.y + 0.4
    group.add(marker)
  }
  part(group, HIT, HIDDEN, 0, 0.7, 0, false).scale.set(pot.w, 1, pot.h)
  return group
}

export class FarmScene3D {
  private farm: FarmOut
  private plan: FarmPlan
  private tile: Point
  private blocked = new Set<string>()
  private route: Point[] = []
  private walking = false
  private placing: number | null = null
  private asked: Interaction | null = null
  private held: Direction[] = []
  private hero: Hero | null = null
  private readonly body = new THREE.Group()
  private gone = false
  private readonly glow = new Glow()
  private readonly textures: THREE.Texture[] = []
  private readonly flies: ReturnType<typeof fireflies>
  private readonly tint: THREE.InstancedMesh
  private land = new THREE.Group()
  private things = new THREE.Group()
  private targets: THREE.Object3D[] = []
  private landTargets: THREE.Object3D[] = []
  private landKey = ''
  private step = { from: new THREE.Vector3(), to: new THREE.Vector3(), t: 1 }
  private facing = 0
  private pose: 'idle' | 'walk' = 'idle'
  private view = { turn: 0, turnNow: 0, zoom: START_ZOOM, distance: 0, tilt: tiltFor(START_ZOOM) }
  private focus = new THREE.Vector3()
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
    this.flies = fireflies(70, farm.layout.width, farm.layout.height)
    this.tint = instanced(
      new THREE.PlaneGeometry(0.92, 0.92).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffd84a, transparent: true, opacity: 0.6, depthWrite: false }),
      farm.layout.width * farm.layout.height,
      false,
    )
    this.tint.count = 0
    scene.add(this.land, this.things, this.body, this.flies.points, this.tint)
    this.draw()
    this.stand(this.tile)
  }

  setFarm(farm: FarmOut) {
    this.farm = farm
    this.plan = planFarm(farm)
    this.draw()
    if (trapped(farm, this.blocked, this.tile)) this.stand(pointOf(farm.layout.spawn))
  }

  setPlaceMode(placing: number | null) {
    this.placing = placing
    this.retint()
  }

  setGlow(level: number) {
    this.glowLevel = level
    this.glow.set(level)
  }

  zoom(step: number) {
    this.view.zoom = Math.min(ZOOMS.length - 1, Math.max(0, this.view.zoom + step))
  }

  turn(by: number) {
    this.view.turn += by
  }

  press(key: Direction) {
    this.held = [...this.held.filter((held) => held !== key), key]
  }

  release(key?: Direction) {
    this.held = key ? this.held.filter((held) => held !== key) : []
  }

  tap(clientX: number, clientY: number, rect: DOMRect) {
    const tile = this.tileAt(clientX, clientY, rect)
    if (!tile) return
    const action = tapAction(this.farm, this.blocked, this.tile, tile, this.placing)
    if ('place' in action) bridge.emit('tile-tap', action.place)
    else if ('show' in action) {
      this.route = []
      this.asked = action.show
      if (!this.walking) bridge.emit('interact', action.show)
    } else this.route = action.route ?? this.route
  }

  tick(dt: number) {
    this.clock += dt
    const held = this.heldDirection()
    if (held) this.route = []
    if (this.walking) this.advance(dt)
    else {
      if (held) this.facing = FACING[held]
      const { next } = this.onward()
      if (next) {
        bridge.emit('interact', null)
        this.walk(next)
      }
    }
    const pose = this.walking ? 'walk' : 'idle'
    if (pose !== this.pose) this.hero?.play(pose)
    this.pose = pose
    const hero = this.body
    hero.rotation.y += shortestTurn(hero.rotation.y, this.facing) * Math.min(1, dt * 14)
    this.hero?.update(dt)
    this.flies.update(this.clock, this.glowLevel)
    this.follow(dt)
  }

  private follow(dt: number) {
    const { camera, scene } = this.stage
    const hero = this.body.position
    const { clientWidth, clientHeight } = this.canvas
    const across = tilesAcross(this.view.zoom, Math.min(clientWidth, clientHeight))
    const wanted = distanceFor(across, camera.fov, camera.aspect)
    const ease = this.view.distance ? dt : Infinity
    this.view.distance = approach(this.view.distance, wanted, ease, 6)
    this.view.turnNow = approach(this.view.turnNow, this.view.turn, dt, 10)
    const half = reach(this.view.distance, camera.fov, camera.aspect, this.view.turnNow)
    this.focus.set(
      approach(this.focus.x, keepInside(hero.x, this.plan.width, half.x), ease, 5),
      0.8,
      approach(this.focus.z, keepInside(hero.z, this.plan.depth, half.z), ease, 5),
    )
    this.view.tilt = approach(this.view.tilt, tiltFor(this.view.zoom), dt, 6)
    const eye = eyeFor(this.focus, this.view.turnNow, this.view.distance, this.view.tilt)
    camera.position.set(eye.x, eye.y, eye.z)
    camera.lookAt(this.focus)
    camera.near = 0.3
    camera.far = this.view.distance * 6
    camera.updateProjectionMatrix()
    if (scene.fog instanceof THREE.Fog) {
      scene.fog.near = this.view.distance * 1.5
      scene.fog.far = this.view.distance * 4
    }
  }

  private heldDirection() {
    const key = this.held.at(-1)
    return key && mapDirection(key, this.view.turn)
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
      const { land, targets } = buildLand(this.plan, this.farm, this.glow, signMaker(this.textures))
      this.land = land
      this.landTargets = targets
      this.stage.scene.add(land)
      const box = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(this.plan.width, 3, this.plan.depth))
      this.stage.frame(box)
    }
    this.stage.scene.remove(this.things)
    this.things = new THREE.Group()
    const pots = this.plan.pots.map((planned) => {
      const { pot, x, z, bed } = planned
      const model = potModel(planned)
      model.position.set(x, bed ? 0.02 : 0.05, z)
      model.userData.tile = { x: pot.tile_x, y: pot.tile_y }
      return model
    })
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
    if (picked) return picked.userData.tile
    this.raycaster.setFromCamera(
      new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1),
      this.stage.camera,
    )
    const hit = this.raycaster.ray.intersectPlane(this.floor, new THREE.Vector3())
    return hit && { x: Math.floor(hit.x), y: Math.floor(hit.z) }
  }

  private walk(next: Point) {
    this.walking = true
    this.asked = null
    this.facing = FACING[directionTo(this.tile, next)]
    this.step.from.copy(this.body.position)
    const { x, z } = centre(next)
    this.step.to.set(x, 0.02, z)
    this.step.t = 0
    this.tile = next
    sfx.play('step', { surface: this.farm.layout.rows[next.y]?.[next.x] === 'g' ? 'grass' : 'path' })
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
    const { next, interaction } = this.onward()
    if (next) this.walk(next)
    else bridge.emit('interact', interaction)
  }

  dispose() {
    this.gone = true
    this.textures.forEach((texture) => texture.dispose())
  }
}

function zoomButtons(parent: HTMLElement, onZoom: (step: number) => void) {
  const holder = document.createElement('div')
  holder.className = 'absolute top-2 right-2 grid gap-2'
  for (const [label, text, step] of [
    ['Zoom in', '+', -1],
    ['Zoom out', '−', 1],
  ] as const) {
    const button = document.createElement('button')
    button.type = 'button'
    button.ariaLabel = label
    button.textContent = text
    button.className = 'grid size-11 place-items-center rounded-full bg-ink/60 text-2xl leading-none text-paper'
    button.addEventListener('click', () => onZoom(step))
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
  const stage = createStage(canvas, place)
  parent.append(canvas)
  const scene = new FarmScene3D(stage, canvas, farm)
  const relight = () => scene.setGlow(lightFor(sunPhase(place.latitude, place.longitude, new Date())).glow)
  relight()
  const glowTimer = window.setInterval(relight, 60000)
  const stopTick = stage.onTick((dt) => scene.tick(dt))
  const buttons = zoomButtons(parent, (step) => scene.zoom(step))
  const stopRate = new URLSearchParams(window.location.search).has('fps') ? frameRate(parent, stage) : () => {}

  let drag: { x: number; startX: number; startY: number; moved: boolean } | null = null
  const down = (event: PointerEvent) => {
    drag = { x: event.clientX, startX: event.clientX, startY: event.clientY, moved: false }
    canvas.setPointerCapture(event.pointerId)
  }
  const move = (event: PointerEvent) => {
    if (!drag) return
    if (Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) > TAP_SLOP) drag.moved = true
    if (!drag.moved) return
    scene.turn(-(event.clientX - drag.x) * 0.006)
    drag.x = event.clientX
  }
  const up = (event: PointerEvent) => {
    if (drag && !drag.moved) scene.tap(event.clientX, event.clientY, canvas.getBoundingClientRect())
    drag = null
  }
  const cancel = () => {
    drag = null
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
  window.addEventListener('keydown', keyDown)
  window.addEventListener('keyup', keyUp)
  window.addEventListener('blur', blur)

  const offs = [
    bridge.on('set-farm', (next) => scene.setFarm(next)),
    bridge.on('set-place-mode', (placing) => scene.setPlaceMode(placing)),
  ]
  return () => {
    offs.forEach((off) => off())
    window.removeEventListener('keydown', keyDown)
    window.removeEventListener('keyup', keyUp)
    window.removeEventListener('blur', blur)
    window.clearInterval(glowTimer)
    stopTick()
    stopRate()
    buttons.remove()
    scene.dispose()
    stage.dispose()
    canvas.remove()
  }
}
