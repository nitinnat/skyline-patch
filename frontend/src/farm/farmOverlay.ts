import * as THREE from 'three'
import type { FarmOut, FarmPot, Yard } from '../api/types'
import { freeCells, type Rect, ringTiles } from './edit'
import { instanced, placed } from './farmLand'
import type { Point } from './grid'
import type { Spot } from './landscape'

const RIM = 0.6
const LEGAL = 0x8fdc5a
const ILLEGAL = 0xe0402a
const REFUSED = 0xff2a14

// A rectangular outline `w` by `h` (a unit square unless given), `border` wide inside its edge, flat on the ground:
// stretched over a footprint it reads as a frame, not a fill.
export function frameGeometry(border: number, w = 1, h = 1) {
  const [x, z] = [w / 2, h / 2]
  const outer = new THREE.Shape([new THREE.Vector2(-x, -z), new THREE.Vector2(x, -z), new THREE.Vector2(x, z), new THREE.Vector2(-x, z)])
  const [ix, iz] = [x - border, z - border]
  outer.holes.push(
    new THREE.Path([new THREE.Vector2(-ix, -iz), new THREE.Vector2(-ix, iz), new THREE.Vector2(ix, iz), new THREE.Vector2(ix, -iz)]),
  )
  return new THREE.ShapeGeometry(outer).rotateX(-Math.PI / 2)
}

const basic = (parameters: THREE.MeshBasicMaterialParameters) =>
  new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, ...parameters })

// The footprint a piece being placed or carried would take, outdoors and in: a bold green frame round the piece where it
// fits, and where it does not a red frame over a red wash, drawn over whatever is in the way, pots and decking
// included.
export class AimMark {
  readonly group = new THREE.Group()
  private readonly frame = new THREE.Mesh(frameGeometry(0.12), basic({ color: LEGAL }))
  private readonly wash = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    basic({ color: REFUSED, opacity: 0.3, depthTest: false }),
  )

  constructor(private readonly y: number) {
    this.frame.renderOrder = 9
    this.wash.renderOrder = 8
    this.group.add(this.wash, this.frame)
    this.group.visible = false
  }

  set(rect: Rect | null, legal = true) {
    this.group.visible = rect !== null
    if (!rect) return
    this.frame.material.color.setHex(legal ? LEGAL : REFUSED)
    this.frame.material.depthTest = legal
    this.wash.visible = !legal
    this.group.scale.set(rect.w, 1, rect.h)
    this.group.position.set(rect.x + rect.w / 2, this.y, rect.y + rect.h / 2)
  }

  dispose() {
    this.group.removeFromParent()
    for (const mesh of [this.frame, this.wash]) {
      mesh.geometry.dispose()
      mesh.material.dispose()
    }
  }
}

// Marks a footprint on the ground: one tile, a round pot, is ringed; anything larger, such as a vegetable bed, is framed
// `border` wide just outside its edges, since a ring stretched over it would hide under its body and peek out as ovals.
function surround(mesh: THREE.Mesh, ring: THREE.BufferGeometry, border: number, { x, y, w, h }: Rect, lift: number) {
  if (mesh.geometry !== ring) mesh.geometry.dispose()
  mesh.geometry = w === 1 && h === 1 ? ring : frameGeometry(border, w + 2 * border, h + 2 * border)
  mesh.position.set(x + w / 2, lift, y + h / 2)
}

function setTiles(mesh: THREE.InstancedMesh, tiles: Point[], y: number) {
  tiles.forEach(({ x, y: z }, i) => mesh.setMatrixAt(i, placed(x + 0.5, y, z + 0.5)))
  mesh.count = tiles.length
  mesh.instanceMatrix.needsUpdate = true
  mesh.computeBoundingSphere()
}

// Everything the farm draws on the ground to show state rather than land: the Arrange grid and cell tints, the drag
// marquee and its raised rim, the hover ring, the walk target and the place-mode tints. Built once per layout;
// changes only move instances and toggle visibility.
export class FarmOverlay {
  readonly group = Object.assign(new THREE.Group(), { name: 'overlay' })
  private readonly grid = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ color: 0x3b2a1a, transparent: true, opacity: 0.5 }),
  )
  private readonly cell = new THREE.PlaneGeometry(0.96, 0.96).rotateX(-Math.PI / 2)
  private readonly frame = frameGeometry(0.08)
  private readonly tints = {
    plantable: basic({ color: 0x9fd77a, opacity: 0.3 }),
    paved: basic({ color: 0x2a2018, opacity: 0.3 }),
    free: basic({ color: 0xfff4d6, opacity: 0.45 }),
  }
  private plantable = instanced(this.cell, this.tints.plantable, 0, false)
  private paved = instanced(this.cell, this.tints.paved, 0, false)
  private free = instanced(this.frame, this.tints.free, 0, false)
  private readonly hoverRing = new THREE.RingGeometry(0.5, 0.57, 48).rotateX(-Math.PI / 2)
  private readonly outline = new THREE.Mesh(this.hoverRing, basic({ color: 0xfff1b8, opacity: 0.9 }))
  private readonly selectRing = new THREE.RingGeometry(0.42, 0.5, 48).rotateX(-Math.PI / 2)
  private readonly selected = new THREE.Mesh(this.selectRing, basic({ color: 0xeba92b, opacity: 0.95 }))
  private readonly marquee = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), basic({ opacity: 0.55 }))
  private readonly rim = new THREE.Mesh(frameGeometry(0.06), basic({ opacity: 0.95, depthTest: false }))
  private readonly destination = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.24, 32).rotateX(-Math.PI / 2),
    basic({ color: 0xfff6dc, opacity: 0.85 }),
  )
  private readonly moving = new THREE.Mesh(this.frame, basic({ color: 0xfff1b8, opacity: 0.85 }))
  private readonly aim = new AimMark(0.04)
  private readonly bar = new THREE.PlaneGeometry(1.04, 0.16).rotateX(-Math.PI / 2)
  private readonly brush = basic({ opacity: 0.6 })
  private strokeCells = instanced(this.cell, this.brush, 0, false)
  private strokeEdges = instanced(this.bar, this.brush, 0, false)

  constructor() {
    this.marquee.renderOrder = 3
    this.rim.renderOrder = 6
    for (const mesh of [this.grid, this.plantable, this.paved, this.outline, this.selected, this.marquee, this.rim, this.destination, this.moving])
      mesh.visible = false
    this.group.add(this.grid, this.plantable, this.paved, this.free, this.outline, this.selected, this.marquee, this.rim)
    this.group.add(this.destination, this.moving, this.aim.group, this.strokeCells, this.strokeEdges)
  }

  // A new layout: the grid lines redrawn and every tint given room for each tile of it.
  setLayout(farm: FarmOut) {
    const points: number[] = []
    for (const { x, y, w, h } of farm.layout.yards) {
      for (let i = 0; i <= w; i++) points.push(x + i, 0.07, y, x + i, 0.07, y + h)
      for (let j = 0; j <= h; j++) points.push(x, 0.07, y + j, x + w, 0.07, y + j)
    }
    this.grid.geometry.dispose()
    this.grid.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
    const capacity = farm.layout.width * farm.layout.height
    const replace = (old: THREE.InstancedMesh, geometry: THREE.BufferGeometry, material: THREE.Material) => {
      const next = instanced(geometry, material, capacity, false)
      next.count = 0
      next.visible = old.visible
      old.dispose()
      this.group.remove(old)
      this.group.add(next)
      return next
    }
    this.plantable = replace(this.plantable, this.cell, this.tints.plantable)
    this.paved = replace(this.paved, this.cell, this.tints.paved)
    this.free = replace(this.free, this.frame, this.tints.free)
    this.strokeCells = replace(this.strokeCells, this.cell, this.brush)
    this.strokeEdges = replace(this.strokeEdges, this.bar, this.brush)
  }

  // The spots a landscaping stroke covers, or the one under the pointer, in the colour of the swatch in hand.
  setStroke(spots: Spot[], color = 0xffffff, opacity = 0.6) {
    this.brush.color.setHex(color)
    this.brush.opacity = opacity
    const cells = spots.filter(({ layer }) => layer === 'ground' || layer === 'plant')
    setTiles(this.strokeCells, cells, 0.07)
    const edges = spots.filter(({ layer }) => layer === 'edge_n' || layer === 'edge_w')
    edges.forEach(({ x, y, layer }, i) =>
      this.strokeEdges.setMatrixAt(i, layer === 'edge_n' ? placed(x + 0.5, 0.075, y) : placed(x, 0.075, y + 0.5, 1, Math.PI / 2)),
    )
    this.strokeEdges.count = edges.length
    this.strokeEdges.instanceMatrix.needsUpdate = true
    this.strokeEdges.computeBoundingSphere()
  }

  setEditing(on: boolean, farm: FarmOut) {
    for (const mesh of [this.grid, this.plantable, this.paved]) mesh.visible = on
    if (on) {
      setTiles(this.plantable, freeCells(farm), 0.062)
      setTiles(this.paved, ringTiles(farm), 0.062)
    } else this.clearMark()
    this.destination.visible = false
  }

  setFree(tiles: Point[]) {
    setTiles(this.free, tiles, 0.03)
  }

  setMoving(at: Point | null) {
    this.moving.visible = at !== null
    if (at) this.moving.position.set(at.x + 0.5, 0.08, at.y + 0.5)
  }

  // The footprint the decoration being placed or carried would take, under where it hovers.
  setAim(rect: Rect | null, legal = true) {
    this.aim.set(rect, legal)
  }

  hover(pot: FarmPot | undefined) {
    this.outline.visible = Boolean(pot)
    if (pot) surround(this.outline, this.hoverRing, 0.07, { x: pot.tile_x, y: pot.tile_y, w: pot.w, h: pot.h }, 0.05)
  }

  // The pot or decoration whose sheet or action bar is open.
  select(box: Rect | null) {
    this.selected.visible = box !== null
    if (box) surround(this.selected, this.selectRing, 0.08, box, 0.055)
  }

  walkTo(end: Point | undefined) {
    this.destination.visible = Boolean(end)
    if (end) this.destination.position.set(end.x + 0.5, 0.05, end.y + 0.5)
  }

  mark(yard: Yard, rect: Rect, legal: boolean, raised: boolean) {
    const color = legal ? LEGAL : ILLEGAL
    this.marquee.material.color.setHex(color)
    this.marquee.scale.set(rect.w - 0.06, 1, rect.h - 0.06)
    this.marquee.position.set(yard.x + rect.x + rect.w / 2, 0.066, yard.y + rect.y + rect.h / 2)
    this.marquee.visible = true
    this.rim.material.color.setHex(color)
    this.rim.scale.set(rect.w, 1, rect.h)
    this.rim.position.set(this.marquee.position.x, RIM, this.marquee.position.z)
    this.rim.visible = raised
  }

  // A selection that was let go stays marked on the ground until Arrange clears it; only the raised rim goes.
  lower() {
    this.rim.visible = false
  }

  clearMark() {
    this.marquee.visible = false
    this.rim.visible = false
  }

  dispose() {
    this.group.removeFromParent()
    for (const mesh of [this.plantable, this.paved, this.free, this.strokeCells, this.strokeEdges]) mesh.dispose()
    for (const mesh of [this.grid, this.outline, this.selected, this.marquee, this.rim, this.destination]) mesh.geometry.dispose()
    for (const geometry of [this.cell, this.frame, this.bar, this.hoverRing, this.selectRing]) geometry.dispose()
    this.brush.dispose()
    for (const mesh of [this.grid, this.outline, this.selected, this.marquee, this.rim, this.destination, this.moving])
      mesh.material.dispose()
    this.aim.dispose()
    for (const material of Object.values(this.tints)) material.dispose()
  }
}
