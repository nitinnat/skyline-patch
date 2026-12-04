import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import type { PotSize, QuestKind, Stage } from '../api/types'
import { buildCloche, buildHero, buildMarker, buildPlant, buildPot, createStage, type Hero, soilHeight } from '../world'
import { plantSize } from '../world/plants/stage'
import type { Entry } from './entries'

const STAGES: Stage[] = ['seedling', 'growing', 'blooming', 'dormant']
const POTS: { size: PotSize; glaze: number; mark: QuestKind | 'rest'; cloche?: boolean }[] = [
  { size: 'S', glaze: 0, mark: 'water' },
  { size: 'M', glaze: 1, mark: 'look_in' },
  { size: 'L', glaze: 2, mark: 'protect', cloche: true },
  { size: 'M', glaze: 0, mark: 'bring_out' },
  { size: 'S', glaze: 2, mark: 'rest' },
]

async function slotsFor(entry: Entry, heroes: Hero[]): Promise<THREE.Group[]> {
  if (entry.kind === 'plant')
    return STAGES.map((stage) => {
      const slot = new THREE.Group()
      slot.add(buildPot('M', 0))
      const plant = buildPlant(entry.plant, stage)
      plant.position.y = soilHeight('M')
      slot.add(plant)
      slot.userData.width = Math.max(0.85, plantSize(entry.plant.look, stage).spread * 1.05)
      return slot
    })
  if (entry.kind === 'hero')
    return Promise.all(
      (['everyday', 'weekend', 'gardening'] as const).map(async (outfit, k) => {
        const slot = new THREE.Group()
        const hero = await buildHero({ outfit, beard: k !== 1 })
        hero.object.rotation.y = (1 - k) * 0.3
        hero.play(k === 0 ? 'walk' : k === 1 ? 'water' : 'wave')
        heroes[k] = hero
        slot.add(hero.object)
        slot.userData.width = 1.1
        return slot
      }),
    )
  return POTS.map(({ size, glaze, mark, cloche }) => {
    const slot = new THREE.Group()
    slot.add(buildPot(size, glaze))
    if (cloche) {
      const plant = buildPlant({ model: 'basil', form: 'bushy_herb' }, 'growing')
      plant.position.y = soilHeight(size)
      slot.add(plant, buildCloche(size))
    }
    const marker = buildMarker(mark)
    marker.position.y = soilHeight(size) + (cloche ? 1.25 : 0.75)
    marker.scale.setScalar(1.4)
    slot.add(marker)
    slot.userData.width = 0.95
    return slot
  })
}

export async function mountCard(canvas: HTMLCanvasElement, entry: Entry, when: Date) {
  const stage = createStage(canvas, { latitude: 40, longitude: -100 }, { when: () => when })
  const heroes: Hero[] = []
  const slots = await slotsFor(entry, heroes)
  stage.scene.add(...slots)
  const floor = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.06, 64), new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.95 }))
  floor.receiveShadow = true
  stage.scene.add(floor)
  const controls = new OrbitControls(stage.camera, canvas)
  controls.enablePan = false
  controls.enableZoom = false
  controls.maxPolarAngle = 1.5
  controls.addEventListener('change', stage.invalidate)
  canvas.style.touchAction = 'pan-y'

  const layout = () => {
    const grid = canvas.clientWidth < 560 && entry.kind === 'plant'
    const gap = Math.max(...slots.map((slot) => Number(slot.userData.width)))
    slots.forEach((slot, k) => {
      if (grid) slot.position.set((k % 2 ? 0.5 : -0.5) * gap, 0, (k < 2 ? -1 : 1) * gap)
      else slot.position.set((k - (slots.length - 1) / 2) * gap, 0, 0)
    })
    const box = new THREE.Box3()
    for (const slot of slots) box.expandByObject(slot)
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    floor.scale.set(Math.max(size.x, size.z) * 0.75, 1, Math.max(size.x, size.z) * 0.75)
    floor.position.set(center.x, -0.03, center.z)
    stage.frame(box)
    const camera = stage.camera
    const columns = grid ? 2 : slots.length
    const halfV = (camera.fov * Math.PI) / 360
    const halfH = Math.atan(Math.tan(halfV) * camera.aspect)
    const across = (columns * gap * 0.5) / Math.tan(halfH)
    const tall = (size.y * (entry.kind === 'plant' ? 0.62 : 0.6) + (grid ? size.z * 0.42 : 0)) / Math.tan(halfV)
    const distance = Math.max(across, tall) * (grid ? 0.85 : 1.02)
    const phi = grid ? 0.82 : 1.22
    const aim = center.clone().setY(size.y * (grid ? 0.25 : entry.kind === 'plant' ? 0.42 : 0.5))
    camera.position.copy(aim).add(new THREE.Vector3().setFromSphericalCoords(distance, phi, 0))
    controls.target.copy(aim)
    controls.update()
  }
  layout()
  const observer = new ResizeObserver(layout)
  observer.observe(canvas)

  let clock = 0
  const stopTick =
    entry.kind === 'plant'
      ? () => {}
      : stage.onTick((dt) => {
          clock += dt
          if (clock > 3) {
            clock = 0
            heroes[1]?.play('water')
            heroes[2]?.play('wave')
          }
          for (const hero of heroes) hero.update(dt)
        })

  return () => {
    stopTick()
    observer.disconnect()
    controls.dispose()
    stage.dispose()
  }
}
