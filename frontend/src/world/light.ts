import * as THREE from 'three'
import type { SunPhase } from './sun'

interface Palette {
  sky: number
  ground: number
  sun: number
  fog: number
  hemi: number
  power: number
  env: number
}

const DAY: Palette = { sky: 0xe4f1ff, ground: 0xa08f6c, sun: 0xfff0d8, fog: 0xd7efff, hemi: 1, power: 2.5, env: 0.3 }
const DUSK: Palette = { sky: 0x7f7dd0, ground: 0x4a3640, sun: 0xff8f4f, fog: 0x5a4780, hemi: 0.75, power: 1.7, env: 0.12 }
const NIGHT: Palette = { sky: 0x5650a0, ground: 0x3a2a26, sun: 0xb4c4ff, fog: 0x231b38, hemi: 0.6, power: 0.85, env: 0.07 }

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

const mix = (sun: SunPhase, pick: (p: Palette) => number) =>
  pick(DAY) * sun.day + pick(DUSK) * sun.dusk + pick(NIGHT) * sun.night

const color = new THREE.Color()
const part = new THREE.Color()
const mixColor = (sun: SunPhase, pick: (p: Palette) => number) =>
  color
    .setRGB(0, 0, 0)
    .add(part.setHex(pick(DAY)).multiplyScalar(sun.day))
    .add(part.setHex(pick(DUSK)).multiplyScalar(sun.dusk))
    .add(part.setHex(pick(NIGHT)).multiplyScalar(sun.night))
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

export function lightFor(sun: SunPhase, { cloud, flash, gloom = 0 }: Sky = { cloud: 0, flash: 0 }): Light {
  const solar = toward(sun.azimuth, Math.min(50, Math.max(sun.elevation, 14)))
  const moon = toward((sun.azimuth + 180) % 360, 50)
  const direction = solar.map((v, i) => v * (1 - sun.night) + moon[i] * sun.night)
  const length = Math.hypot(...direction)
  return {
    sky: overcast(mixColor(sun, (p) => p.sky), cloud, flash, gloom),
    ground: overcast(mixColor(sun, (p) => p.ground), cloud),
    sun: overcast(mixColor(sun, (p) => p.sun), cloud),
    fog: overcast(mixColor(sun, (p) => p.fog), Math.min(1, cloud * 1.3), flash, gloom),
    hemi: mix(sun, (p) => p.hemi) * (1 - 0.15 * cloud) * (1 - 0.35 * gloom) + flash * 2.5,
    power: mix(sun, (p) => p.power) * (1 - 0.75 * cloud * (1 - 0.5 * sun.night)) * (1 - 0.3 * gloom) + flash * 1.5,
    env: mix(sun, (p) => p.env) * (1 - 0.35 * cloud),
    glow: Math.min(1, sun.dusk * 0.7 + sun.night + cloud * cloud * 0.2),
    direction: [direction[0] / length, direction[1] / length, direction[2] / length],
  }
}

export function createLightRig(scene: THREE.Scene) {
  const hemi = new THREE.HemisphereLight()
  const sun = new THREE.DirectionalLight()
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.03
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
  }
}
