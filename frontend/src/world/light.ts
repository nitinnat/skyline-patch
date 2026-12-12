import * as THREE from 'three'
import { type LightTone, type SkyTone, SUMMER_LIGHT } from './palette'
import type { SunPhase } from './sun'

export interface Light {
  sky: number
  ground: number
  sun: number
  fog: number
  hemi: number
  power: number
  env: number
  glow: number
  direction: [number, number, number]
}

const RAD = Math.PI / 180

const toward = (azimuth: number, elevation: number): [number, number, number] => [
  Math.sin(azimuth * RAD) * Math.cos(elevation * RAD),
  Math.sin(elevation * RAD),
  -Math.cos(azimuth * RAD) * Math.cos(elevation * RAD),
]

const mix = (sun: SunPhase, tone: LightTone, pick: (p: SkyTone) => number) =>
  pick(tone.day) * sun.day + pick(tone.dusk) * sun.dusk + pick(tone.night) * sun.night

const color = new THREE.Color()
const part = new THREE.Color()
const mixColor = (sun: SunPhase, tone: LightTone, pick: (p: SkyTone) => number) =>
  color
    .setRGB(0, 0, 0)
    .add(part.setHex(pick(tone.day)).multiplyScalar(sun.day))
    .add(part.setHex(pick(tone.dusk)).multiplyScalar(sun.dusk))
    .add(part.setHex(pick(tone.night)).multiplyScalar(sun.night))
    .getHex()

export interface Sky {
  cloud: number
  flash: number
  gloom?: number
}

const FLASH = new THREE.Color(0xdfe6ff)
const overcast = (hex: number, cloud: number, flash = 0, gloom = 0) => {
  const c = new THREE.Color(hex)
  const grey = c.r * 0.3 + c.g * 0.59 + c.b * 0.11
  return c
    .lerp(new THREE.Color(grey * 0.9, grey * 0.92, grey * 0.97), cloud * 0.75)
    .multiplyScalar(1 - 0.45 * gloom)
    .lerp(FLASH, flash * 0.6)
    .getHex()
}

export function lightFor(
  sun: SunPhase,
  { cloud, flash, gloom = 0 }: Sky = { cloud: 0, flash: 0 },
  tone: LightTone = SUMMER_LIGHT,
): Light {
  const solar = toward(sun.azimuth, Math.min(tone.noon, Math.max(sun.elevation, 14)))
  const moon = toward((sun.azimuth + 180) % 360, 50)
  const direction = solar.map((v, i) => v * (1 - sun.night) + moon[i] * sun.night)
  const length = Math.hypot(...direction)
  return {
    sky: overcast(mixColor(sun, tone, (p) => p.sky), cloud, flash, gloom),
    ground: overcast(mixColor(sun, tone, (p) => p.ground), cloud),
    sun: overcast(mixColor(sun, tone, (p) => p.sun), cloud),
    fog: overcast(mixColor(sun, tone, (p) => p.fog), Math.min(1, cloud * 1.3), flash, gloom),
    hemi: mix(sun, tone, (p) => p.hemi) * (1 - 0.15 * cloud) * (1 - 0.35 * gloom) + flash * 2.5,
    power: mix(sun, tone, (p) => p.power) * (1 - 0.75 * cloud * (1 - 0.5 * sun.night)) * (1 - 0.3 * gloom) + flash * 1.5,
    env: mix(sun, tone, (p) => p.env) * (1 - 0.35 * cloud),
    glow: Math.min(1, sun.dusk * tone.dusky + sun.night + cloud * cloud * 0.2),
    direction: [direction[0] / length, direction[1] / length, direction[2] / length],
  }
}

// A layer only the sun's shadow camera draws: cheap stand-ins that cast a model's shadow in its place.
export const SHADOW_ONLY = 1

export function createLightRig(scene: THREE.Scene) {
  const hemi = new THREE.HemisphereLight()
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
  sun.shadow.camera.layers.enable(SHADOW_ONLY)
  scene.add(hemi, sun, sun.target)
  let reach = 10
  return {
    hemi,
    sun,
    fit(center: THREE.Vector3, radius: number) {
      reach = radius
      sun.target.position.copy(center)
      Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.5, far: radius * 5 })
      sun.shadow.camera.updateProjectionMatrix()
    },
    apply(light: Light) {
      scene.userData.glow = light.glow
      hemi.color.setHex(light.sky)
      hemi.groundColor.setHex(light.ground)
      hemi.intensity = light.hemi
      sun.color.setHex(light.sun)
      sun.intensity = light.power
      sun.position.set(...light.direction).multiplyScalar(reach * 2.5).add(sun.target.position)
      scene.environmentIntensity = light.env
      if (scene.fog) scene.fog.color.setHex(light.fog)
    },
    dispose() {
      hemi.dispose()
      sun.dispose()
    },
  }
}
