import * as THREE from 'three'
import type { FarmOut } from '../api/types'
import { yawOf } from '../farm/turns'
import { SOIL_Y } from './bedModel'

const FLASH_S = 1.6
const PEAK = 0.55
// How far inside the view's edges a bed must be for its flash to be seen.
const IN_VIEW = 0.85

// The bed seedlings were last planted out in, waiting for the farm to show it. Planting out happens inside the
// greenhouse, where the farm is not drawn, so the flash waits here for the farm's next frame with the bed in view.
let due: number | null = null

export const flashBed = (decorationId: number) => {
  due = decorationId
}

// A warm glow that pulses twice over a bed's soil when seedlings are planted out in it: one quad, drawn only while it
// plays.
export class BedFlash {
  private readonly material = new THREE.MeshBasicMaterial({
    color: 0xfff0b0,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  readonly mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.material)
  private left = 0
  private readonly at = new THREE.Vector3()

  constructor() {
    this.mesh.name = 'bed-flash'
    this.mesh.visible = false
  }

  tick(dt: number, farm: FarmOut, models: ReadonlyMap<number, THREE.Object3D>, camera: THREE.Camera) {
    if (due !== null && !this.left) this.start(farm, models, camera)
    if (!this.left) return
    this.left = Math.max(0, this.left - dt)
    this.material.opacity = PEAK * Math.sin(2 * Math.PI * (1 - this.left / FLASH_S)) ** 2
    this.mesh.visible = this.left > 0
  }

  private start(farm: FarmOut, models: ReadonlyMap<number, THREE.Object3D>, camera: THREE.Camera) {
    const bed = farm.beds.find(({ decoration_id }) => decoration_id === due)
    const decoration = farm.decorations.find(({ id }) => id === due)
    if (!bed || !decoration) {
      due = null
      return
    }
    const model = models.get(bed.pot_id)
    if (!model) return
    const { x, y, z } = this.at.copy(model.position).project(camera)
    if (Math.abs(x) > IN_VIEW || Math.abs(y) > IN_VIEW || z > 1) return
    due = null
    this.mesh.position.copy(model.position).setY(model.position.y + SOIL_Y + 0.06)
    this.mesh.rotation.y = yawOf(decoration.turns)
    this.mesh.scale.set(bed.w, 1, bed.h)
    this.left = FLASH_S
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.material.dispose()
  }
}
