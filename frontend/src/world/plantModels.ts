import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import listed from 'virtual:plant-models'
import type { Stage } from '../api/types'
import { modelFiles } from './modelFiles'
import families from './plants/families.json'
import { BARK } from './plants/forms'
import type { Finish } from './plants/kit'
import { FORM_DEFAULTS } from './plants/looks'
import { flowerColor, leafColor } from './plants/recipe'
import type { Foliage } from './plants/seasonal'
import { fruitColor, plantSize } from './plants/stage'
import type { PlantInput } from './plants'
import { FORMS, type PlantLook } from './types'

interface Piece {
  name: string
  geometry: THREE.BufferGeometry
}
interface Model {
  pieces: Piece[]
  atlas: THREE.Texture | null
}
export type Parts = [Finish, THREE.BufferGeometry][]
export interface Authored {
  parts: Parts
  atlas: THREE.Texture | null
}
interface Member {
  key: string
  form: string
  look: Pick<PlantLook, 'height_in' | 'spread_in' | 'leaf_color' | 'flower_color' | 'fruit_color' | 'fruit_unripe_color' | 'fruit_size'> & {
    fruit_shape: string
  }
}

const FINISHES: Finish[] = ['matte', 'waxy', 'gloss', 'petal']
// A form model is drawn as one mesh in the finish nearest its foliage's authored roughness, as the farm's draw budget
// has no room for a mesh per part.
const FORM_FINISH: Finish = 'petal'
// A form model stores its colours at half their value, so its painted highlights can rise above the species tint.
const FORM_GAIN = 2

// The decoder for the form models' atlas, the one image any plant model carries, kept apart so tests can stand in for
// the browser's image decoding.
export const textureDecoder = {
  async decode(image: Blob): Promise<THREE.Texture> {
    return new THREE.Texture(await createImageBitmap(image, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))
  },
}

// Every form model embeds the same atlas, so it is decoded once, from the first file to need it, and shared.
let atlas: Promise<THREE.Texture> | undefined
async function decodeAtlas(parser: GLTFParser, index: number) {
  const { bufferView, mimeType } = parser.json.images[parser.json.textures[index].source]
  const texture = await textureDecoder.decode(new Blob([await parser.getDependency('bufferView', bufferView)], { type: mimeType }))
  texture.flipY = false
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.needsUpdate = true
  return texture
}

const loader = new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .register((parser) => ({ name: 'plant_atlas', loadTexture: (index: number) => (atlas ??= decodeAtlas(parser, index)) }))
const files = new Map<string, Model | null>()
const loading = new Map<string, Promise<void>>()
const tinted = new Map<string, Parts>()
const listeners = new Set<(url: string) => void>()
const exists = new Set(listed.map((file) => `models/plants/${file}.glb`))
const folders = new Set(listed.map((file) => file.split('/')[0]))
const FAMILIES: Partial<Record<string, Member[]>> = families

const formOf = (form: string) => FORMS.find((id) => id === form) ?? 'bushy_herb'
const lookOf = ({ form, look }: PlantInput) => look ?? FORM_DEFAULTS[formOf(form)].look
const isForm = (url: string) => url.includes('/forms/')
const isFruit = (name: string) => name.toLowerCase().startsWith('fruit')

// The plant of its family a plant with no model of its own is drawn as: one of its form, nearest it in fruit shape and
// then size, the family's namesake first.
function memberOf({ model, form, look }: PlantInput) {
  const reshaped = (member: Member) => Number(member.look.fruit_shape !== look?.fruit_shape)
  const apart = (member: Member) => Math.round(Math.abs((member.look.fruit_size ?? 1) - (look?.fruit_size ?? 1)) * 100)
  return FAMILIES[model ?? '']
    ?.filter((member) => member.form === form)
    .sort((a, b) => reshaped(a) - reshaped(b) || apart(a) - apart(b))[0]
}

function speciesOf(plant: PlantInput): { key?: string | null; member?: Member } {
  if (plant.catalogue_key && folders.has(plant.catalogue_key)) return { key: plant.catalogue_key }
  const member = memberOf(plant)
  return member ? { key: member.key, member } : { key: plant.catalogue_key }
}

// Every file a plant's model could come from, the likeliest first, whether or not it has been made. A plant with no
// species model of its own tries its family's.
// A seedling is too small to show the season. A species model has its own season names: bare winter wood is its
// dormant model, spring blossom its blooming one without fruit, and autumn its own. A form model has a variant of the
// stage for each season, as `assets/plants/forms/README.md` names them. A grown plant blooming in leaf tries its
// fruiting model first, as the procedural plant fruits as it flowers.
export function plantModelUrls(plant: PlantInput, stage: Stage, foliage: Foliage) {
  const season = stage === 'seedling' ? 'leaf' : foliage
  const shown = season === 'bare' ? 'dormant' : season === 'blossom' ? 'blooming' : stage
  const species = [
    ...(season === 'autumn' ? ['autumn'] : []),
    ...(shown === 'blooming' && season !== 'blossom' ? ['blooming-fruit'] : []),
    shown,
  ]
  const variant = season === 'autumn' || season === 'bare' || season === 'blossom'
  const fruiting = stage === 'blooming' && lookOf(plant).fruit_shape !== 'none'
  const { key } = speciesOf(plant)
  const form = variant ? [`${stage}-${season}`] : [...(fruiting ? ['blooming-fruit'] : []), stage]
  return [
    ...(key ? species.map((name) => `models/plants/${key}/${name}.glb`) : []),
    ...form.map((name) => `models/plants/forms/${formOf(plant.form)}/${name}.glb`),
  ]
}

// The files a plant's model may come from, in the order they are tried: only ones that exist, so nothing is ever
// asked of the network that is not there.
export const plantModelFiles = (plant: PlantInput, stage: Stage, foliage: Foliage) =>
  plantModelUrls(plant, stage, foliage).filter((url) => exists.has(url))

export const floats = (from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: number) =>
  new THREE.BufferAttribute(Float32Array.from({ length: from.count * size }, (_, k) => from.getComponent(Math.floor(k / size), k % size)), size)

// Each mesh is named by its material. A form model's uvs are moved into the atlas by its material's texture transform,
// so every part samples the one shared texture.
function piecesOf(scene: THREE.Object3D): Piece[] {
  scene.updateMatrixWorld(true)
  const pieces: Piece[] = []
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const material = [node.material].flat()[0]
    const geometry = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color']) geometry.setAttribute(name, floats(node.geometry.getAttribute(name), 3))
    if (material.map) {
      material.map.updateMatrix()
      geometry.setAttribute('uv', floats(node.geometry.getAttribute('uv'), 2).applyMatrix3(material.map.matrix))
    }
    geometry.setIndex(node.geometry.index && Array.from(node.geometry.index.array))
    geometry.applyMatrix4(node.matrixWorld)
    pieces.push({ name: material.name, geometry })
    node.geometry.dispose()
    material.dispose()
  })
  return pieces
}

async function fetchModel(url: string): Promise<Model | null> {
  const response = await modelFiles.fetch(url)
  if (!response.ok) return null
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  const pieces = piecesOf(scene)
  const textured = pieces.some(({ geometry }) => geometry.hasAttribute('uv'))
  return { pieces, atlas: textured && atlas ? await atlas : null }
}

function load(url: string) {
  let found = loading.get(url)
  if (!found) {
    found = fetchModel(url)
      .catch((error: unknown) => {
        console.warn(`[plantModels] Could not load ${url}`, error)
        return null
      })
      .then((model) => {
        files.set(url, model)
        for (const listener of listeners) listener(url)
      })
    loading.set(url, found)
  }
  return found
}

// What a form model's material is multiplied by, or null to hide it. A species with no flowers shows none; one with no
// fruit never loads a fruiting model.
function formTint(name: string, look: PlantLook, foliage: Foliage): THREE.ColorRepresentation | null {
  if (name === 'leaf') return leafColor(look, foliage)
  if (name === 'flower') return look.flower_shape === 'none' ? null : flowerColor(look)
  if (name === 'fruit') return fruitColor(look, 1)
  if (name === 'stem') return BARK
  return 0xffffff
}

const color = new THREE.Color()
const tint = new THREE.Color()
const sized = new THREE.Matrix4()

// A colour of the namesake's look and the plant's colour it becomes: for fruit, a line from unripe to ripe.
//   skin: a fruit's skin is painted the plant's colour at its own brightness, all of it, as the catalogue's colours can
//     differ from the model's (its capsicum is green, the model's ripe fruit red).
//   fruit: the rest of a fruit is painted so only where its colour is the fruit's, so a calyx stays green.
//   tint: leaves and flowers are tinted channel by channel where their colour is the shift's, keeping their veins and
//     highlights, so a stake or a variegated patch keeps its own.
interface Shift {
  from: [THREE.Vector3, THREE.Vector3]
  to: [THREE.Vector3, THREE.Vector3]
  kind: 'skin' | 'fruit' | 'tint'
}
// How far, in share of brightness per channel, a vertex's colour may stray from a shift's and still take all of it, and
// how far before it takes none.
const NEAR = 0.2
const REACH = 0.4
// Below this distance from unripe to ripe, a namesake's catalogue colours cannot tell its ripe fruit from its green, so
// the ripe end is read from the model's own fruit: its colour farthest from unripe.
const RIPENING = 0.15
const SKINS = ['Fruit', 'fruit-gloss', 'fruit-waxy']
const linear = (hex: string) => new THREE.Vector3(...color.set(hex).toArray())
const ends = (from: string, to: string): [THREE.Vector3, THREE.Vector3] => [linear(from), linear(to)]
const lightness = (c: THREE.Vector3) => 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z
const share = (c: THREE.Vector3) => c.clone().divideScalar(c.x + c.y + c.z || 1)
const floor = new THREE.Vector3(1e-3, 1e-3, 1e-3)

function ripening(geometry: THREE.BufferGeometry, [unripe, ripe]: [THREE.Vector3, THREE.Vector3]): [THREE.Vector3, THREE.Vector3] {
  if (share(unripe).distanceTo(share(ripe)) >= RIPENING) return [unripe, ripe]
  const colors = geometry.getAttribute('color')
  const apart = (i: number) => share(new THREE.Vector3().fromBufferAttribute(colors, i)).distanceTo(share(unripe))
  const farthest = Array.from({ length: colors.count }, (_, i) => i).reduce((best, i) => (apart(i) > apart(best) ? i : best), 0)
  return [unripe, new THREE.Vector3().fromBufferAttribute(colors, farthest)]
}

// What a family model's material is shifted by, from its namesake's catalogue colours to the plant's: fruit from unripe
// to ripe, anything else by leaf or flower. A colour the plant shares with its namesake is left as authored.
function shiftsOf(name: string, geometry: THREE.BufferGeometry, from: Member['look'], to: Member['look']): Shift[] {
  const kind = SKINS.includes(name) ? 'skin' : 'fruit'
  const shifts: Shift[] = isFruit(name)
    ? [{ from: ripening(geometry, ends(fruitColor(from, 0), fruitColor(from, 1))), to: ends(fruitColor(to, 0), fruitColor(to, 1)), kind }]
    : [
        { from: ends(from.leaf_color, from.leaf_color), to: ends(to.leaf_color, to.leaf_color), kind: 'tint' },
        ...(from.flower_color && to.flower_color
          ? [{ from: ends(from.flower_color, from.flower_color), to: ends(to.flower_color, to.flower_color), kind: 'tint' as const }]
          : []),
      ]
  return shifts.filter(({ from, to }) => !from[0].equals(to[0]) || !from[1].equals(to[1]))
}

// Each vertex takes the shift whose colours it is nearest, at the ripeness its colour shows.
function recolour(geometry: THREE.BufferGeometry, shifts: Shift[]) {
  if (!shifts.length) return
  const colors = geometry.getAttribute('color')
  const lines = shifts.map(({ from: [a, b] }) => ({ start: share(a), run: share(b).sub(share(a)) }))
  const here = new THREE.Vector3()
  for (let i = 0; i < colors.count; i++) {
    here.fromBufferAttribute(colors, i)
    const tone = share(here)
    const fits = lines.map(({ start, run }) => {
      const along = THREE.MathUtils.clamp(tone.clone().sub(start).dot(run) / (run.lengthSq() || 1), 0, 1)
      return { along, weight: 1 - THREE.MathUtils.smoothstep(tone.distanceTo(start.clone().addScaledVector(run, along)), NEAR, REACH) }
    })
    const k = fits.reduce((best, fit, j) => (fit.weight > fits[best].weight ? j : best), 0)
    const { from, to, kind } = shifts[k]
    const { along, weight } = fits[k]
    const was = from[0].clone().lerp(from[1], along)
    const now = to[0].clone().lerp(to[1], along)
    const painted =
      kind === 'tint' ? now.divide(was.max(floor)).multiply(here) : now.multiplyScalar(lightness(here) / Math.max(lightness(was), 1e-4))
    here.lerp(painted, kind === 'skin' ? 1 : weight).toArray(colors.array, i * 3)
  }
}

// The vertices of each fruit in a piece: each run of connected faces, with any lesser run inside its bounds, such as a
// strawberry's seeds.
function fruitsIn(geometry: THREE.BufferGeometry) {
  const position = geometry.getAttribute('position')
  const { index } = geometry
  const corner = (k: number) => (index ? index.getX(k) : k)
  const root = Array.from({ length: position.count }, (_, i) => i)
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i])))
  for (let k = 0; k < (index?.count ?? position.count); k += 3) for (const j of [1, 2]) root[find(corner(k + j))] = find(corner(k))
  const runs = new Map<number, number[]>()
  for (let i = 0; i < position.count; i++) runs.set(find(i), [...(runs.get(find(i)) ?? []), i])
  const fruits: { vertices: number[]; bounds: THREE.Box3 }[] = []
  for (const vertices of [...runs.values()].sort((a, b) => b.length - a.length)) {
    const bounds = new THREE.Box3().setFromPoints(vertices.map((i) => new THREE.Vector3().fromBufferAttribute(position, i)))
    const host = fruits.find((fruit) => fruit.vertices.length > vertices.length && fruit.bounds.containsPoint(bounds.getCenter(new THREE.Vector3())))
    if (host) host.vertices.push(...vertices)
    else fruits.push({ vertices, bounds })
  }
  return fruits.map(({ vertices }) => vertices)
}

// Scales each fruit by `ratio` about the point it grows from, its nearest to a calyx, or on a model with none its top,
// as every such model's fruit hangs.
function grow(geometry: THREE.BufferGeometry, ratio: number, pieces: Piece[]) {
  if (ratio === 1) return geometry
  const pointsOf = (piece: THREE.BufferGeometry, vertices = Array.from({ length: piece.getAttribute('position').count }, (_, i) => i)) =>
    vertices.map((i) => new THREE.Vector3().fromBufferAttribute(piece.getAttribute('position'), i))
  const calyx = pieces.filter(({ name }) => name.startsWith('calyx')).flatMap((piece) => pointsOf(piece.geometry))
  const reach = (point: THREE.Vector3) => (calyx.length ? -Math.min(...calyx.map((c) => c.distanceToSquared(point))) : point.y)
  const { array } = geometry.getAttribute('position')
  for (const fruit of fruitsIn(geometry)) {
    const points = pointsOf(geometry, fruit)
    const reaches = points.map(reach)
    const from = points[reaches.indexOf(Math.max(...reaches))].clone()
    points.forEach((point, k) => point.sub(from).multiplyScalar(ratio).add(from).toArray(array, fruit[k] * 3))
  }
  return geometry
}

// The size a form model is authored at: one unit wide and about one tall, as its README sets. One that stands taller is
// brought down to its look's height, keeping its spread.
function unitOf(pieces: Piece[]) {
  return { height: Math.max(1, ...pieces.map(({ geometry }) => new THREE.Box3().setFromObject(new THREE.Mesh(geometry)).max.y)), spread: 1 }
}

// A species model is drawn as authored, one mesh per finish, or for a plant of its family with no model of its own,
// sized and coloured from its namesake's look to the plant's. A form model is tinted per material, sized to the plant
// and merged into one mesh, with the tint baked into its vertex colours so every plant shares the one material.
function partsOf(url: string, { pieces }: Model, look: PlantLook, stage: Stage, foliage: Foliage, member?: Member) {
  const form = isForm(url)
  const key = form ? `${url}|${foliage}|${JSON.stringify(look)}` : member ? `${url}|${JSON.stringify(look)}` : url
  let found = tinted.get(key)
  if (!found) {
    const { height, spread } = plantSize(look, stage)
    const authored = member ? plantSize(member.look, stage) : form ? unitOf(pieces) : { height: 1, spread: 1 }
    sized.makeScale(spread / authored.spread, height / authored.height, spread / authored.spread)
    const ratio = member ? (look.fruit_size ?? 1) / (member.look.fruit_size ?? 1) : 1
    const byFinish = new Map<Finish, THREE.BufferGeometry[]>()
    for (const { name, geometry } of pieces) {
      const shade = form ? formTint(name, look, foliage) : 0xffffff
      if (shade === null) continue
      const shown = form || member ? (isFruit(name) ? grow(geometry.clone(), ratio, pieces) : geometry.clone()).applyMatrix4(sized) : geometry
      if (form) {
        const colors = shown.getAttribute('color')
        tint.set(shade).multiplyScalar(FORM_GAIN)
        for (let i = 0; i < colors.count; i++) color.fromBufferAttribute(colors, i).multiply(tint).toArray(colors.array, i * 3)
      }
      if (member) recolour(shown, shiftsOf(name, shown, member.look, look))
      const finish = name.split('-')[1]
      const drawn = form ? FORM_FINISH : (FINISHES.find((known) => known === finish) ?? 'matte')
      byFinish.set(drawn, [...(byFinish.get(drawn) ?? []), shown])
    }
    found = [...byFinish].map(([finish, list]): [Finish, THREE.BufferGeometry] => [finish, list.length > 1 ? mergeGeometries(list) : list[0]])
    tinted.set(key, found)
  }
  return found
}

// The file a plant's model is drawn from, its species' or else its form's: undefined while one it may come from has yet
// to settle, and null when none has a model.
export function plantModelFile(plant: PlantInput, stage: Stage, foliage: Foliage) {
  for (const url of plantModelFiles(plant, stage, foliage)) {
    if (!files.has(url)) return undefined
    if (files.get(url)) return url
  }
  return null
}

// Whether the file at `url`, in settling, gave a plant drawn without its model the model: the file loaded, or it failed
// and the one tried after it had loaded already.
export function modelArrived(plant: PlantInput, stage: Stage, foliage: Foliage, url: string) {
  const tried = plantModelFiles(plant, stage, foliage)
  const from = plantModelFile(plant, stage, foliage)
  return !!from && tried.slice(0, tried.indexOf(from) + 1).includes(url)
}

// The authored model for a plant at a stage: undefined while a file it may come from is still loading, which starts
// it, and null when neither its species nor its form has one.
export function authoredParts(plant: PlantInput, stage: Stage, foliage: Foliage): Authored | null | undefined {
  const url = plantModelFile(plant, stage, foliage)
  if (url === undefined) {
    void plantModelReady(plant, stage, foliage)
    return undefined
  }
  const model = url && files.get(url)
  if (!url || !model) return null
  const { key, member } = speciesOf(plant)
  const family = plant.look && url.startsWith(`models/plants/${key}/`) ? member : undefined
  return { parts: partsOf(url, model, lookOf(plant), stage, stage === 'seedling' ? 'leaf' : foliage, family), atlas: model.atlas }
}

// Settles once every file the plant's model may come from has loaded or is known to be missing.
export async function plantModelReady(plant: PlantInput, stage: Stage, foliage: Foliage = 'leaf') {
  for (const url of plantModelFiles(plant, stage, foliage)) {
    await load(url)
    if (files.get(url)) return
  }
}

// Tells `listener` each model file as it settles, loaded or not.
export function onPlantModel(listener: (url: string) => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
