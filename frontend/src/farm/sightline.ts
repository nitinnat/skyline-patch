import * as THREE from 'three'
import type { FarmPot } from '../api/types'
import { SEEN_THROUGH } from '../world/heroBody'
import type { Box } from './farmCamera'
import { type Ground, screenOf } from './follow'

export interface Standing extends Box {
  tall: number
}

interface View {
  focus: Ground
  distance: number
  aspect(): number
}

// How much of a pot standing in front still shows.
const SEE_THROUGH = 0.3

// The part of the screen (ndc) this ground and anything up to `tall` on it cover.
function cover({ x, y, w, h, tall }: Standing, view: View) {
  const shown = [x, x + w].flatMap((across) =>
    [y, y + h].flatMap((z) => [0, tall].map((up) => screenOf({ x: across, y: up, z }, view.focus, view.distance, view.aspect()))),
  )
  const xs = shown.map(([across]) => across)
  const ys = shown.map(([, up]) => up)
  return { left: Math.min(...xs), right: Math.max(...xs), bottom: Math.min(...ys), top: Math.max(...ys) }
}

// Of `others`, those that stand between the camera and `chosen` over a good part of it, hiding its plant or the ring
// round its foot. The camera looks north, so only what stands south of it comes between; one diagonally in front
// that covers a sliver of its side does not.
export function inFront<T extends Standing>(chosen: Standing, others: T[], view: View): T[] {
  const mine = cover(chosen, view)
  return others.filter((other) => {
    if (other.y + other.h / 2 <= chosen.y + chosen.h / 2) return false
    const theirs = cover(other, view)
    const across = Math.min(mine.right, theirs.right) - Math.max(mine.left, theirs.left)
    return across > (mine.right - mine.left) / 4 && theirs.top > mine.bottom
  })
}

const bounds = new THREE.Box3()

// How tall a pot stands with its plants and cover, its quest marker left to float above.
export function heightOf(model: THREE.Object3D) {
  const parts = model.children.filter((part) => part !== model.userData.marker)
  return Math.max(0, ...parts.map((part) => bounds.setFromObject(part).max.y))
}

interface Faded {
  originals: Map<THREE.Mesh, THREE.Material>
  copies: THREE.Material[]
}

// While a pot's sheet is open, the pots standing in front of it are drawn see-through, so it and its ring show
// through their plants and covers, quest markers included. Each part keeps its own material to go back to; the
// see-through copies are ours. A tap goes through a see-through pot to what shows behind it.
export class Sightline {
  private readonly faded = new Map<THREE.Object3D, Faded>()

  tick(chosen: number | null, pots: FarmPot[], models: ReadonlyMap<number, THREE.Object3D>, view: View) {
    const wanted = new Set(chosen === null ? [] : blocking(chosen, pots, models, view))
    for (const [model, faded] of this.faded) if (!wanted.has(model)) this.restore(model, faded)
    for (const model of wanted) if (!this.faded.has(model)) this.fade(model)
  }

  seesThrough(model: THREE.Object3D) {
    return this.faded.has(model)
  }

  private fade(model: THREE.Object3D) {
    const originals = new Map<THREE.Mesh, THREE.Material>()
    const copies = new Map<THREE.Material, THREE.Material>()
    model.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || !(part.material instanceof THREE.Material)) return
      const material = part.material
      const copy = copies.get(material) ?? seeThrough(material)
      copies.set(material, copy)
      originals.set(part, material)
      part.material = copy
    })
    this.faded.set(model, { originals, copies: [...copies.values()] })
  }

  private restore(model: THREE.Object3D, { originals, copies }: Faded) {
    this.faded.delete(model)
    originals.forEach((material, part) => (part.material = material))
    copies.forEach((copy) => copy.dispose())
  }

  dispose() {
    for (const [model, faded] of this.faded) this.restore(model, faded)
  }
}

const standingOf = (pots: FarmPot[], models: ReadonlyMap<number, THREE.Object3D>) =>
  pots.flatMap(({ id, tile_x, tile_y, w, h }) => {
    const model = models.get(id)
    return model ? [{ id, model, x: tile_x, y: tile_y, w, h, tall: heightOf(model) }] : []
  })

function blocking(chosen: number, pots: FarmPot[], models: ReadonlyMap<number, THREE.Object3D>, view: View) {
  const standing = standingOf(pots, models)
  const pick = standing.find(({ id }) => id === chosen)
  return pick ? inFront(pick, standing, view).map(({ model }) => model) : []
}

// The ground the gardener stands on and how tall he stands on the farm.
const GARDENER = { across: 0.6, tall: 2.2 }
const SINK_PER_S = 10
// The camera looks down at about 52 degrees, so a pot hides at most 0.8 of its height of ground behind it: no pot
// stands tall enough to cover him from further off than this, and only these few are measured each frame.
const REACH = 3

// While the gardener stands behind a pot, its quest marker would hang in front of his head, so it sinks out of sight
// into the plant, and rises again once he walks on. The pot is drawn before the rest of the scene, so his see-through
// twin shows through it alone. Says whether any pot stands in front of him.
export function sinkMarkers(hero: THREE.Vector3, pots: FarmPot[], models: ReadonlyMap<number, THREE.Object3D>, view: View, dt: number) {
  const { across, tall } = GARDENER
  const him = { x: hero.x - across / 2, y: hero.z - across / 2, w: across, h: across, tall }
  const near = pots.filter(({ tile_x, tile_y, w, h }) => Math.abs(tile_x + w / 2 - hero.x) < w / 2 + REACH && tile_y + h > hero.z && tile_y < hero.z + REACH)
  const covering = new Set(inFront(him, standingOf(near, models), view).map(({ model }) => model))
  for (const model of models.values()) {
    const covers = covering.has(model)
    if (model.userData.covers !== covers) {
      model.userData.covers = covers
      // Each group orders what it holds, the plants' own groups among them.
      model.traverse((part) => {
        if (part instanceof THREE.Group) part.renderOrder = covers ? SEEN_THROUGH : 0
      })
    }
    const marker: THREE.Object3D | undefined = model.userData.marker
    if (!marker) continue
    const size = marker.scale.x + ((covers ? 0 : 1) - marker.scale.x) * Math.min(1, dt * SINK_PER_S)
    marker.scale.setScalar(size)
    marker.visible = size > 0.02
  }
  return covering.size > 0
}

// A see-through copy that keeps the shader changes the material carries, such as the wind and the snow. It writes no
// depth, so the chosen pot's cover, drawn after it, still shows whole behind it.
function seeThrough(material: THREE.Material) {
  const copy = material.clone()
  copy.onBeforeCompile = material.onBeforeCompile
  copy.onBeforeRender = material.onBeforeRender
  copy.customProgramCacheKey = material.customProgramCacheKey
  copy.transparent = true
  copy.depthWrite = false
  copy.opacity = material.opacity * SEE_THROUGH
  return copy
}
