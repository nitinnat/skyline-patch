import * as THREE from 'three'
import { frosted } from '../world/frost'
import type { WorldLook } from '../world/palette'
import { type Season, type SeasonMix, SEASONS } from '../world/season'
import { Builder, IDENTITY } from '../world/plants/kit'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { cylinder, geo, outlineOf, paint, part, rounded, TINT, TREE } from './farmModels'
import type { FarmPlan, Wild } from './farmPlan'
import type { Point } from './grid'
import { groundsKit, stretched } from './groundsModels'
import { grassDetailed } from './groundDetail'
import { grassAt } from './meadow'
import { farTwin, shadowTwin } from './slim'
import { TREE_KINDS, treeKey, type TreeLook, treeModels, type TreeModels } from './treeModels'
import { treeMaterial, variantOf } from './woods'

type Sign = (text: string, w: number, h: number) => THREE.Mesh

const WOOD = 0x9b6b43
const DARK_WOOD = 0x6b4a2f
const ROPE = 0xd8c59a
const key = ({ x, y }: Point) => `${x},${y}`

// The edge of the clearing at land's gap in the trees, which the rope runs along, and the way out into the land.
export function frontOf({ land: { gap, stake } }: Wild) {
  const east = stake[0] < gap.x
  return {
    from: new THREE.Vector3(gap.x, 0, gap.y),
    along: east ? new THREE.Vector3(0, 0, gap.h) : new THREE.Vector3(gap.w, 0, 0),
    out: east ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1),
  }
}

const SAG = 0.12
const PENNANTS = [0xefe3c4, 0x9db38a, 0xc9825f]

const ropeCurve = (from: THREE.Vector3, to: THREE.Vector3) =>
  new THREE.QuadraticBezierCurve3(from, from.clone().lerp(to, 0.5).setY(from.y - SAG), to)

const UP = new THREE.Vector3(0, 1, 0)

// The rope, its posts and pennants and the stake from their authored pieces, each laid where the built one stands, the
// rope stretched from post to post.
function authoredSale(kit: NonNullable<ReturnType<typeof groundsKit>>, tops: THREE.Vector3[], stake: THREE.Matrix4) {
  const turn = new THREE.Matrix4()
  const parts = tops.map((top) => kit('SalePost').clone().translate(top.x, 0, top.z))
  for (const [a, b] of [tops.slice(0, 2), tops.slice(1)]) {
    turn.makeRotationAxis(UP, Math.atan2(a.z - b.z, b.x - a.x)).setPosition(a.clone().lerp(b, 0.5).setY(0))
    parts.push(stretched(kit('Rope'), a.distanceTo(b)).applyMatrix4(turn))
    for (let k = 1; k <= 4; k++) {
      const at = ropeCurve(a, b).getPoint(k / 5)
      turn.setPosition(at)
      parts.push(kit(`Pennant${k % PENNANTS.length}`).clone().applyMatrix4(turn))
    }
  }
  parts.push(kit('Stake').clone().applyMatrix4(stake))
  const merged = mergeGeometries(parts)
  parts.forEach((piece) => piece.dispose())
  return merged
}

// A low rope hung with small faded pennants across the gap on three short posts, and the "For sale" stake standing
// just inside it, in one mesh and the painted board, authored once their file has loaded. The stake answers a tap as
// the tile the gardener stands on.
export function saleMarker(wild: Wild, sign: Sign) {
  const { from, along, out } = frontOf(wild)
  const tops = [0.08, 0.5, 0.92].map((share) =>
    from.clone().addScaledVector(along, share).addScaledVector(out, 0.08).setY(0.62),
  )
  const stake = new THREE.Group()
  const spot = from.clone().addScaledVector(along, 0.8).addScaledVector(out, 0.55)
  stake.position.set(spot.x, 0, spot.z)
  stake.rotation.set(0, out.x ? -0.3 : 0.12, 0.04)
  stake.updateMatrix()
  const group = new THREE.Group()
  const kit = groundsKit('land')
  if (kit) part(group, authoredSale(kit, tops, stake.matrix), TINT)
  else part(group, builtSale(tops, stake.matrix), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
  const board = sign('For sale', 0.9, 0.44)
  board.position.set(0, 1.12, 0.088)
  board.castShadow = true
  const [x, y] = wild.land.stake
  stake.userData.tile = { x, y }
  group.add(stake.add(board))
  return { group, stake }
}

function builtSale(tops: THREE.Vector3[], stake: THREE.Matrix4) {
  const wood = new Builder()
  for (const top of tops) {
    wood.add(cylinder(0.05, 0.062, 0.66, 8), new THREE.Matrix4().makeTranslation(top.x, 0.33, top.z), 'matte', WOOD)
    wood.add(cylinder(0.07, 0.07, 0.04, 8), new THREE.Matrix4().makeTranslation(top.x, 0.68, top.z), 'matte', DARK_WOOD)
  }
  const pennant = new THREE.ConeGeometry(0.075, 0.16, 3).rotateX(Math.PI)
  for (const [a, b] of [tops.slice(0, 2), tops.slice(1)]) {
    const curve = ropeCurve(a, b)
    wood.add(new THREE.TubeGeometry(curve, 14, 0.024, 6), IDENTITY, 'matte', ROPE)
    for (let k = 1; k <= 4; k++) {
      const at = curve.getPoint(k / 5).setY(curve.getPoint(k / 5).y - 0.08)
      wood.add(pennant, new THREE.Matrix4().makeTranslation(at.x, at.y, at.z), 'matte', PENNANTS[k % PENNANTS.length])
    }
  }
  const on = (x: number, y: number, z: number) => stake.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z))
  wood.add(rounded(0.1, 1.42, 0.1, 0.025), on(0, 0.71, 0), 'matte', DARK_WOOD)
  wood.add(rounded(1.02, 0.56, 0.06, 0.035), on(0, 1.12, 0.055), 'matte', WOOD)
  const [[, merged]] = wood.geometries()
  return merged
}

// Dry stubble and earth under overgrown land, in the wild meadow's drifting colours under the grass-scale detail,
// fading out at its edges: each corner of a tile is as covered as the share of the four tiles round it that are wild.
export function buildDecal({ tiles }: Wild, look: WorldLook) {
  const wild = new Set(tiles.map(key))
  const corners = new Map<string, number>()
  const positions: number[] = []
  const colors: number[] = []
  const index: number[] = []
  const colour = new THREE.Color()
  const corner = (x: number, y: number) => {
    const found = corners.get(`${x},${y}`)
    if (found !== undefined) return found
    const share = [key({ x: x - 1, y: y - 1 }), key({ x, y: y - 1 }), key({ x: x - 1, y }), key({ x, y })].filter((at) =>
      wild.has(at),
    ).length
    const n = positions.length / 3
    positions.push(x, 0, y)
    const { r, g, b } = grassAt(x + 50, y + 50, look.wild, colour).multiplyScalar(0.85)
    colors.push(r, g, b, (share / 4) ** 1.2 * 0.7)
    corners.set(`${x},${y}`, n)
    return n
  }
  for (const { x, y } of tiles) {
    const [a, b, c, d] = [corner(x, y), corner(x + 1, y), corner(x, y + 1), corner(x + 1, y + 1)]
    index.push(a, c, b, b, c, d)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(positions.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  geometry.setIndex(index)
  const material = grassDetailed(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      roughness: 1,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      userData: { ground: true },
    }),
  )
  const decal = new THREE.Mesh(geometry, material)
  decal.position.y = 0.004
  decal.receiveShadow = true
  return decal
}

const blend = (mix: SeasonMix, colors: Record<Season, number>, target: THREE.Color) => {
  target.setRGB(0, 0, 0)
  const each = new THREE.Color()
  for (const season of SEASONS) target.add(each.setHex(colors[season]).multiplyScalar(mix[season]))
  return target
}

const FRUIT_CROWN = { spring: 0xf4dbe2, summer: 0x4f8f43, autumn: 0xb4923a, winter: 0x5d7a5a }

function instances(geometry: THREE.BufferGeometry, material: THREE.Material, count: number) {
  const mesh = new THREE.InstancedMesh(geometry, material, count)
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

const FRUIT_LEAF = { spring: 0x6fae50, summer: 0x4f8f43, autumn: 0xa48a3a, winter: 0x5d7a5a }

// The look the old fruit trees wear: bare through the winter, hung with red fruit from midsummer into autumn, white
// with blossom in spring.
export const fruitLook = (mix: SeasonMix): TreeLook<'fruit_tree'> =>
  mix.winter >= 0.5 ? 'bare' : mix.summer * 0.6 + mix.autumn >= 0.3 ? 'fruit' : mix.spring >= 0.5 ? 'blossom' : 'leaf'

// The authored fruit trees: a mesh a variant, each tree turned its own way and its leaves in the season's colour.
function authoredFruitTrees(group: THREE.Group, spots: Point[], mix: SeasonMix, models: TreeModels) {
  const look = fruitLook(mix)
  const leaf = blend(mix, FRUIT_LEAF, new THREE.Color())
  const material = treeMaterial()
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const tint = new THREE.Color()
  const { variants } = TREE_KINDS.fruit_tree
  for (let variant = 0; variant < variants; variant++) {
    const mine = spots.filter(({ x, y }) => variantOf({ x, z: y }, variants) === variant)
    const key = treeKey('fruit_tree', variant, look)
    const [geometry, coarse] = [models.get(key), models.get(`${key}-light`)]
    if (!geometry || !coarse || !mine.length) continue
    const mesh = instances(geometry, material, mine.length)
    mesh.name = `fruit-tree-${variant + 1}-${look}`
    mine.forEach(({ x, y }, i) => {
      turn.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, x * 2.4 + y * 1.3)
      mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x + 0.5, 0, y + 0.5), turn, new THREE.Vector3().setScalar(0.94 + 0.04 * ((x + y) % 4))))
      mesh.setColorAt(i, tint.copy(leaf).multiplyScalar(0.94 + ((x + y) % 3) * 0.06))
    })
    group.add(mesh, shadowTwin(mesh, coarse), farTwin(mesh, coarse))
  }
}

// The fruit trees built in code, for when the authored ones cannot be had: a short leaning trunk under a broad low
// crown.
function codeBuiltFruitTrees(group: THREE.Group, spots: Point[], mix: SeasonMix, bark: number) {
  const matrix = new THREE.Matrix4()
  const turn = new THREE.Quaternion()
  const lean = new THREE.Euler()
  const size = new THREE.Vector3()
  const at = new THREE.Vector3()
  const place = (i: number, { x, y }: Point, height: number, width: number, tilt = 0.14) => {
    lean.set(tilt * Math.sin(i * 2.1), i * 2.4, tilt * Math.cos(i * 1.7))
    return matrix.compose(at.set(x + 0.5, 0, y + 0.5), turn.setFromEuler(lean), size.set(width, height, width))
  }
  const trunks = instances(TREE.trunk(), paint(bark), spots.length)
  spots.forEach((spot, i) => trunks.setMatrixAt(i, place(i, spot, 1.05, 1.9)))
  group.add(trunks)
  if (mix.winter >= 0.5) {
    const limbs = instances(TREE.bare(), paint(bark), spots.length)
    spots.forEach((spot, i) => limbs.setMatrixAt(i, place(i, spot, 0.95, 1.35)))
    group.add(limbs)
    return
  }
  const crown = blend(mix, FRUIT_CROWN, new THREE.Color())
  const tint = new THREE.Color()
  TREE.round().forEach((layer, k) => {
    const mesh = instances(layer, new THREE.MeshStandardMaterial({ roughness: 0.85 }), spots.length)
    mesh.name = `fruit-crown-${k}`
    spots.forEach((spot, i) => {
      mesh.setMatrixAt(i, place(i, spot, 0.78, 1.45 - k * 0.08, 0.06))
      mesh.setColorAt(i, tint.copy(crown).multiplyScalar(0.86 + k * 0.1 + (i % 3) * 0.03))
    })
    group.add(mesh, shadowTwin(mesh, outlineOf(layer)))
  })
  const ripe = mix.summer * 0.6 + mix.autumn
  if (ripe < 0.3) return
  const per = 14
  const fruit = instances(new THREE.SphereGeometry(0.085, 7, 5), paint(0xc4412e, 0.5), spots.length * per)
  spots.forEach(({ x, y }, i) => {
    for (let k = 0; k < per; k++) {
      const a = (k / per) * Math.PI * 2 + i
      const rise = -0.65 + 0.9 * (Math.sin(k * 2.3 + i) * 0.5 + 0.5)
      const out = Math.cos(rise) * 1.34
      at.set(x + 0.5 + Math.cos(a) * out, 1.29 + Math.sin(rise) * 0.62, y + 0.5 + Math.sin(a) * out)
      fruit.setMatrixAt(i * per + k, matrix.compose(at, turn.identity(), size.setScalar(1)))
    }
  })
  group.add(fruit)
}

// Old fruit trees: short and leaning under a broad low crown, white with blossom in spring, hung with red fruit from
// midsummer into autumn, and bare in winter.
function fruitTrees(spots: Point[], mix: SeasonMix, bark: number) {
  const group = Object.assign(new THREE.Group(), { name: 'fruit-trees' })
  if (!spots.length) return group
  const models = treeModels()
  if (models) authoredFruitTrees(group, spots, mix, models)
  else codeBuiltFruitTrees(group, spots, mix, bark)
  return group
}

// The brook's tiles in order from one end to the other, each sharing a side with the next.
function course(tiles: Point[]) {
  const left = new Set(tiles.map(key))
  const next = ({ x, y }: Point) =>
    [{ x: x + 1, y }, { x: x - 1, y }, { x, y: y + 1 }, { x, y: y - 1 }].filter((at) => left.has(key(at)))
  const ordered: Point[] = []
  for (let at: Point | undefined = tiles.find((tile) => next(tile).length === 1); at; at = next(at)[0]) {
    ordered.push(at)
    left.delete(key(at))
  }
  return ordered
}

// A flat ribbon `width` wide following the curve, a little wider and narrower along its length.
function ribbon(curve: THREE.Curve<THREE.Vector3>, width: number, steps: number) {
  const positions: number[] = []
  const index: number[] = []
  const side = new THREE.Vector3()
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const at = curve.getPointAt(t)
    const tangent = curve.getTangentAt(t)
    side.set(-tangent.z, 0, tangent.x).normalize().multiplyScalar((width / 2) * (1 + 0.12 * Math.sin(t * 23)))
    positions.push(at.x + side.x, 0, at.z + side.z, at.x - side.x, 0, at.z - side.z)
    if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setIndex(index)
  geometry.computeVertexNormals()
  return geometry
}

// The shallow brook: clear slate water between muddy banks set with stones, running on to the edge of the map, and
// rimed over like the ground when it freezes.
function brook(water: Point[], bridges: Point[]) {
  const group = Object.assign(new THREE.Group(), { name: 'brook' })
  const tiles = course([...water, ...bridges])
  if (tiles.length < 2) return group
  const centres = tiles.map(({ x, y }) => new THREE.Vector3(x + 0.5, 0, y + 0.5))
  const run = (a: THREE.Vector3, b: THREE.Vector3) => a.clone().addScaledVector(a.clone().sub(b), 0.5)
  const curve = new THREE.CatmullRomCurve3(
    [run(centres[0], centres[1]), ...centres, run(centres.at(-1) ?? centres[0], centres.at(-2) ?? centres[0])],
    false,
    'centripetal',
  )
  const steps = tiles.length * 8
  part(group, ribbon(curve, 1.12, steps), paint(0x6e5a3d, 1), 0, 0.006, 0, false)
  const surface = frosted(
    new THREE.MeshStandardMaterial({ color: 0x4e8ea6, roughness: 0.14, metalness: 0.05, transparent: true, opacity: 0.9 }),
  )
  part(group, ribbon(curve, 0.8, steps), surface, 0, 0.018, 0, false)
  const stones = instances(new THREE.DodecahedronGeometry(0.09, 0), paint(0x9c968a, 0.9), Math.floor(steps / 3))
  const matrix = new THREE.Matrix4()
  const spin = new THREE.Quaternion()
  const size = new THREE.Vector3()
  for (let i = 0; i < stones.count; i++) {
    const t = (i + 0.5) / stones.count
    const at = curve.getPointAt(t)
    const tangent = curve.getTangentAt(t)
    const offset = (i % 2 ? 1 : -1) * (0.46 + 0.08 * Math.sin(i * 5.1))
    at.add(new THREE.Vector3(-tangent.z, 0, tangent.x).normalize().multiplyScalar(offset)).setY(0.02)
    size.set(1.2, 0.55, 1).multiplyScalar(0.8 + 0.5 * Math.abs(Math.sin(i * 2.7)))
    stones.setMatrixAt(i, matrix.compose(at, spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, i * 1.9), size))
  }
  return group.add(stones)
}

// A small arched footbridge of planks across the brook, with a rail on each side, authored once its file has loaded.
function footbridge({ x, y }: Point, across: boolean) {
  const bridge = Object.assign(new THREE.Group(), { name: 'footbridge' })
  bridge.position.set(x + 0.5, 0, y + 0.5)
  bridge.rotation.y = across ? 0 : Math.PI / 2
  const kit = groundsKit('land')
  if (kit) {
    part(bridge, kit('Footbridge'), TINT)
    return bridge
  }
  for (let k = -3; k <= 3; k++) {
    const along = k * 0.2
    part(bridge, rounded(0.18, 0.05, 0.78, 0.015), paint(k % 2 ? WOOD : 0xa77852), along, 0.07 + 0.07 * Math.cos(along * 1.6), 0)
  }
  const rail = geo('bridge-rail', () => new THREE.BoxGeometry(1.5, 0.06, 0.06))
  const post = geo('bridge-post', () => new THREE.BoxGeometry(0.06, 0.38, 0.06))
  for (const side of [-0.37, 0.37]) {
    part(bridge, rail, paint(DARK_WOOD), 0, 0.42, side)
    for (const along of [-0.62, 0, 0.62]) part(bridge, post, paint(DARK_WOOD), along, 0.25 + (along ? 0 : 0.06), side)
  }
  return bridge
}

// A flat shape on the ground through `outline`, given as points on the ground.
function flat(outline: THREE.Vector2[]) {
  return new THREE.ShapeGeometry(new THREE.Shape(outline.map(({ x, y }) => new THREE.Vector2(x, -y))), 1).rotateX(-Math.PI / 2)
}

// The dug pond: a rounded pool of still water deeper in tone than the brook, filling the rows of its tiles at least
// three wide, with a short inlet from the brook through the rest, between muddy banks set with stones, and rimed over
// with the brook when it freezes.
function pond(tiles: Point[]) {
  const group = Object.assign(new THREE.Group(), { name: 'pond' })
  const body = tiles.filter(({ y }) => tiles.filter((tile) => tile.y === y).length >= 3)
  if (!body.length) return group
  const left = Math.min(...body.map(({ x }) => x))
  const top = Math.min(...body.map(({ y }) => y))
  const middle = new THREE.Vector2((left + Math.max(...body.map(({ x }) => x)) + 1) / 2, (top + Math.max(...body.map(({ y }) => y)) + 1) / 2)
  const radius = new THREE.Vector2(middle.x - left, middle.y - top)
  const steps = 40
  const outline = (out: number) =>
    Array.from({ length: steps }, (_, i) => {
      const a = (i / steps) * Math.PI * 2
      const wobble = 1 + 0.06 * Math.sin(a * 3 + 1) + 0.04 * Math.sin(a * 5)
      return new THREE.Vector2(middle.x + Math.cos(a) * (radius.x * 0.9 + out) * wobble, middle.y + Math.sin(a) * (radius.y * 0.86 + out) * wobble)
    })
  const surface = frosted(
    new THREE.MeshStandardMaterial({ color: 0x3f7f99, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.92 }),
  )
  part(group, flat(outline(0.22)), paint(0x6e5a3d, 1), 0, 0.006, 0, false)
  part(group, flat(outline(0)), surface, 0, 0.018, 0, false)
  for (const { x, y } of tiles.filter((tile) => !body.includes(tile))) {
    const down = body.some((tile) => tile.x === x && tile.y === y - 1)
    const inlet = new THREE.LineCurve3(new THREE.Vector3(x + 0.5, 0, down ? y : y + 1), new THREE.Vector3(x + 0.5, 0, down ? y + 1.4 : y - 0.4))
    part(group, ribbon(inlet, 1.0, 6), paint(0x6e5a3d, 1), 0, 0.007, 0, false)
    part(group, ribbon(inlet, 0.62, 6), surface, 0, 0.017, 0, false)
  }
  const rim = outline(0.14)
  const stones = instances(new THREE.DodecahedronGeometry(0.1, 0), paint(0x9c968a, 0.9), Math.floor(steps / 2))
  const matrix = new THREE.Matrix4()
  const spin = new THREE.Quaternion()
  const size = new THREE.Vector3()
  for (let i = 0; i < stones.count; i++) {
    const at = rim[(i * 2 + (i % 3)) % steps]
    size.set(1.2, 0.55, 1).multiplyScalar(0.75 + 0.55 * Math.abs(Math.sin(i * 2.7)))
    stones.setMatrixAt(i, matrix.compose(new THREE.Vector3(at.x, 0.02, at.y), spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, i * 1.9), size))
  }
  return group.add(stones)
}

// What comes with each plot of land, bought or not: the old fruit trees, the brook with its footbridge, and the pond
// he dug beside it.
export function buildScenery(plan: FarmPlan, look: WorldLook) {
  const { o, b, k, d } = plan.scenery
  const water = new Set(b.map(key))
  const group = new THREE.Group().add(fruitTrees(o, look.mix, look.bark), brook(b, k), pond(d))
  for (const at of k) group.add(footbridge(at, [-1, 1].some((d) => water.has(key({ x: at.x, y: at.y + d })))))
  return group
}
