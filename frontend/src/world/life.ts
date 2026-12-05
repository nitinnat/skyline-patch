import * as THREE from 'three'
import { now, play, reducedMotion, spring } from './motion'

const rand = (seed: number) => {
  const n = Math.sin(seed * 91.7) * 43758.5453
  return n - Math.floor(n)
}

export function animatePlantIn(plant: THREE.Object3D) {
  if (reducedMotion()) return
  const base = plant.scale.clone()
  plant.scale.copy(base).multiplyScalar(0.4)
  play((t) => {
    if (t >= 0.8) {
      plant.scale.copy(base)
      return false
    }
    const k = 0.4 + 0.6 * spring(t, 14, 6)
    plant.scale.set(base.x * k, base.y * (0.4 + 0.6 * spring(t * 1.1, 14, 6)), base.z * k)
    return true
  })
}

const dropGeo = new THREE.SphereGeometry(1, 8, 6)
const ringGeo = new THREE.RingGeometry(0.7, 1, 32).rotateX(-Math.PI / 2)
const sparkGeo = new THREE.OctahedronGeometry(1)
const matrix = new THREE.Matrix4()
const at = new THREE.Vector3()
const spin = new THREE.Quaternion()
const size = new THREE.Vector3()
const euler = new THREE.Euler()

// Drops thrown from the soil up to `rise` above it, so they clear the leaves of the plant they water.
export function playWaterSplash(scene: THREE.Object3D, position: THREE.Vector3, scale = 1, rise = 0.6) {
  const reduced = reducedMotion()
  const count = reduced ? 12 : 56
  const material = new THREE.MeshStandardMaterial({
    color: 0x6ec6ff,
    emissive: 0x1f6fb5,
    emissiveIntensity: 0.35,
    roughness: 0.15,
    transparent: true,
    opacity: 0.95,
    depthWrite: false,
  })
  const drops = new THREE.InstancedMesh(dropGeo, material, count)
  drops.frustumCulled = false
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0xe6f6ff, transparent: true, opacity: 0.85, depthWrite: false })
  const ring = new THREE.Mesh(ringGeo, ringMaterial)
  ring.position.copy(position).setY(position.y + 0.01 * scale)
  const outer = new THREE.Mesh(ringGeo, ringMaterial)
  outer.position.copy(ring.position)
  scene.add(drops, ring, outer)
  const velocities = Array.from({ length: count }, (_, i) => {
    const a = rand(i + 1) * Math.PI * 2
    const out = (0.4 + rand(i + 7) * 1.3) * scale
    return new THREE.Vector3(Math.cos(a) * out, Math.sqrt(19.6 * scale * rise * (0.55 + rand(i + 13) * 0.5)), Math.sin(a) * out)
  })
  const life = reduced ? 0.45 : 1.3
  play((t) => {
    if (t >= life) {
      scene.remove(drops, ring, outer)
      drops.dispose()
      material.dispose()
      ringMaterial.dispose()
      return false
    }
    const fade = 1 - t / life
    velocities.forEach((v, i) => {
      at.copy(position).addScaledVector(v, t)
      at.y = Math.max(position.y, at.y - 4.9 * scale * t * t)
      const r = 0.055 * scale * (0.45 + fade * 0.55)
      drops.setMatrixAt(i, matrix.compose(at, spin.identity(), size.set(r, r * 1.3, r)))
    })
    drops.instanceMatrix.needsUpdate = true
    material.opacity = 0.95 * fade
    ring.scale.setScalar(scale * (0.08 + t * 0.6))
    outer.scale.setScalar(scale * (0.05 + Math.max(0, t - 0.15) * 0.95))
    outer.visible = t > 0.15
    ringMaterial.opacity = 0.85 * fade
    return true
  })
}

// A cloche set over a pot drops into place with a small bounce.
export function settleCloche(cloche: THREE.Object3D) {
  if (reducedMotion()) return
  const { y } = cloche.position
  const base = cloche.scale.clone()
  play((t) => {
    if (t >= 0.7) {
      cloche.position.y = y
      cloche.scale.copy(base)
      return false
    }
    const k = spring(t, 16, 7)
    cloche.position.y = y + 0.6 * (1 - k)
    cloche.scale.copy(base).multiplyScalar(1.15 - 0.15 * k)
    return true
  })
}

// A cloche taken off rises and shrinks away from where it stood.
export function liftCloche(scene: THREE.Object3D, cloche: THREE.Object3D) {
  if (reducedMotion()) return
  scene.attach(cloche)
  const { y } = cloche.position
  const base = cloche.scale.clone()
  play((t) => {
    if (t >= 0.6) {
      scene.remove(cloche)
      return false
    }
    const k = t / 0.6
    cloche.position.y = y + 0.9 * (1 - (1 - k) ** 2)
    cloche.scale.copy(base).multiplyScalar(1 - 0.7 * k)
    return true
  })
}

export function playLevelBurst(parent: THREE.Object3D, height = 1.7) {
  const reduced = reducedMotion()
  const count = reduced ? 10 : 36
  const life = reduced ? 0.7 : 1.6
  const material = new THREE.MeshBasicMaterial({ color: 0xffd76a, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const sparks = new THREE.InstancedMesh(sparkGeo, material, count)
  sparks.frustumCulled = false
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })
  const glow = new THREE.Mesh(ringGeo, glowMaterial)
  glow.position.y = 0.03
  const burst = new THREE.Group().add(sparks, glow)
  parent.add(burst)
  const seeds = Array.from({ length: count }, (_, i) => ({
    angle: (i / count) * Math.PI * 2 + rand(i + 2),
    reach: height * (0.32 + rand(i + 4) * 0.22),
    rise: height * (0.35 + rand(i + 6) * 0.75),
    delay: rand(i + 8) * life * 0.3,
  }))
  play((t) => {
    if (t >= life) {
      parent.remove(burst)
      sparks.dispose()
      material.dispose()
      glowMaterial.dispose()
      return false
    }
    seeds.forEach(({ angle, reach, rise, delay }, i) => {
      const k = Math.max(0, Math.min(1, (t - delay) / (life - delay)))
      const out = 1 - (1 - k) ** 3
      const a = angle + (reduced ? 0 : out * 2.4)
      at.set(Math.cos(a) * reach * (0.6 + out * 0.4), height * 0.15 + rise * (reduced ? 0.5 : out), Math.sin(a) * reach * (0.6 + out * 0.4))
      const s = 0.075 * height * Math.sin(k * Math.PI)
      sparks.setMatrixAt(i, matrix.compose(at, spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t * 6 + i), size.set(s * 0.7, s * 1.4, s * 0.7)))
    })
    sparks.instanceMatrix.needsUpdate = true
    material.opacity = Math.min(1, (life - t) / (life * 0.35))
    const swell = 1 - (1 - Math.min(1, t / (life * 0.6))) ** 3
    glow.scale.setScalar(height * (0.15 + swell * 0.55))
    glowMaterial.opacity = 0.65 * (1 - t / life)
    return true
  })
}

const MOTES = [0x8fd14f, 0x5fae3e, 0xf6c945, 0xb6e36a]

function softDisc() {
  const geometry = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
  const { count } = geometry.attributes.position
  const colors = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) colors.set([1, 1, 1, i === 0 ? 1 : 0], i * 4)
  return geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4))
}

const discGeo = softDisc()

export function playGrowth(plant: THREE.Object3D) {
  const parent = plant.parent
  if (!parent) return
  const reduced = reducedMotion()
  const life = reduced ? 0.6 : 1.8
  const height = Math.max(0.3, new THREE.Box3().setFromObject(plant).getSize(size).y)
  const reach = Math.max(0.25, height * 0.5)
  const base = plant.scale.clone()
  const turn = plant.rotation.y
  const count = reduced ? 0 : 26
  const material = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false })
  const motes = new THREE.InstancedMesh(sparkGeo, material, count)
  motes.frustumCulled = false
  for (let i = 0; i < count; i++) motes.setColorAt(i, new THREE.Color(MOTES[i % MOTES.length]))
  const glowMaterial = new THREE.MeshBasicMaterial({
    color: 0xfff1b8,
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const glow = new THREE.Mesh(discGeo, glowMaterial)
  glow.position.y = 0.03
  const moment = new THREE.Group().add(motes, glow)
  moment.position.copy(plant.position)
  parent.add(moment)
  const seeds = Array.from({ length: count }, (_, i) => ({
    angle: (i / count) * Math.PI * 2 + rand(i + 21),
    out: reach * (0.45 + rand(i + 23) * 0.55),
    rise: height * (0.6 + rand(i + 25) * 0.8),
    delay: 0.12 + rand(i + 27) * 0.4,
    whirl: 1.2 + rand(i + 29) * 1.6,
    tilt: rand(i + 31) * Math.PI,
  }))
  play((t) => {
    if (t >= life) {
      plant.scale.copy(base)
      plant.rotation.y = turn
      parent.remove(moment)
      motes.dispose()
      material.dispose()
      glowMaterial.dispose()
      return false
    }
    if (!reduced) {
      const k = 0.3 + 0.7 * spring(t, 11, 4.5)
      plant.scale.set(base.x * k, base.y * (0.3 + 0.7 * spring(t * 1.08, 11, 4.5)), base.z * k)
      plant.rotation.y = turn - 0.45 * Math.exp(-4 * t) * Math.cos(7 * t)
    }
    seeds.forEach(({ angle, out, rise, delay, whirl, tilt }, i) => {
      const k = Math.max(0, Math.min(1, (t - delay) / (life - delay)))
      const eased = 1 - (1 - k) ** 2
      const a = angle + eased * whirl
      const r = out * (0.3 + eased * 0.7)
      at.set(Math.cos(a) * r, height * 0.15 + rise * eased + Math.sin(k * Math.PI * 3 + i) * 0.04, Math.sin(a) * r)
      const s = 0.14 * Math.max(height, 0.7) * Math.min(1, Math.sin(k * Math.PI) * 1.6)
      spin.setFromEuler(euler.set(tilt + t * 2, a + t * 3, 0))
      motes.setMatrixAt(i, matrix.compose(at, spin, size.set(s * 0.55, s, s * 0.18)))
    })
    motes.instanceMatrix.needsUpdate = true
    material.opacity = Math.min(1, (life - t) / (life * 0.3))
    const swell = 1 - (1 - Math.min(1, t / (life * 0.5))) ** 3
    glow.scale.setScalar(reach * (0.5 + swell * 1.3))
    glowMaterial.opacity = 0.7 * Math.min(1, t / 0.15) * (1 - t / life) ** 1.6
    return true
  })
}

export function popMarker(marker: THREE.Object3D) {
  const parent = marker.parent
  if (!parent || reducedMotion()) {
    marker.removeFromParent()
    return Promise.resolve()
  }
  const base = marker.scale.clone()
  const material = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, depthWrite: false })
  const count = 14
  const sparks = new THREE.InstancedMesh(sparkGeo, material, count)
  sparks.frustumCulled = false
  sparks.position.copy(marker.position)
  parent.add(sparks)
  const reach = 0.5 * base.x
  return new Promise<void>((resolve) => {
    play((t) => {
      if (t >= 0.7) {
        marker.removeFromParent()
        marker.scale.copy(base)
        parent.remove(sparks)
        sparks.dispose()
        material.dispose()
        resolve()
        return false
      }
      const grow = t < 0.12 ? 1 + (t / 0.12) * 0.35 : Math.max(0, 1.35 * (1 - (t - 0.12) / 0.2))
      marker.scale.copy(base).multiplyScalar(grow)
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2
        const r = reach * Math.sin(Math.min(1, t / 0.5) * Math.PI * 0.5)
        at.set(Math.cos(a) * r, Math.sin(a * 3) * r * 0.4 + t * 0.3 * base.y, Math.sin(a) * r)
        const s = 0.035 * base.x * (1 - t / 0.7)
        sparks.setMatrixAt(i, matrix.compose(at, spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, t * 8 + i), size.set(s, s * 1.6, s)))
      }
      sparks.instanceMatrix.needsUpdate = true
      material.opacity = 1 - t / 0.7
      return true
    })
  })
}

function butterfly(color: number) {
  const wing = new THREE.Shape()
  wing.moveTo(0, 0)
  wing.bezierCurveTo(0.35, 0.45, 0.95, 0.35, 0.8, 0.05)
  wing.bezierCurveTo(0.95, -0.25, 0.45, -0.55, 0, -0.05)
  const geometry = new THREE.ShapeGeometry(wing, 8).rotateX(-Math.PI / 2)
  const material = new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide })
  const group = new THREE.Group()
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.04, 0.3, 4, 8).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x2b2420 }))
  group.add(body)
  const wings = [-1, 1].map((side) => {
    const hinge = new THREE.Group()
    const mesh = new THREE.Mesh(geometry, material)
    mesh.scale.set(side, 1, 0.8)
    hinge.add(mesh)
    group.add(hinge)
    return hinge
  })
  return { group, wings }
}

export function addAmbientLife(scene: THREE.Object3D, bounds: THREE.Box3, { size: scale = 1 } = {}) {
  const object = new THREE.Group()
  if (reducedMotion()) return { object, dispose() {} }
  const span = bounds.getSize(new THREE.Vector3())
  const middle = bounds.getCenter(new THREE.Vector3())
  const flyers = [0xf2a03a, 0xf6f0d0, 0x8fb8f0].map((color, i) => ({ ...butterfly(color), phase: i * 2.1 }))
  for (const { group } of flyers) object.add(group)
  const count = 36
  const glowMaterial = new THREE.MeshBasicMaterial({ color: 0xfff2a0, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })
  const flies = new THREE.InstancedMesh(dropGeo, glowMaterial, count)
  flies.frustumCulled = false
  object.add(flies)
  const seeds = Array.from({ length: count }, (_, i) => [rand(i + 3), rand(i + 5), rand(i + 11), rand(i + 17) * 6])
  const height = (k: number) => bounds.min.y + Math.max(span.y, 1.5 * scale) * k
  flies.onBeforeRender = (_renderer, renderScene) => {
    const t = now()
    const glow = Number(renderScene.userData.glow ?? 0)
    const wet = Math.min(1, Number(renderScene.userData.precip ?? 0) * 2.5)
    const day = Math.max(0, 1 - glow * 2) * (1 - wet)
    for (const { group, wings, phase } of flyers) {
      group.visible = day > 0.05
      if (!group.visible) continue
      const x = middle.x + span.x * 0.4 * Math.sin(t * 0.23 + phase)
      const z = middle.z + span.z * 0.4 * Math.sin(t * 0.31 + phase * 2)
      const ahead = Math.atan2(Math.cos(t * 0.23 + phase) * span.x * 0.23, Math.cos(t * 0.31 + phase * 2) * span.z * 0.62)
      group.position.set(x, height(0.45) + Math.sin(t * 1.3 + phase) * 0.25 * scale, z)
      group.rotation.y = ahead
      const flap = 0.25 + 1.0 * Math.abs(Math.sin(t * 13 + phase))
      wings[0].rotation.z = flap
      wings[1].rotation.z = -flap
      group.scale.setScalar(0.2 * scale * day)
      group.updateMatrixWorld()
    }
    flies.count = glow > 0.05 ? Math.round(count * (1 - wet)) : 0
    glowMaterial.opacity = Math.min(1, glow)
    seeds.forEach(([sx, sy, sz, p], i) => {
      at.set(
        bounds.min.x + span.x * sx + Math.sin(t * 0.5 + p) * 0.8 * scale,
        height(0.15 + sy * 0.5) + Math.sin(t * 0.9 + p * 2) * 0.25 * scale,
        bounds.min.z + span.z * sz + Math.cos(t * 0.4 + p) * 0.8 * scale,
      )
      const r = 0.04 * scale * (0.6 + 0.4 * Math.sin(t * 3 + p * 5))
      flies.setMatrixAt(i, matrix.compose(at, spin.identity(), size.set(r, r, r)))
    })
    flies.instanceMatrix.needsUpdate = true
  }
  scene.add(object)
  return {
    object,
    dispose() {
      scene.remove(object)
      flies.dispose()
      glowMaterial.dispose()
      const owned = new Set<{ dispose(): void }>()
      for (const { group } of flyers)
        group.traverse((part) => {
          if (!(part instanceof THREE.Mesh)) return
          owned.add(part.geometry)
          for (const material of [part.material].flat()) owned.add(material)
        })
      owned.forEach((resource) => resource.dispose())
    },
  }
}
