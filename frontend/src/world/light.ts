import * as THREE from 'three'
import type { SunPhase } from './sun'

interface Palette {
  sky: number
  ground: number
  sun: number
  fog: number
  hemi: number
  power: number
}

const DAY: Palette = { sky: 0xe4f1ff, ground: 0xa08f6c, sun: 0xfff0d8, fog: 0xd7efff, hemi: 1, power: 2.5 }
const DUSK: Palette = { sky: 0x8f86d0, ground: 0x4a3a5a, sun: 0xff9a5a, fog: 0x6a5288, hemi: 0.9, power: 2 }
const NIGHT: Palette = { sky: 0x4a5a96, ground: 0x1c1d33, sun: 0xa8bcff, fog: 0x1f2444, hemi: 0.55, power: 0.7 }

export interface Light {
  sky: number
  ground: number
  sun: number
  fog: number
  hemi: number
  power: number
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

export function lightFor(sun: SunPhase): Light {
  const solar = toward(sun.azimuth, Math.min(50, Math.max(sun.elevation, 14)))
  const moon = toward((sun.azimuth + 180) % 360, 50)
  const direction = solar.map((v, i) => v * (1 - sun.night) + moon[i] * sun.night)
  const length = Math.hypot(...direction)
  return {
    sky: mixColor(sun, (p) => p.sky),
    ground: mixColor(sun, (p) => p.ground),
    sun: mixColor(sun, (p) => p.sun),
    fog: mixColor(sun, (p) => p.fog),
    hemi: mix(sun, (p) => p.hemi),
    power: mix(sun, (p) => p.power),
    glow: Math.min(1, sun.dusk * 0.7 + sun.night),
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
      hemi.color.setHex(light.sky)
      hemi.groundColor.setHex(light.ground)
      hemi.intensity = light.hemi
      sun.color.setHex(light.sun)
      sun.intensity = light.power
      sun.position.set(...light.direction).multiplyScalar(reach * 2.5).add(sun.target.position)
      if (scene.fog) scene.fog.color.setHex(light.fog)
    },
  }
}
