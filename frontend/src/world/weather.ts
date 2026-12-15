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
  eye.x += uWidth * aCorner.x * (1.0 - eye.z * 0.12);
  vAlpha = uOpacity * (1.0 - aCorner.y * 0.8) * smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.85, 1.0, y));
  gl_Position = projectionMatrix * eye;
}`

const SNOW_VERTEX = `
attribute vec4 aSeed;
uniform float uTime, uFall, uDensity, uPoint, uLargest, uOpacity;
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
  float size = uPoint * (0.6 + aSeed.w) / -view.z;
  gl_PointSize = min(size, uLargest);
  vAlpha = uOpacity * (1.0 - 0.5 * smoothstep(uLargest, 4.0 * uLargest, size)) * smoothstep(0.0, 0.05, y) * (1.0 - smoothstep(0.9, 1.0, y));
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

// A white flake with a faint cool rim, so it still reads against snow lying on the ground.
const SNOW_FRAGMENT = `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  vec3 rim = vec3(0.62, 0.7, 0.82);
  gl_FragColor = vec4(mix(uColor, rim, smoothstep(0.12, 0.42, d)), vAlpha * (1.0 - smoothstep(0.28, 0.5, d)));
}`

// A flake drawn no wider than this many pixels, and fainter the nearer the camera it falls, so a flake close by never
// reads as a soft white orb.
const FLAKE_PX = 12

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
  const uniforms = {
    ...shared(),
    uFall: { value: 1 },
    uPoint: { value: 40 },
    uLargest: { value: FLAKE_PX },
    uColor: { value: new THREE.Color(0xffffff) },
  }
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

const SNOW_COVER = `#include <normal_fragment_maps>
vec3 snowFace = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
vec3 snowUp = inverseTransformDirection(snowFace, viewMatrix);
float snowCover = uSnowCover * uSnowDepth * smoothstep(uSnowFloor, 0.8, snowUp.y);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.95, 1.0), snowCover);
roughnessFactor = mix(roughnessFactor, 0.9, snowCover);
normal = normalize(mix(normal, snowFace, snowCover));`

const snowCover = { value: 0 }
// Lying snow covers this share of a surface's colour, so a plant or a pot still reads under it, on faces from FLOOR up
// towards the sky. A roof or a bed's crops, flagged `userData.buried`, are buried deeper and down steeper faces: a
// roof's dark courses and a dark-leaved crop like arugula showed through as bare beside a white yard.
const DEEP = 0.65
const BURIED = 0.92
const FLOOR = 0.3
const dusted = new WeakSet<THREE.Material>()

// Snow lies in the scene the weather falls on, as its `userData.snow`. A dusted material is shared with every other
// picture of the same thing, a sheet's thumbnail or a room, and those draw it clear. Glass and water are left open,
// but a see-through layer of ground, flagged `userData.ground`, takes snow like the ground under it. Snow lies on the
// faces that look up at the sky, read from the triangles themselves: authored foliage carries normals that point out
// of the plant's mass, and a bed of it read as bare. For the same reason the snow takes the light as the face it lies
// on does: lit by those normals, a bed of upright leaves lay grey under it beside the white lettuce.
function dust(material: THREE.MeshStandardMaterial) {
  if (dusted.has(material)) return
  dusted.add(material)
  const render = material.onBeforeRender
  const compile = material.onBeforeCompile
  const key = material.customProgramCacheKey
  material.onBeforeRender = (renderer, scene, camera, geometry, object, group) => {
    render.call(material, renderer, scene, camera, geometry, object, group)
    snowCover.value = Number(scene.userData.snow ?? 0)
  }
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.uniforms.uSnowCover = snowCover
    shader.uniforms.uSnowDepth = { value: material.userData.buried ? BURIED / DEEP : 1 }
    shader.uniforms.uSnowFloor = { value: material.userData.buried ? 0 : FLOOR }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnowCover, uSnowDepth, uSnowFloor;')
      .replace('#include <normal_fragment_maps>', SNOW_COVER)
  }
  material.customProgramCacheKey = () => `${key.call(material)}-snow`
  material.needsUpdate = true
}

function puddles(count: number, bounds: THREE.Box3, scale: number) {
  const material = new THREE.MeshStandardMaterial({
    color: 0x8e9eae,
    roughness: 0.03,
    metalness: 0.65,
    envMapIntensity: 1.6,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  })
  const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), material, count)
  const span = bounds.getSize(new THREE.Vector3())
  const m = new THREE.Matrix4()
  for (let i = 0; i < count; i++) {
    const size = (0.35 + seeded(i, 11) * 0.6) * scale
    m.compose(
      new THREE.Vector3(bounds.min.x + span.x * seeded(i, 12), bounds.min.y + 0.012 * scale, bounds.min.z + span.z * seeded(i, 13)),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), seeded(i, 14) * 6),
      new THREE.Vector3(size * (1.2 + seeded(i, 15)), 1, size),
    )
    mesh.setMatrixAt(i, m)
  }
  mesh.receiveShadow = true
  return { mesh, material }
}

interface Original {
  roughness: number
  color: THREE.Color
  env: number
}

export function createWeather(stage: Stage, bounds: THREE.Box3, { scale = 1 } = {}) {
  const reduced = reducedMotion()
  const rain = rainMesh(reduced ? 350 : 1400, 0x9fb2c6)
  const snow = snowPoints(reduced ? 400 : 1600)
  const rings = ripples(reduced ? 12 : 40)
  const pools = puddles(Math.max(8, Math.round((bounds.getSize(new THREE.Vector3()).x * bounds.getSize(new THREE.Vector3()).z) / (40 * scale * scale))), bounds, scale)
  const group = Object.assign(new THREE.Group(), { name: 'weather' })
  group.add(rain.mesh, snow.points, rings.mesh, pools.mesh)
  group.renderOrder = 3
  stage.scene.add(group)

  const span = bounds.getSize(new THREE.Vector3())
  const ground = bounds.min.y
  const box = new THREE.Vector3(Math.min(span.x, 24 * scale), 0, Math.min(span.z, 24 * scale))
  const originals = new WeakMap<THREE.MeshStandardMaterial, Original>()
  let wettable = new Set<THREE.MeshStandardMaterial>()
  const look = { now: CLEAR, target: CLEAR }
  const sky = { cloud: 0, fog: 0, flash: 0, gloom: 0 }
  const rainDay = new THREE.Color(0x7d8ea3)
  const rainNight = new THREE.Color(0xdce8ff)
  let time = 0
  let cover = 0
  let lying = false
  let nextFlash = 3
  let flashAt = -10
  let scanned = -10
  let stopTick: (() => void) | null = null

  const ray = new THREE.Ray()
  const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), -ground)
  const aim = new THREE.Vector3()
  const origin = new THREE.Vector3()
  const drift = new THREE.Vector2()
  const falling = [rain.uniforms, snow.uniforms, rings.uniforms]
  function place() {
    const { camera } = stage
    ray.origin.copy(camera.position)
    camera.getWorldDirection(ray.direction)
    if (box.x >= span.x && box.z >= span.z) bounds.getCenter(aim)
    else if (ray.intersectPlane(floor, aim)) aim.lerp(camera.position, 0.35).clamp(bounds.min, bounds.max)
    else bounds.getCenter(aim)
    const height = Math.min(Math.max(camera.position.y - ground, 4 * scale), 12 * scale)
    origin.set(aim.x - box.x / 2, ground, aim.z - box.z / 2)
    for (const uniforms of falling) {
      uniforms.uOrigin.value.copy(origin)
      uniforms.uSize.value.set(box.x, height, box.z)
      uniforms.uTime.value = time
    }
    rings.uniforms.uOrigin.value.y = ground + 0.015 * scale
  }

  const restore = (m: THREE.MeshStandardMaterial) => wetBy(m, 0)
  function wetBy(m: THREE.MeshStandardMaterial, wet: number) {
    const o = originals.get(m)
    if (!o) return
    m.roughness = o.roughness * (1 - 0.7 * wet)
    m.color.copy(o.color).multiplyScalar(1 - 0.38 * wet)
    m.envMapIntensity = o.env + 1.4 * wet
  }

  // Only materials still in the scene get wet; one that has left (land that was replaced) is let go. Painted parts
  // stay dry but for paving flagged `userData.ground`.
  function scan(snowing: boolean) {
    if (time - scanned < 2) return
    scanned = time
    const found = new Set<THREE.MeshStandardMaterial>()
    stage.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial) || o.material === pools.material) return
      const m = o.material
      if (snowing && m.type === 'MeshStandardMaterial' && (!m.transparent || m.userData.ground) && m.emissive.getHex() === 0 && !m.userData.sheltered) dust(m)
      if (!o.receiveShadow || o.castShadow || m.transparent || (m.vertexColors && !m.userData.ground)) return
      if (!originals.has(m)) originals.set(m, { roughness: m.roughness, color: m.color.clone(), env: m.envMapIntensity })
      found.add(m)
    })
    for (const m of wettable) if (!found.has(m)) restore(m)
    wettable = found
  }

  function wetten(wet: number) {
    for (const m of wettable) wetBy(m, wet)
    pools.mesh.visible = wet > 0.05
    pools.material.opacity = 0.5 * wet
  }

  function flash() {
    if (reduced || look.now.storm < 0.5) return 0
    if (time > nextFlash) {
      flashAt = time
      nextFlash = time + 7 + Math.random() * 13
    }
    const t = time - flashAt
    return look.now.storm * 0.9 * Math.max(Math.exp(-((t / 0.07) ** 2)), 0.55 * Math.exp(-(((t - 0.22) / 0.08) ** 2)))
  }

  function apply(dt: number) {
    time += dt
    look.now = approach(look.now, look.target, dt)
    const w = look.now
    const wind = windVector(w)
    drift.set(wind.x, wind.z).multiplyScalar(0.35 * scale)
    place()
    rain.mesh.visible = w.rain > 0.01
    const room = Math.min(1, (box.x * box.z * rain.uniforms.uSize.value.y) / (400 * scale ** 3))
    rain.uniforms.uDensity.value = w.rain * room
    const night = Number(stage.scene.userData.glow ?? 0)
    rain.uniforms.uOpacity.value = (0.4 + 0.35 * w.rain) * (1 + 0.3 * night)
    rain.uniforms.uColor.value.copy(rainDay).lerp(rainNight, night)
    rain.uniforms.uFall.value = 22 * scale
    rain.uniforms.uLength.value = (0.25 + 0.2 * w.rain) * scale
    rain.uniforms.uWidth.value = 0.009 * scale
    rain.uniforms.uWind.value.copy(drift)
    snow.points.visible = w.snow > 0.01
    snow.uniforms.uDensity.value = w.snow * Math.min(1, room * 1.5)
    snow.uniforms.uOpacity.value = 1
    snow.uniforms.uFall.value = 1.1 * scale
    const dpr = Math.min(window.devicePixelRatio, 2)
    snow.uniforms.uPoint.value = 210 * scale * dpr
    snow.uniforms.uLargest.value = FLAKE_PX * dpr
    snow.uniforms.uWind.value.copy(drift).multiplyScalar(0.6)
    rings.mesh.visible = w.rain > 0.05 && w.wet > 0.3
    rings.uniforms.uOpacity.value = 0.5 * Math.min(w.rain * 1.5, 1) * w.wet
    rings.uniforms.uRadius.value = 0.14 * scale
    scan(look.target.snow > 0.05 || lying)
    wetten(w.wet)
    cover = Math.min(DEEP, Math.max(0, cover + dt * (w.snow > 0.05 ? w.snow / 20 : lying ? 0 : -1 / 30)))
    stage.scene.userData.snow = cover
    stage.scene.userData.precip = Math.max(w.rain, w.snow)
    setWind(w.wind)
    const next = { cloud: w.cloud, fog: w.fog, flash: flash(), gloom: Math.max(w.storm, w.rain * 0.3) }
    if (
      Math.abs(next.cloud - sky.cloud) + Math.abs(next.fog - sky.fog) + Math.abs(next.flash - sky.flash) + Math.abs(next.gloom - sky.gloom) >
      0.002
    ) {
      Object.assign(sky, next)
      stage.setSky(sky)
    }
    if (settled(w, look.target) && !busy(w) && w.wet < 0.01 && cover === 0) {
      stopTick?.()
      stopTick = null
    }
  }

  return {
    set(conditions: Conditions) {
      look.target = lookFor(conditions)
      stopTick ??= stage.onTick(apply)
    },
    // Snow that fell earlier and has not thawed is already lying when the farm opens.
    lie(snow: boolean) {
      lying = snow
      if (snow) cover = DEEP
      stopTick ??= stage.onTick(apply)
    },
    get look() {
      return look.now
    },
    get sky() {
      return sky
    },
    dispose() {
      stopTick?.()
      stage.scene.remove(group)
      wettable.forEach(restore)
      stage.setSky({ cloud: 0, fog: 0, flash: 0, gloom: 0 })
      stage.scene.userData.precip = 0
      stage.scene.userData.snow = 0
      setWind()
      for (const o of [rain.mesh, snow.points, rings.mesh, pools.mesh]) {
        o.geometry.dispose()
        if (o.material instanceof THREE.Material) o.material.dispose()
      }
      pools.mesh.dispose()
    },
  }
}

export type Weather = ReturnType<typeof createWeather>
export type { Condition, Conditions } from './weatherModel'
export type { WeatherLook }
