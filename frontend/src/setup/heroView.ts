import * as THREE from 'three'
import { buildHero, createStage, type Hero, NoWebGL, type Stage } from '../world'
import { FADE_SECONDS } from '../world/heroAnim'
import type { Outfit } from '../world/types'

const WAVE_EVERY = 5

// The room he takes up standing and through a whole wave, his hand over his head.
export function reach(hero: Hero) {
  const box = new THREE.Box3()
  hero.play('wave')
  for (let k = 0; k < 8; k++) {
    hero.update(k ? 0.1 : FADE_SECONDS)
    hero.object.updateMatrixWorld(true)
    box.expandByObject(hero.object, true)
  }
  hero.play('idle')
  hero.update(FADE_SECONDS)
  hero.object.updateMatrixWorld(true)
  return box.expandByObject(hero.object, true)
}

// Puts `camera` where the whole of `box` shows, with a little air round it.
export function frame(camera: THREE.PerspectiveCamera, box: THREE.Box3) {
  const size = box.getSize(new THREE.Vector3())
  const aim = box.getCenter(new THREE.Vector3())
  const halfV = (camera.fov * Math.PI) / 360
  const halfH = Math.atan(Math.tan(halfV) * camera.aspect)
  const distance = Math.max((size.y * 0.56) / Math.tan(halfV), (size.x * 0.68) / Math.tan(halfH)) + size.z / 2
  camera.position.copy(aim).add(new THREE.Vector3().setFromSphericalCoords(distance, 1.32, 0))
  camera.lookAt(aim)
  camera.updateProjectionMatrix()
}

// Each mount draws on a canvas of its own: a disposed stage forces its context lost, and a lost context cannot be
// drawn on again.
export function mountHero(parent: HTMLElement, place: { latitude: number; longitude: number }) {
  const canvas = document.createElement('canvas')
  canvas.className = 'absolute inset-0 size-full'
  parent.append(canvas)
  let stage: Stage
  try {
    stage = createStage(canvas, place)
  } catch (error) {
    canvas.remove()
    if (error instanceof NoWebGL) return null
    throw error
  }
  const floor = new THREE.Mesh(
    new THREE.CylinderGeometry(0.62, 0.62, 0.05, 48),
    new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.95 }),
  )
  floor.position.y = -0.025
  floor.receiveShadow = true
  stage.scene.add(floor)

  let hero: Hero | null = null
  let box = new THREE.Box3()
  let clock = 0
  let shown = 0
  let gone = false

  const place3d = () => {
    frame(stage.camera, box)
    stage.invalidate()
  }
  const observer = new ResizeObserver(place3d)
  observer.observe(canvas)

  const stopTick = stage.onTick((dt) => {
    clock += dt
    if (clock > WAVE_EVERY) {
      clock = 0
      hero?.play('wave')
    }
    hero?.update(dt)
  })

  return {
    show(look: { outfit: Outfit; beard: boolean }) {
      const asked = ++shown
      return buildHero(look).then((next) => {
        if (asked !== shown || gone) return
        if (hero) stage.scene.remove(hero.object)
        hero = next
        next.object.rotation.y = 0.35
        stage.scene.add(next.object)
        box = reach(next)
        stage.frame(box.clone().union(new THREE.Box3().setFromObject(floor)))
        place3d()
        clock = 0
        next.play('wave')
      })
    },
    dispose() {
      gone = true
      observer.disconnect()
      stopTick()
      if (hero) stage.scene.remove(hero.object)
      floor.geometry.dispose()
      floor.material.dispose()
      stage.dispose()
      canvas.remove()
    },
  }
}

export type HeroView = NonNullable<ReturnType<typeof mountHero>>
