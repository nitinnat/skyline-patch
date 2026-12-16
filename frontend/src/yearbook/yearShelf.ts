import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { bridge } from '../farm/bridge'
import { merged } from '../farm/farmModels'
import type { Finishes } from '../interior/shell'
import { yearShelfParts } from '../interior/roomModels'

// Where `assets/furniture/year_shelf.py` puts the shelf on the cottage's north wall, under the stairs-corner
// bookshelf, and the slots its volumes stand in from the left bookend: the board's top, the spines' line out from the
// wall, and the middle of each volume along it.
export const SHELF_X = 1.475
const TOP = 1.42
const SPINES = 0.235
const SLOTS = Array.from({ length: 12 }, (_, k) => -0.41 + k * 0.072)
export const SHELF_HOLDS = SLOTS.length

// Book cloths a year is bound in, the same each time the shelf is drawn.
const CLOTHS = ['#4f6b52', '#7a3b33', '#35506b', '#8a6a3a', '#5e4a6b', '#3f5f5c']
const GILT = '#e0c07a'
const LEATHER = '#3b2a22'
const FACE = '600 120px "Fraunces Variable", Georgia, serif'
const CELL = 256

// The finished years a book has been kept for, oldest first: the year in the garden now is still being written, so it
// has no volume until it ends. Only as many as the shelf holds, the latest of them.
export function finishedYears(years: number[], thisYear: number) {
  return years
    .filter((year) => year < thisYear)
    .sort((a, b) => a - b)
    .slice(-SHELF_HOLDS)
}

let latest: number[] = []

export const shelfYears = () => latest

// The page keeps the years it last read here, for a cottage entered later, and tells the cottage if it is open now.
export function setShelfYears(years: number[]) {
  latest = years
  bridge.emit('set-year-shelf', years)
}

const tint = new THREE.Color()

function tinted(shared: THREE.BufferGeometry, color: string) {
  tint.set(color)
  const geometry = shared.clone()
  const colors = geometry.getAttribute('color')
  for (let i = 0; i < colors.count; i++) colors.setXYZ(i, colors.getX(i) * tint.r, colors.getY(i) * tint.g, colors.getZ(i) * tint.b)
  return geometry
}

// One cell for each year, its number in gilt down a leather label, read from the top of the spine.
function letter(context: CanvasRenderingContext2D, years: number[], wide: number) {
  context.fillStyle = LEATHER
  context.fillRect(0, 0, wide * years.length, CELL)
  context.font = FACE
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  years.forEach((year, k) => {
    context.save()
    context.translate(wide * (k + 0.5), CELL / 2)
    context.rotate(Math.PI / 2)
    context.fillStyle = 'rgba(0, 0, 0, 0.45)'
    context.fillText(String(year), 2, 4, CELL * 0.86)
    context.fillStyle = GILT
    context.fillText(String(year), 0, 0, CELL * 0.86)
    context.restore()
  })
}

// The finished years' books on the cottage's year shelf, drawn as one mesh per finish however many there are, their
// years lettered on one texture, with a box per volume to tap. The merged geometry, the texture and its material are
// its own; the finishes belong to the room.
export class YearShelf {
  readonly group = new THREE.Group()
  private boxes: { year: number; box: THREE.Box3 }[] = []
  private drawn = ''
  private readonly labels = new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.1 })

  constructor(private readonly finishes: Finishes) {}

  // Rebuilds only when the years have changed or the volume has just loaded.
  set(years: number[]) {
    const parts = yearShelfParts('year_volume')
    const drawn = parts ? years.join() : ''
    if (drawn === this.drawn) return
    this.drawn = drawn
    this.clear()
    if (!parts || !years.length) return
    const holder = new THREE.Group()
    const label = parts.get('Label')
    label?.computeBoundingBox()
    const face = label?.boundingBox ?? new THREE.Box3()
    const size = face.getSize(new THREE.Vector3())
    const cloth = parts.get('Cloth')
    cloth?.computeBoundingBox()
    const bound = cloth?.boundingBox ?? new THREE.Box3()
    const wide = Math.round((CELL * size.x) / size.y)
    const quads = years.map((year, k) => {
      const at = new THREE.Vector3(SHELF_X + SLOTS[k], TOP, SPINES)
      for (const [role, material, color] of [
        ['Body', this.finishes.matte, null],
        ['Gloss', this.finishes.glossy, null],
        ['Cloth', this.finishes.matte, CLOTHS[year % CLOTHS.length]],
      ] as const) {
        const shared = parts.get(role)
        if (!shared) continue
        const mesh = new THREE.Mesh(color ? tinted(shared, color) : shared, material)
        mesh.position.copy(at)
        mesh.castShadow = true
        holder.add(mesh)
      }
      this.boxes.push({ year, box: bound.clone().translate(at) })
      const quad = new THREE.PlaneGeometry(size.x, size.y)
      const uv = quad.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / years.length)
      return quad.translate(at.x + (face.min.x + face.max.x) / 2, at.y + (face.min.y + face.max.y) / 2, at.z + face.max.z + 0.0005)
    })
    this.group.add(merged(holder))
    const canvas = document.createElement('canvas')
    canvas.width = wide * years.length
    canvas.height = CELL
    const context = canvas.getContext('2d')
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 4
    if (context) {
      letter(context, years, wide)
      if (!document.fonts.check(FACE))
        void document.fonts.load(FACE).then(() => {
          letter(context, years, wide)
          texture.needsUpdate = true
        })
    }
    this.labels.map = texture
    this.labels.needsUpdate = true
    const lettered = new THREE.Mesh(mergeGeometries(quads), this.labels)
    lettered.receiveShadow = true
    this.group.add(lettered)
    quads.forEach((quad) => quad.dispose())
    console.info(`[yearShelf] ${years.length} volumes on the shelf: ${years.join(', ')}`)
  }

  // The year whose volume is under a ray, nearest first.
  pick(ray: THREE.Ray) {
    const hits = this.boxes
      .map(({ year, box }) => ({ year, at: ray.intersectBox(box, new THREE.Vector3()) }))
      .filter((hit): hit is { year: number; at: THREE.Vector3 } => hit.at !== null)
      .sort((a, b) => a.at.distanceTo(ray.origin) - b.at.distanceTo(ray.origin))
    return hits[0]?.year ?? null
  }

  private clear() {
    for (const child of this.group.children) child.traverse((part) => part instanceof THREE.Mesh && part.geometry.dispose())
    this.group.clear()
    this.boxes = []
    this.labels.map?.dispose()
    this.labels.map = null
  }

  dispose() {
    this.clear()
    this.labels.dispose()
    this.group.removeFromParent()
  }
}
