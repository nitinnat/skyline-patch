import * as THREE from 'three'
import { type Moon, moonlight, opposite } from './moon'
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
const blend = (sun: SunPhase, day: number, dusk: number, night: number) =>
  color
    .setRGB(0, 0, 0)
    .add(part.setHex(day).multiplyScalar(sun.day))
    .add(part.setHex(dusk).multiplyScalar(sun.dusk))
    .add(part.setHex(night).multiplyScalar(sun.night))
    .getHex()
const mixColor = (sun: SunPhase, tone: LightTone, pick: (p: SkyTone) => number) =>
  blend(sun, pick(tone.day), pick(tone.dusk), pick(tone.night))

export interface Sky {
  cloud: number
  flash: number
  gloom?: number
}

const FLASH = new THREE.Color(0xdfe6ff)
const overcast = (hex: number, cloud: number, flash = 0, gloom = 0) => {
  const c = color.setHex(hex)
  const grey = c.r * 0.3 + c.g * 0.59 + c.b * 0.11
  return c
    .lerp(part.setRGB(grey * 0.9, grey * 0.92, grey * 0.97), cloud * 0.75)
    .multiplyScalar(1 - 0.45 * gloom)
    .lerp(FLASH, flash * 0.6)
    .getHex()
}

// A colour of the sky itself at this hour, from its day, dusk and night colours, under the same cloud as the light.
export const skyTint = (sun: SunPhase, [day, dusk, night]: [number, number, number], { cloud, flash, gloom = 0 }: Sky) =>
  overcast(blend(sun, day, dusk, night), cloud, flash, gloom)

// Where the sun's light comes from, never from lower than the light can fall.
export const sunward = (sun: SunPhase, tone: LightTone) => toward(sun.azimuth, Math.min(tone.noon, Math.max(sun.elevation, 14)))

// The moon's light comes from where it stands, but in the northern sky the view faces: one in the south is mirrored
// into the north, and it is never nearer due east or west than 20 degrees.
const MOON_SWING = 70
export const moonward = ({ azimuth }: Moon) => {
  const bearing = ((azimuth + 180) % 360) - 180
  const north = Math.sign(bearing) * (90 - Math.abs(90 - Math.abs(bearing)))
  return toward(THREE.MathUtils.clamp(north, -MOON_SWING, MOON_SWING), 50)
}

// On a solstice the sun's last hours turn gold: from the afternoon on, the lower the western sun stands the more of
// the day's light gives way to the evening's, with the sun itself a deeper gold, until it is gone.
const GOLD = 0xffa040
export const goldenEvening = ({ azimuth, elevation }: SunPhase, golden: number) =>
  azimuth > 180 ? golden * THREE.MathUtils.smoothstep(elevation, -6, 0) * (1 - THREE.MathUtils.smoothstep(elevation, 10, 32)) : 0
export const lengthened = (sun: SunPhase, evening: number): SunPhase => ({ ...sun, day: sun.day * (1 - 0.7 * evening), dusk: sun.dusk + 0.7 * evening * sun.day })

// How much of a full moon's night light, sun and sky, is left on a moonless night.
const DARK = { power: 0.35, hemi: 0.7 }

export function lightFor(
  sun: SunPhase,
  { cloud, flash, gloom = 0 }: Sky = { cloud: 0, flash: 0 },
  tone: LightTone = SUMMER_LIGHT,
  moon: Moon = opposite(sun),
  golden = 0,
): Light {
  const evening = goldenEvening(sun, golden)
  const hour = lengthened(sun, evening)
  const solar = sunward(sun, tone)
  const lunar = moonward(moon)
  const direction = solar.map((v, i) => v * (1 - sun.night) + lunar[i] * sun.night)
  const shed = moonlight(moon)
  const moonlit = (part: number) => 1 - sun.night * (1 - part) * (1 - shed)
  const length = Math.hypot(...direction)
  return {
    sky: overcast(mixColor(hour, tone, (p) => p.sky), cloud, flash, gloom),
    ground: overcast(mixColor(hour, tone, (p) => p.ground), cloud),
    sun: overcast(color.setHex(mixColor(hour, tone, (p) => p.sun)).lerp(part.setHex(GOLD), 0.5 * evening).getHex(), cloud),
    fog: overcast(mixColor(hour, tone, (p) => p.fog), Math.min(1, cloud * 1.3), flash, gloom),
    hemi: mix(hour, tone, (p) => p.hemi) * moonlit(DARK.hemi) * (1 - 0.15 * cloud) * (1 - 0.35 * gloom) + flash * 2.5,
    power: mix(hour, tone, (p) => p.power) * moonlit(DARK.power) * (1 - 0.75 * cloud * (1 - 0.5 * sun.night)) * (1 - 0.3 * gloom) + flash * 1.5,
    env: mix(hour, tone, (p) => p.env) * (1 - 0.35 * cloud),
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
