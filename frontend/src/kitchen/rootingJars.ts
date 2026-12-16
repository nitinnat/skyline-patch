import * as THREE from 'three'
import type { PropagationLog } from '../api/types'
import { partsLoader } from '../farm/buildingModels'
import { merged } from '../farm/farmModels'
import type { Finishes } from '../interior/shell'

// The jam jar, tumbler and milk bottle a cutting roots in, authored in Blender by `assets/kitchen/rebuild.sh` as
// `<Jar>_<role>` in one file: the glazed `Gloss` glass and water, and the cutting's `Fill`, drawn in greys for the
// colour of the plant's leaves to tint.
const files = partsLoader<'rooting'>('models/kitchen', 'rootingModels')
const JARS = ['Jam', 'Tumbler', 'Bottle'] as const

export const loadRootingModels = () => files.ready('rooting')

// The kitchen's north windowsill over the sink, as the shell builds it under the window from x 10 to 11.6: its top,
// how far out from the wall a jar stands, and the jars' places along it either side of the tap.
export const SILL_TOP = 1.1
const OUT = 0.1
export const SLOTS = [10.06, 10.28, 10.5, 11.1, 11.32, 11.54]

// The least a jar's tap box spans, so a slim bottle is as easy to tap as a jam jar.
const REACH = 0.14
const tint = new THREE.Color()
const grown = new THREE.Vector3()

const jarOf = ({ log_id }: PropagationLog) => JARS[log_id % JARS.length]

function jarModel(cutting: PropagationLog, f: Finishes) {
  const group = new THREE.Group()
  const parts = files.parts('rooting')
  if (!parts) {
    void files.ready('rooting')
    return group
  }
  const jar = jarOf(cutting)
  tint.set(cutting.plant.look.leaf_color)
  for (const role of ['Gloss', 'Fill'] as const) {
    const shared = parts.get(`${jar}_${role}`)
    if (!shared) continue
    const mesh = new THREE.Mesh(role === 'Fill' ? tinted(shared) : shared, role === 'Fill' ? f.matte : f.glossy)
    mesh.castShadow = true
    group.add(mesh)
  }
  return group
}

function tinted(shared: THREE.BufferGeometry) {
  const geometry = shared.clone()
  const color = geometry.getAttribute('color')
  for (let i = 0; i < color.count; i++) color.setXYZ(i, color.getX(i) * tint.r, color.getY(i) * tint.g, color.getZ(i) * tint.b)
  return geometry
}

// The cuttings rooting on the cottage's kitchen sill until a pot is set up from them, one jar each, newest at the left,
// drawn as one mesh per finish with a box per jar to tap. The merged geometry is its own; the finishes belong to the room.
export class RootingJars {
  readonly group = new THREE.Group()
  private boxes: { cutting: PropagationLog; box: THREE.Box3 }[] = []
  private drawn = ''

  constructor(private readonly finishes: Finishes) {}

  // Rebuilds only when the cuttings on the sill or their plants' leaf colours have changed.
  set(cuttings: PropagationLog[]) {
    const shown = cuttings.slice(0, SLOTS.length)
    const drawn = JSON.stringify(shown.map(({ log_id, plant }) => [log_id, plant.look.leaf_color]))
    if (drawn === this.drawn) return
    this.drawn = drawn
    this.clear()
    const holder = new THREE.Group()
    this.boxes = shown.map((cutting, k) => {
      const model = jarModel(cutting, this.finishes)
      model.position.set(SLOTS[k], SILL_TOP, OUT)
      model.rotation.y = ((cutting.log_id * 2.3) % 2) - 1
      holder.add(model)
      model.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(model)
      const size = box.getSize(grown)
      return { cutting, box: box.expandByVector(grown.set(Math.max(0, REACH - size.x) / 2, 0, Math.max(0, REACH - size.z) / 2)) }
    })
    if (shown.length) this.group.add(merged(holder))
    console.info(`[rootingJars] ${shown.length} of ${cuttings.length} cuttings on the kitchen sill`)
  }

  // The jar under a ray, nearest first.
  pick(ray: THREE.Ray) {
    const hits = this.boxes
      .map(({ cutting, box }) => ({ cutting, at: ray.intersectBox(box, new THREE.Vector3()) }))
      .filter((hit): hit is { cutting: PropagationLog; at: THREE.Vector3 } => hit.at !== null)
      .sort((a, b) => a.at.distanceTo(ray.origin) - b.at.distanceTo(ray.origin))
    return hits[0] ?? null
  }

  private clear() {
    for (const child of this.group.children) child.traverse((part) => part instanceof THREE.Mesh && part.geometry.dispose())
    this.group.clear()
  }

  dispose() {
    this.clear()
    this.group.removeFromParent()
  }
}
