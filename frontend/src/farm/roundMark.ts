import * as THREE from 'three'
import type { Rect } from './edit'

const SPREAD = 1.3
const BREATH = 0.06
const RATE = 3

// The morning round's ring round the pot being asked about: wide of the pot so it shows past the rim, breathing gently.
export class RoundMark {
  readonly mesh = new THREE.Mesh(
    new THREE.RingGeometry(0.43, 0.5, 48).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffd45e, transparent: true, opacity: 0.9, depthWrite: false }),
  )
  private size = { w: 1, h: 1 }
  private time = 0

  constructor() {
    this.mesh.name = 'round-mark'
    this.mesh.renderOrder = 7
    this.mesh.visible = false
  }

  set(box: Rect | null) {
    this.mesh.visible = box !== null
    if (!box) return
    this.size = { w: box.w, h: box.h }
    this.time = 0
    this.mesh.position.set(box.x + box.w / 2, 0.06, box.y + box.h / 2)
    this.breathe(1)
  }

  tick(dt: number, still: boolean) {
    if (!this.mesh.visible) return
    this.time += dt
    this.breathe(still ? 1 : 1 + BREATH * Math.sin(this.time * RATE))
  }

  private breathe(by: number) {
    this.mesh.scale.set(this.size.w * SPREAD * by, 1, this.size.h * SPREAD * by)
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
