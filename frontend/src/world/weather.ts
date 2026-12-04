import * as THREE from 'three'
import { setWind } from './plants/kit'
import { reducedMotion } from './motion'
import type { Stage } from './stage'
import { approach, busy, CLEAR, type Conditions, lookFor, settled, type WeatherLook, windVector } from './weatherModel'

const RAIN_VERTEX = `
attribute vec4 aSeed;
attribute vec2 aCorner;
uniform float uTime, uFall, uDensity, uLength, uWidth, uOpacity;
uniform vec3 uOrigin, uSize;
uniform vec2 uWind;
varying float vAlpha;
void main() {
  if (aSeed.w > uDensity) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vAlpha = 0.0; return; }
  float y = fract(aSeed.y - uTime * uFall / uSize.y);
  float falling = (1.0 - y) * uSize.y / uFall;
  vec3 p = vec3(fract(aSeed.x + uWind.x * falling / uSize.x), y, fract(aSeed.z + uWind.y * falling / uSize.z)) * uSize + uOrigin;
  vec3 dir = normalize(vec3(uWind.x, -uFall, uWind.y));
  p -= dir * uLength * aCorner.y;
  vec4 eye = viewMatrix * vec4(p, 1.0);
  eye.x += uWidth * aCorner.x;
  vAlpha = uOpacity * (1.0 - aCorner.y * 0.8) * smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.85, 1.0, y));
  gl_Position = projectionMatrix * eye;
}`

const SNOW_VERTEX = `
attribute vec4 aSeed;
uniform float uTime, uFall, uDensity, uPoint, uOpacity;
uniform vec3 uOrigin, uSize;
uniform vec2 uWind;
varying float vAlpha;
void main() {
  if (aSeed.w > uDensity) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vAlpha = 0.0; return; }
  float y = fract(aSeed.y - uTime * uFall / uSize.y);
  float falling = (1.0 - y) * uSize.y / uFall;
  float flutter = sin(uTime * 0.9 + aSeed.w * 40.0) * 0.4;
  vec3 p = vec3(
    fract(aSeed.x + (uWind.x * falling + flutter) / uSize.x),
    y,
    fract(aSeed.z + (uWind.y * falling + cos(uTime * 0.7 + aSeed.w * 30.0) * 0.4) / uSize.z)
  ) * uSize + uOrigin;
  vec4 view = viewMatrix * vec4(p, 1.0);
  gl_PointSize = min(uPoint * (0.6 + aSeed.w) / -view.z, 28.0);
  vAlpha = uOpacity * smoothstep(0.0, 0.05, y) * (1.0 - smoothstep(0.9, 1.0, y));
  gl_Position = projectionMatrix * view;
}`

const RIPPLE_VERTEX = `
attribute vec3 aCenter;
uniform float uTime, uRadius, uOpacity;
uniform vec3 uOrigin, uSize;
varying float vAlpha;
void main() {
  float cycle = uTime * 1.2 + aCenter.z;
  float s = fract(cycle);
  float shift = floor(cycle) * 0.618;
  vec3 centre = uOrigin + vec3(fract(aCenter.x + shift) * uSize.x, 0.0, fract(aCenter.y + shift * 1.7) * uSize.z);
  vec3 p = centre + vec3(position.x, 0.0, position.y) * uRadius * s;
  vAlpha = uOpacity * (1.0 - s);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`

const FRAGMENT = `
uniform vec3 uColor;
varying float vAlpha;
void main() { gl_FragColor = vec4(uColor, vAlpha); }`

const SNOW_FRAGMENT = `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  gl_FragColor = vec4(uColor, vAlpha * (1.0 - smoothstep(0.15, 0.5, d)));
}`

const seeded = (i: number, salt: number) => {
  const n = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return n - Math.floor(n)
}

const shared = () => ({
  uTime: { value: 0 },
  uOrigin: { value: new THREE.Vector3() },
  uSize: { value: new THREE.Vector3(1, 1, 1) },
  uWind: { value: new THREE.Vector2() },
  uDensity: { value: 0 },
  uOpacity: { value: 0 },
})

const material = (vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
  new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false })

function rainMesh(count: number, color: number) {
  const seeds = new Float32Array(count * 16)
  const corners = new Float32Array(count * 8)
  const index: number[] = []
  for (let i = 0; i < count; i++) {
    const seed = [seeded(i, 1), seeded(i, 2), seeded(i, 3), (i + 0.5) / count]
    for (let k = 0; k < 4; k++) {
      seeds.set(seed, (i * 4 + k) * 4)
      corners.set([k % 2 ? 1 : -1, k < 2 ? 0 : 1], (i * 4 + k) * 2)
    }
    const a = i * 4
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 12), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  geometry.setAttribute('aCorner', new THREE.BufferAttribute(corners, 2))
  geometry.setIndex(index)
  const uniforms = {
    ...shared(),
    uFall: { value: 1 },
    uLength: { value: 0.4 },
    uWidth: { value: 0.01 },
    uColor: { value: new THREE.Color(color) },
  }
  const mesh = new THREE.Mesh(geometry, material(RAIN_VERTEX, FRAGMENT, uniforms))
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

function snowPoints(count: number) {
  const seeds = new Float32Array(count * 4)
  for (let i = 0; i < count; i++) seeds.set([seeded(i, 4), seeded(i, 5), seeded(i, 6), (i + 0.5) / count], i * 4)
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
  geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4))
  const uniforms = { ...shared(), uFall: { value: 1 }, uPoint: { value: 40 }, uColor: { value: new THREE.Color(0xffffff) } }
  const points = new THREE.Points(geometry, material(SNOW_VERTEX, SNOW_FRAGMENT, uniforms))
  points.frustumCulled = false
  return { points, uniforms }
}

function ripples(count: number) {
  const ring = new THREE.RingGeometry(0.75, 1, 18)
  const template = ring.attributes.position.array
  const corners = ring.attributes.position.count
  const positions: number[] = []
  const centres: number[] = []
  const index: number[] = []
  for (let i = 0; i < count; i++) {
    const base = (positions.length / 3) | 0
    positions.push(...template)
    for (let k = 0; k < corners; k++) centres.push(seeded(i, 7), seeded(i, 8), seeded(i, 9))
    for (const v of ring.index?.array ?? []) index.push(base + v)
  }
  ring.dispose()
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('aCenter', new THREE.Float32BufferAttribute(centres, 3))
  geometry.setIndex(index)
  const uniforms = { ...shared(), uRadius: { value: 0.12 }, uColor: { value: new THREE.Color(0xdcecff) } }
  const mesh = new THREE.Mesh(geometry, material(RIPPLE_VERTEX, FRAGMENT, uniforms))
  mesh.frustumCulled = false
  return { mesh, uniforms }
}

interface Original {
  roughness: number
  color: THREE.Color
  env: number
}

export function createWeather(stage: Stage, bounds: THREE.Box3, { scale = 1 } = {}) {
  const reduced = reducedMotion()
  const rain = rainMesh(reduced ? 350 : 1400, 0x9fb2c6)
  const snow = snowPoints(reduced ? 250 : 900)
  const rings = ripples(reduced ? 12 : 40)
  const group = new THREE.Group()
  group.add(rain.mesh, snow.points, rings.mesh)
  group.renderOrder = 3
  stage.scene.add(group)

  const span = bounds.getSize(new THREE.Vector3())
  const ground = bounds.min.y
  const box = new THREE.Vector3(Math.min(span.x, 24 * scale), 0, Math.min(span.z, 24 * scale))
  const originals = new Map<THREE.MeshStandardMaterial, Original>()
  const look = { now: CLEAR, target: CLEAR }
  const sky = { cloud: 0, fog: 0, flash: 0 }
  let time = 0
  let nextFlash = 8
  let flashAt = -10
  let scanned = -10
  let stopTick: (() => void) | null = null

  const ray = new THREE.Ray()
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ground)
  const aim = new THREE.Vector3()
  function place() {
    const { camera } = stage
    ray.origin.copy(camera.position)
    camera.getWorldDirection(ray.direction)
    if (box.x >= span.x && box.z >= span.z) bounds.getCenter(aim)
    else if (ray.intersectPlane(floor, aim)) aim.lerp(camera.position, 0.35).clamp(bounds.min, bounds.max)
    else bounds.getCenter(aim)
    const height = Math.min(Math.max(camera.position.y - ground, 4 * scale), 12 * scale)
    const origin = new THREE.Vector3(aim.x - box.x / 2, ground, aim.z - box.z / 2)
    for (const uniforms of [rain.uniforms, snow.uniforms, rings.uniforms]) {
      uniforms.uOrigin.value.copy(origin)
      uniforms.uSize.value.set(box.x, height, box.z)
      uniforms.uTime.value = time
    }
    rings.uniforms.uOrigin.value.y = ground + 0.015 * scale
  }

  function wetten(wet: number) {
    if (time - scanned > 2) {
      scanned = time
      stage.scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || !o.receiveShadow || o.castShadow) return
        const m = o.material
        if (m instanceof THREE.MeshStandardMaterial && !m.transparent && !m.vertexColors && !originals.has(m))
          originals.set(m, { roughness: m.roughness, color: m.color.clone(), env: m.envMapIntensity })
      })
    }
    for (const [m, o] of originals) {
      m.roughness = o.roughness * (1 - 0.55 * wet)
      m.color.copy(o.color).multiplyScalar(1 - 0.32 * wet)
      m.envMapIntensity = o.env + 0.9 * wet
    }
  }

  function flash() {
    if (reduced || look.now.storm < 0.5) return 0
    if (time > nextFlash) {
      flashAt = time
      nextFlash = time + 7 + Math.random() * 13
    }
    const t = time - flashAt
    return look.now.storm * 0.7 * Math.max(Math.exp(-((t / 0.07) ** 2)), 0.55 * Math.exp(-(((t - 0.22) / 0.08) ** 2)))
  }

  function apply(dt: number) {
    time += dt
    look.now = approach(look.now, look.target, dt)
    const w = look.now
    const wind = windVector(w)
    const drift = new THREE.Vector2(wind.x, wind.z).multiplyScalar(0.35 * scale)
    place()
    rain.mesh.visible = w.rain > 0.01
    const room = Math.min(1, (box.x * box.z * rain.uniforms.uSize.value.y) / (400 * scale ** 3))
    rain.uniforms.uDensity.value = w.rain * room
    rain.uniforms.uOpacity.value = 0.25 + 0.3 * w.rain
    rain.uniforms.uFall.value = 22 * scale
    rain.uniforms.uLength.value = (0.25 + 0.2 * w.rain) * scale
    rain.uniforms.uWidth.value = 0.007 * scale
    rain.uniforms.uWind.value.copy(drift)
    snow.points.visible = w.snow > 0.01
    snow.uniforms.uDensity.value = w.snow * Math.min(1, room * 1.5)
    snow.uniforms.uOpacity.value = 0.9
    snow.uniforms.uFall.value = 1.6 * scale
    snow.uniforms.uPoint.value = 90 * scale * Math.min(window.devicePixelRatio, 2)
    snow.uniforms.uWind.value.copy(drift).multiplyScalar(0.6)
    rings.mesh.visible = w.rain > 0.05 && w.wet > 0.3
    rings.uniforms.uOpacity.value = 0.5 * Math.min(w.rain * 1.5, 1) * w.wet
    rings.uniforms.uRadius.value = 0.14 * scale
    wetten(w.wet)
    setWind(w.wind)
    const next = { cloud: w.cloud, fog: w.fog, flash: flash() }
    if (Math.abs(next.cloud - sky.cloud) + Math.abs(next.fog - sky.fog) + Math.abs(next.flash - sky.flash) > 0.002) {
      Object.assign(sky, next)
      stage.setSky(sky)
    }
    if (settled(w, look.target) && !busy(w) && w.wet < 0.01) {
      stopTick?.()
      stopTick = null
    }
  }

  return {
    set(conditions: Conditions) {
      look.target = lookFor(conditions)
      stopTick ??= stage.onTick(apply)
    },
    get look() {
      return look.now
    },
    dispose() {
      stopTick?.()
      stage.scene.remove(group)
      for (const [m, o] of originals) {
        m.roughness = o.roughness
        m.color.copy(o.color)
        m.envMapIntensity = o.env
      }
      stage.setSky({ cloud: 0, fog: 0, flash: 0 })
      setWind()
      for (const o of [rain.mesh, snow.points, rings.mesh]) {
        o.geometry.dispose()
        if (o.material instanceof THREE.Material) o.material.dispose()
      }
    },
  }
}

export type Weather = ReturnType<typeof createWeather>
export type { Condition, Conditions } from './weatherModel'
export type { WeatherLook }
