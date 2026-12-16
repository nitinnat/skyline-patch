import * as THREE from 'three'
import type { PantryJar } from '../api/types'
import { merged } from '../farm/farmModels'
import type { Placed } from '../interior/furniture'
import { poseOf } from '../interior/furnishing'
import type { InteriorPlan } from '../interior/plan'
import type { Finishes } from '../interior/shell'
import { shelve } from './pantry'
import { vesselModel } from './vesselModels'

// The least a jar's tap box spans, so a slim bottle is as easy to tap as a crock.
const REACH = 0.16
const grown = new THREE.Vector3()

// The pantry's jars on the pantry shelves placed in a room, drawn as one mesh per finish however many there are, with a
// box per jar to tap. The merged geometry is its own; the finishes belong to the room.
export class PantryShelves {
  readonly group = new THREE.Group()
  private boxes: { jar: PantryJar; box: THREE.Box3 }[] = []
  private drawn = ''

  constructor(
    private readonly plan: InteriorPlan,
    private readonly finishes: Finishes,
  ) {}

  // Rebuilds only when the jars or the shelves under them have changed.
  set(placed: Placed[], jars: PantryJar[]) {
    const shelved = shelve(placed, jars)
    const drawn = JSON.stringify(shelved.map(({ jar, shelf }) => [jar.id, jar.vessel, jar.color, shelf.id, shelf.at]))
    if (drawn === this.drawn) return
    this.drawn = drawn
    this.clear()
    const holder = new THREE.Group()
    this.boxes = shelved.map(({ jar, shelf, vessel, at }) => {
      const { x, z, yaw } = poseOf(this.plan, shelf.piece, shelf.at)
      const model = vesselModel(vessel, jar.color, this.finishes)
      model.position.set(at.x, at.y, at.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw).add(grown.set(x, 0, z))
      model.rotation.y = yaw
      holder.add(model)
      model.updateMatrixWorld(true)
      const box = new THREE.Box3().setFromObject(model)
      const size = box.getSize(grown)
      return { jar, box: box.expandByVector(grown.set(Math.max(0, REACH - size.x) / 2, 0, Math.max(0, REACH - size.z) / 2)) }
    })
    if (shelved.length) this.group.add(merged(holder))
    console.info(`[pantryShelves] ${this.plan.key}: ${shelved.length} of ${jars.length} jars on the shelves`)
  }

  // The jar under a ray, nearest first.
  pick(ray: THREE.Ray) {
    const hits = this.boxes
      .map(({ jar, box }) => ({ jar, at: ray.intersectBox(box, new THREE.Vector3()) }))
      .filter((hit): hit is { jar: PantryJar; at: THREE.Vector3 } => hit.at !== null)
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
