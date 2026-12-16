import * as THREE from 'three'
import { goldenEvening, lengthened, lightFor, moonward, skyTint, sunward } from './light'
import { type Moon, opposite, risen } from './moon'
import { NO_OCCASION, type Occasion } from './occasion'
import { type LightTone, SUMMER_LIGHT } from './palette'
import type { SunPhase } from './sun'

// The sky as the farm's camera has it: the view looks north and down and never turns, so the sky is the band across
// the top of the screen above where the ground runs out. It is drawn in that band's own coordinates, `x` across and `y`
// up from the horizon to about 1 at the top of the band, by one shader with no textures: a gradient from the fog's
// colour at the horizon to a deeper colour overhead, far hills rising out of the haze, the sun or the moon, stars and
// clouds.

export interface SkyWeather {
  cloud: number
  fog: number
  flash: number
  gloom: number
}

export const CALM: SkyWeather = { cloud: 0, fog: 0, flash: 0, gloom: 0 }

// The sun or the moon in the band: `x` from -1 at its west end to 1 at its east, `y` from the horizon to 1 at the top of
// the open sky, and how brightly it shows.
export interface Disc {
  x: number
  y: number
  shine: number
}

export interface SkyLook {
  horizon: number
  zenith: number
  cloudTint: number
  glowTint: number
  cloud: number
  stars: number
  mist: number
  warmth: number
  sun: Disc
  moon: Disc
  // How far round from new the moon is, which draws its lit part.
  phase: number
  // Meteors a minute across the band: only on a shower's peak night, in the dark, under clear sky.
  meteors: number
}

const ZENITH: [number, number, number] = [0x4f9be6, 0x35327a, 0x0b0e2c]
const CLOUDS: [number, number, number] = [0xffffff, 0xffb894, 0x3a3f66]

// The band shows the northern sky, so a light from the north half of it shows where it stands, east to the right, and
// one from behind the view does not show: its shadows fall away up the screen.
const disc = ([x, , z]: number[], y: number, shine: number): Disc => ({
  x: Math.atan2(x, -z) / (Math.PI / 2),
  y,
  shine: shine * THREE.MathUtils.smoothstep(-z / Math.hypot(x, z), 0, 0.3),
})

// How high in the band a disc stands for its elevation, in degrees.
const height = (elevation: number) => 0.15 + THREE.MathUtils.clamp(elevation, -6, 35) / 50

// How starry the sky must be for meteors to show: a clear night well after dusk.
const STARRY = 0.5

// The sky for this sun, moon and weather under a season's light. Its horizon is the fog's own colour, so far ground under
// the haze melts into it.
export function skyFor(
  sun: SunPhase,
  { cloud, fog, flash, gloom }: SkyWeather,
  tone: LightTone = SUMMER_LIGHT,
  moon: Moon = opposite(sun),
  { golden, meteors }: Occasion = NO_OCCASION,
): SkyLook {
  const light = lightFor(sun, { cloud, flash, gloom }, tone, moon, golden)
  const clear = (1 - cloud) * (1 - fog)
  const stars = sun.night ** 2 * clear ** 2
  const evening = goldenEvening(sun, golden)
  const hour = lengthened(sun, evening)
  return {
    horizon: light.fog,
    zenith: skyTint(hour, ZENITH, { cloud, flash, gloom }),
    cloudTint: skyTint(hour, CLOUDS, { cloud: cloud * 0.8, flash, gloom }),
    glowTint: light.sun,
    cloud,
    stars,
    mist: fog,
    warmth: Math.max(sun.dusk, 0.8 * evening) * (1 - cloud),
    sun: disc(sunward(sun, tone), height(sun.elevation), (1 - sun.night) * (1 - 0.85 * cloud) * (1 - fog)),
    moon: disc(moonward(moon), height(moon.elevation), sun.night * risen(moon) * (1 - 0.8 * cloud) * (1 - fog)),
    phase: moon.phase,
    meteors: stars > STARRY ? 2 * Math.sqrt(meteors) : 0,
  }
}

// The height of the band's `y` 0 to 1 in clip space, where the screen is 2 high.
const SPAN = 0.36
// How far each way along the ground's far edge the haze over it reaches, in tiles.
const REACH = 400
// How much of the open sky's half width the sun and the moon travel, which keeps them clear of its ends.
const SPREAD = 0.72
// The radii of the moon and the sun, and how far below the open sky's top a disc's centre may rise.
export const MOON_SIZE = 0.1
export const SUN_SIZE = 0.115
const HEADROOM = 0.13
// How much open sky a disc needs, up and across, to show at all and to show whole: a gap little wider than the disc
// would make it read as one more button.
const ROOM: [number, number] = [0.12, 0.22]
const WIDE: [number, number] = [0.45, 0.6]

// The part of the band nothing covers, in the band's units: its west and east ends, its top and its bottom, which is
// below the horizon when the opening reaches down to it.
export interface OpenSky {
  west: number
  east: number
  top: number
  bottom: number
}

// Where a disc stands in the open sky, wholly inside it and above the horizon, and how brightly: none where the open
// sky has no room for it.
export function place({ x, y, shine }: Disc, { west, east, top, bottom }: OpenSky, into: THREE.Vector3) {
  const half = (east - west) / 2
  const low = Math.max(0, bottom + SUN_SIZE)
  const high = top - HEADROOM - low
  const reach = Math.min(half * SPREAD, half - SUN_SIZE)
  const room = THREE.MathUtils.smoothstep(high, ...ROOM) * THREE.MathUtils.smoothstep(half, ...WIDE)
  return into.set((west + east) / 2 + x * reach, low + y * high, shine * room)
}

// One mesh for an outdoor scene: a triangle over the whole screen at the far plane, and a strip lying on the last
// `uDepth` tiles of ground before its north edge at `uEdge`, which thickens to the horizon's colour as the ground ends.
const BACKDROP = `
attribute float ground;
uniform float uEdge;
uniform float uDepth;
varying vec2 vSky;
varying float vWide;
varying float vPan;
varying float vHaze;
varying float vGround;
void main() {
  vec4 edge = projectionMatrix * viewMatrix * vec4(cameraPosition.x, 0.0, uEdge, 1.0);
  float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
  vec4 at = ground > 0.5
    ? projectionMatrix * viewMatrix * vec4(cameraPosition.x + position.x * ${REACH}.0, 0.02, uEdge + position.z * uDepth, 1.0)
    : vec4(position.xy, 1.0, 1.0);
  vHaze = 1.0 - position.z;
  vGround = ground;
  vSky = vec2(at.x / at.w * aspect, at.y / at.w - edge.y / edge.w) / ${SPAN};
  vWide = aspect / ${SPAN};
  vPan = cameraPosition.x * 0.012;
  gl_Position = at;
}`

// The top of the windows' sky, in the band's units.
const GLASS_TOP = 0.94

// The windows of a room `uRoom` wide and deep show the band above the hills as one sky: it runs along the west wall,
// the north wall and the east wall in turn, so the sun or the moon stands in the one window that faces it.
const GLASS = `
uniform vec2 uRoom;
varying vec2 vSky;
varying float vWide;
varying float vPan;
varying float vHaze;
varying float vGround;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 facing = mat3(modelMatrix) * normal;
  float along = facing.z > 0.5 ? world.x : facing.x > 0.0 ? -world.z : uRoom.x + world.z;
  vSky = vec2((along - 0.5 * uRoom.x) * 1.1, 0.14 + uv.y * 0.8);
  vWide = 0.55 * (uRoom.x + uRoom.y) / ${SPREAD};
  vPan = 0.0;
  vHaze = 0.0;
  vGround = 0.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAGMENT = `
uniform vec3 uHorizon;
uniform vec3 uZenith;
uniform vec3 uCloudTint;
uniform vec3 uGlowTint;
uniform vec3 uSun;
uniform vec3 uMoon;
uniform float uMoonPhase;
uniform float uCloud;
uniform float uStars;
uniform float uMist;
uniform float uWarmth;
uniform float uDrift;
uniform float uTime;
uniform vec4 uStreak;
uniform vec2 uStreakAt;
varying vec2 vSky;
varying float vWide;
varying float vPan;
varying float vHaze;
varying float vGround;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}
float billows(vec2 p) {
  float sum = 0.0;
  float weight = 0.5;
  for (int k = 0; k < 4; k++) {
    sum += weight * noise(p);
    p = p * 2.03 + 17.0;
    weight *= 0.5;
  }
  return sum / 0.9375;
}
vec3 hill(vec3 behind, float top, float depth, float y, float soft) {
  vec3 land = mix(uHorizon, uHorizon * vec3(0.42, 0.52, 0.58), depth * smoothstep(0.0, top, y));
  return mix(behind, land, smoothstep(top + soft, top - soft, y));
}

void main() {
  float y = max(vSky.y, 0.0);
  float soft = fwidth(vSky.y) * 1.5;
  vec3 color = mix(uHorizon, uZenith, 1.0 - exp(-1.7 * y));
  float sunSide = 0.5 + 0.5 * clamp(uSun.x / (vWide * ${SPREAD}), -1.0, 1.0) * vSky.x / vWide;
  color += uGlowTint * uWarmth * sunSide * 2.6 * y * exp(-4.5 * y);

  vec2 grid = vSky * 24.0;
  vec2 cell = floor(grid);
  float chosen = hash(cell);
  vec2 star = cell + 0.2 + 0.6 * vec2(hash(cell + 3.1), hash(cell + 7.7));
  float size = 0.05 + 0.07 * hash(cell + 1.3);
  float twinkle = 0.72 + 0.28 * sin(uTime * (0.5 + 1.6 * hash(cell + 5.5)) + 40.0 * chosen);
  color += step(0.8, chosen) * smoothstep(size, size * 0.25, distance(grid, star)) * (0.4 + 3.0 * (chosen - 0.8)) * twinkle * uStars * smoothstep(0.08, 0.35, y);

  // A meteor: a short bright trail whose head runs from uStreak.xy along uStreak.zw, brightest at the head.
  vec2 head = uStreak.xy + uStreak.zw * uStreakAt.x;
  vec2 tail = uStreak.xy + uStreak.zw * max(0.0, uStreakAt.x - 0.4);
  vec2 run = head - tail;
  float along = clamp(dot(vSky - tail, run) / max(dot(run, run), 1e-6), 0.0, 1.0);
  float off = distance(vSky, tail + run * along);
  color += vec3(1.0, 0.96, 0.86) * uStreakAt.y * along * along * (smoothstep(0.005 + soft, 0.0, off) + 0.4 * exp(-off * off * 6000.0)) * smoothstep(0.08, 0.3, y);

  // The moon lit from the sun's side: from new, its light sweeps across from the west, the band's left, to full and on.
  float moonFar = distance(vSky, uMoon.xy);
  vec2 face = (vSky - uMoon.xy) / ${MOON_SIZE};
  float turned = 6.2831853 * uMoonPhase;
  float sunlit = dot(vec3(face, sqrt(max(0.0, 1.0 - dot(face, face)))), vec3(-sin(turned), 0.0, -cos(turned)));
  float bright = smoothstep(-0.06, 0.06, sunlit);
  vec3 moon = vec3(0.9, 0.93, 1.0) * (1.25 - 0.3 * noise((vSky - uMoon.xy) * 22.0 + 4.0));
  color += vec3(0.5, 0.6, 0.9) * uMoon.z * 0.18 * (0.5 - 0.5 * cos(turned)) * exp(-moonFar * moonFar * 20.0);
  color = mix(color, moon, smoothstep(${MOON_SIZE} + soft, ${MOON_SIZE} - soft, moonFar) * uMoon.z * mix(0.07, 1.0, bright));

  float sunFar = distance(vSky, uSun.xy);
  color += uGlowTint * uSun.z * 0.5 * exp(-sunFar * sunFar * 7.0) * smoothstep(0.0, 0.15, y);
  color = mix(color, mix(uGlowTint, vec3(1.0), 0.55) * 1.7, smoothstep(${SUN_SIZE} + soft, ${SUN_SIZE} - soft, sunFar) * uSun.z);

  float billow = billows(vec2(vSky.x * 0.42 - uDrift, vSky.y * 1.5) * 1.9);
  float edge = mix(0.68, 0.14, uCloud);
  float cloud = smoothstep(edge, edge + 0.2, billow) * smoothstep(0.0, 0.22, y);
  vec3 lit = mix(uCloudTint, uHorizon, 0.6 * uCloud) * (0.84 + 0.16 * smoothstep(edge, edge + 0.45, billow));
  color = mix(color, lit, cloud * 0.94);

  float ridge = vSky.x + vPan;
  color = hill(color, 0.1 + 0.08 * noise(vec2(ridge * 0.6, 3.0)) + 0.025 * noise(vec2(ridge * 2.3, 9.0)), 0.3, y, soft);
  color = hill(color, 0.03 + 0.045 * noise(vec2(ridge * 1.2 + 40.0, 5.0)) + 0.012 * noise(vec2(ridge * 9.0, 1.0)), 0.55, y, soft);
  color = mix(color, uHorizon, 0.92 * uMist);

  gl_FragColor = vGround < 0.5 ? vec4(color, 1.0) : vec4(uHorizon, smoothstep(0.0, 1.0, vHaze));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

// How fast the clouds cross the band in still air, and how much faster for each foot a second the wind blows east.
const DRIFT = 0.004
const BLOWN = 0.0006

export function createSky(tone: LightTone) {
  const uniforms = {
    uHorizon: { value: new THREE.Color() },
    uZenith: { value: new THREE.Color() },
    uCloudTint: { value: new THREE.Color() },
    uGlowTint: { value: new THREE.Color() },
    uSun: { value: new THREE.Vector3() },
    uMoon: { value: new THREE.Vector3() },
    uMoonPhase: { value: 0.5 },
    uCloud: { value: 0 },
    uStars: { value: 0 },
    uMist: { value: 0 },
    uWarmth: { value: 0 },
    uDrift: { value: 0 },
    uTime: { value: 0 },
    uStreak: { value: new THREE.Vector4() },
    uStreakAt: { value: new THREE.Vector2() },
    uEdge: { value: 0 },
    uDepth: { value: 1 },
    uRoom: { value: new THREE.Vector2(1, 1) },
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0, -1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1], 3))
  geometry.setAttribute('ground', new THREE.Float32BufferAttribute([0, 0, 0, 1, 1, 1, 1], 1))
  geometry.setIndex([0, 1, 2, 3, 6, 5, 3, 5, 4])
  const backdrop = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({ uniforms, vertexShader: BACKDROP, fragmentShader: FRAGMENT, transparent: true, depthWrite: false }),
  )
  backdrop.name = 'sky'
  backdrop.frustumCulled = false
  backdrop.renderOrder = -1
  const glass = new THREE.ShaderMaterial({ uniforms, vertexShader: GLASS, fragmentShader: FRAGMENT })
  const shown: SkyWeather = { cloud: -1, fog: 0, flash: 0, gloom: 0 }
  let lit: SunPhase | undefined
  const moved = ({ cloud, fog, flash, gloom }: SkyWeather) =>
    cloud !== shown.cloud || fog !== shown.fog || flash !== shown.flash || gloom !== shown.gloom

  let shownLook: SkyLook | undefined
  const show = (look: SkyLook) => {
    shownLook = look
    uniforms.uHorizon.value.setHex(look.horizon)
    uniforms.uZenith.value.setHex(look.zenith)
    uniforms.uCloudTint.value.setHex(look.cloudTint)
    uniforms.uGlowTint.value.setHex(look.glowTint)
    uniforms.uCloud.value = look.cloud
    uniforms.uStars.value = look.stars
    uniforms.uMist.value = look.mist
    uniforms.uWarmth.value = look.warmth
    uniforms.uMoonPhase.value = look.phase
  }
  // The opening at the top of the screen nothing covers, in clip space, and the open sky in the band that leaves.
  const uncovered = { west: -1, east: 1, bottom: -1 }
  const open: OpenSky = { west: -1, east: 1, top: 1, bottom: -1 }
  const stand = () => {
    if (!shownLook) return
    place(shownLook.sun, open, uniforms.uSun.value)
    place(shownLook.moon, open, uniforms.uMoon.value)
  }
  // A meteor crosses a stretch of the open sky in under a second, at random about `meteors` times a minute.
  const streak = { wait: 0, left: 0, span: 1 }
  const meteor = (dt: number) => {
    const at = uniforms.uStreakAt.value
    if (streak.left > 0) {
      streak.left = Math.max(0, streak.left - dt)
      const run = 1 - streak.left / streak.span
      at.set(run, 1.6 * Math.sin(Math.PI * run))
      return
    }
    at.set(0, 0)
    const rate = shownLook?.meteors ?? 0
    streak.wait -= dt
    if (!rate || streak.wait > 0) return
    streak.wait = (-60 * Math.log(1 - Math.random())) / rate
    streak.span = streak.left = 0.5 + 0.4 * Math.random()
    const fall = THREE.MathUtils.degToRad(8 + 22 * Math.random())
    const length = (0.3 + 0.25 * Math.random()) * (Math.random() < 0.5 ? -1 : 1)
    const low = Math.max(0.25, open.bottom)
    uniforms.uStreak.value.set(
      THREE.MathUtils.lerp(open.west, open.east, 0.15 + 0.7 * Math.random()),
      THREE.MathUtils.lerp(low, open.top, 0.7 + 0.25 * Math.random()),
      Math.cos(fall) * length,
      -Math.sin(fall) * Math.abs(length),
    )
  }
  const ground = new THREE.Vector3()
  const frame = (camera: THREE.Camera) => {
    const wide = camera.projectionMatrix.elements[5] / camera.projectionMatrix.elements[0] / SPAN
    const horizon = ground.set(camera.position.x, 0, uniforms.uEdge.value).project(camera).y
    open.west = uncovered.west * wide
    open.east = uncovered.east * wide
    open.top = (1 - horizon) / SPAN
    open.bottom = (uncovered.bottom - horizon) / SPAN
    stand()
  }
  backdrop.onBeforeRender = (_renderer, _scene, camera) => frame(camera)

  return {
    backdrop,
    glass,
    // The band moves with the camera that draws it, so the backdrop places the discs afresh for each draw.
    frame,
    // Where the ground ends to the north, and how many tiles before it the haze begins.
    horizon(edge: number, depth: number) {
      uniforms.uEdge.value = edge
      uniforms.uDepth.value = depth
    },
    // The gap the HUD leaves at the top of a screen `width` by `height`, in pixels. The sun and the moon keep to it.
    gap({ left, right, bottom }: { left: number; right: number; bottom: number }, width: number, height: number) {
      uncovered.west = -1 + (2 * left) / Math.max(width, 1)
      uncovered.east = -1 + (2 * right) / Math.max(width, 1)
      uncovered.bottom = 1 - (2 * bottom) / Math.max(height, 1)
    },
    // The size of the room whose windows the glass is in, all of whose sky is open.
    room(width: number, depth: number) {
      uniforms.uRoom.value.set(width, depth)
      const half = (0.55 * (width + depth)) / SPREAD
      Object.assign(open, { west: -half, east: half, top: GLASS_TOP, bottom: -1 })
      stand()
    },
    // The sky is drawn afresh only when the sun or the weather has moved. `wind` is how fast the air blows east.
    tick(dt: number, sun: SunPhase | undefined, weather: SkyWeather, wind: number, still: boolean, moon?: Moon, occasion?: Occasion) {
      if (sun && (sun !== lit || moved(weather))) {
        lit = sun
        Object.assign(shown, weather)
        show(skyFor(sun, weather, tone, moon, occasion))
        stand()
      }
      if (still) return
      uniforms.uDrift.value += dt * (DRIFT + BLOWN * wind)
      uniforms.uTime.value += dt
      meteor(dt)
    },
    dispose() {
      geometry.dispose()
      backdrop.material.dispose()
      glass.dispose()
    },
  }
}

export type SkyBackdrop = ReturnType<typeof createSky>
