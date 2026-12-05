import * as THREE from 'three'
import { buildHero, createStage, type Hero, NoWebGL, type Stage } from '../world'
import type { Outfit } from '../world/types'

const WAVE_EVERY = 5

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
    const camera = stage.camera
    const size = box.getSize(new THREE.Vector3())
    const aim = box.getCenter(new THREE.Vector3()).setY(size.y * 0.52)
    const halfV = (camera.fov * Math.PI) / 360
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect)
    const distance = Math.max((size.y * 0.62) / Math.tan(halfV), (size.x * 0.9) / Math.tan(halfH))
    camera.position.copy(aim).add(new THREE.Vector3().setFromSphericalCoords(distance, 1.32, 0))
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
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
        box = new THREE.Box3().setFromObject(next.object)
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
      floor.geometry.dispose()
      floor.material.dispose()
      stage.dispose()
      canvas.remove()
    },
  }
}

export type HeroView = NonNullable<ReturnType<typeof mountHero>>
