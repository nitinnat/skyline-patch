import * as THREE from 'three'
import type { Passage } from './migration'
import { poseVisitor, type VisitorModel, visitorAsset } from './visitorModels'

// A skein of Canada geese crossing high over the farm in a V, northward in spring and southward in autumn. Each part of
// the goose is one instanced draw for the whole skein, so the V costs as much as one goose.
export const SKEIN = 9
// How high over the ground they fly, in tiles, well above the tallest canopy; how far apart; how fast they cross.
export const GEESE = { height: 9.5, spacing: 0.8, speed: 2.4, size: 0.3 }
// How long the sky stays empty before the first skein and between two, in seconds, on a full wave; a weaker wave waits
// longer.
export const BETWEEN = { first: 6, min: 50, max: 110 }

// Each goose's place in the V from the leader: back along the line of flight and out to one side.
export const formation = (i: number) => {
  const rank = Math.ceil(i / 2)
  return { back: rank * GEESE.spacing, side: (i % 2 ? -1 : 1) * rank * GEESE.spacing * 0.6 }
}

const from = new THREE.Vector3()
const to = new THREE.Vector3()

// Where a skein's leader is `t` seconds into its crossing, written into `at`, and the way it heads: in over one edge of
// `bounds` and out over the other, the camera's north being -z, on a slant across the view. Null once it is past.
export function crossing(bounds: THREE.Box3, passage: Passage, lane: number, t: number, at: THREE.Vector3) {
  const north = passage === 'spring'
  const margin = SKEIN * GEESE.spacing + 4
  from.set(bounds.min.x + (bounds.max.x - bounds.min.x) * lane, at.y, north ? bounds.max.z + margin : bounds.min.z - margin)
  to.set(from.x + (lane < 0.5 ? 6 : -6), at.y, north ? bounds.min.z - margin : bounds.max.z + margin)
  const p = (t * GEESE.speed) / from.distanceTo(to)
  if (p >= 1) return null
  at.lerpVectors(from, to, p)
  return Math.atan2(to.x - from.x, to.z - from.z)
}

export function addGeese(parent: THREE.Object3D, bounds: THREE.Box3) {
  const group = new THREE.Group()
  group.name = 'geese'
  parent.add(group)
  let template: VisitorModel | null = null
  let parts: { mesh: THREE.Mesh; skein: THREE.InstancedMesh }[] = []
  let disposed = false
  void visitorAsset('canada_goose').then((asset) => {
    if (!asset || disposed) return
    template = asset.create()
    const meshes: THREE.Mesh[] = []
    template.body.traverse((part) => {
      if (part instanceof THREE.Mesh) meshes.push(part)
    })
    parts = meshes.map((mesh) => {
      const skein = new THREE.InstancedMesh(mesh.geometry, mesh.material, SKEIN)
      skein.frustumCulled = false
      skein.visible = false
      group.add(skein)
      return { mesh, skein }
    })
  })

  const leader = new THREE.Vector3(0, bounds.min.y + GEESE.height, 0)
  let flying: { passage: Passage; lane: number; t: number } | null = null
  let gap = BETWEEN.first

  const show = (shown: boolean) => {
    for (const { skein } of parts) skein.visible = shown
  }

  // Each goose beats its wings a little out of step with the one ahead, and rises and falls on the beat.
  const draw = (heading: number, t: number) => {
    if (!template) return
    const { body } = template
    for (let i = 0; i < SKEIN; i++) {
      const { back, side } = formation(i)
      const beat = t * 4.2 - i * 0.6
      body.position.set(
        leader.x - Math.sin(heading) * back + Math.cos(heading) * side,
        leader.y + 0.06 * Math.sin(beat) - i * 0.04,
        leader.z - Math.cos(heading) * back - Math.sin(heading) * side,
      )
      body.rotation.set(0, heading, 0)
      body.scale.setScalar(GEESE.size)
      poseVisitor(template, 'bird', { flap: 0.75 * Math.sin(beat), spread: 1, throat: 0 })
      body.updateMatrixWorld(true)
      for (const { mesh, skein } of parts) skein.setMatrixAt(i, mesh.matrixWorld)
    }
    for (const { skein } of parts) skein.instanceMatrix.needsUpdate = true
    show(true)
  }

  return {
    group,
    // Where the leader is while a skein is crossing.
    leader: () => (flying ? leader : null),
    // Moves the skein on by `dt` seconds. `wave` is how strongly the geese are passing today and on which passage, or
    // null when they are not; a stronger wave sends skeins over sooner.
    step(dt: number, wave: { strength: number; passage: Passage } | null, rand: () => number) {
      if (!flying) {
        gap -= dt * (wave?.strength ?? 0)
        if (!wave || gap > 0) return show(false)
        flying = { passage: wave.passage, lane: 0.2 + rand() * 0.6, t: 0 }
        gap = BETWEEN.min + rand() * (BETWEEN.max - BETWEEN.min)
      }
      flying.t += dt
      const heading = crossing(bounds, flying.passage, flying.lane, flying.t, leader)
      if (heading === null) {
        flying = null
        return show(false)
      }
      draw(heading, flying.t)
    },
    dispose() {
      disposed = true
      group.removeFromParent()
      for (const { skein } of parts) skein.dispose()
    },
  }
}
