import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FarmOut } from '../api/types'
import { sfx } from '../audio'
import { SHADOW_ONLY } from '../world/light'
import { reducedMotion } from '../world/motion'
import type { SunPhase } from '../world/sun'
import { type WeatherLook, windVector } from '../world/weatherModel'
import { authoredLiving } from './decorModels'
import { type Glow, LAMP } from './farmModels'
import type { PlannedDecoration } from './farmPlan'
import { FURNITURE_FOOTPRINTS, furnitureModel, isFurniture } from './furnitureModels'
import { owned, type Point } from './grid'
import { UNLIT } from './lamps'
import { yawOf } from './turns'
import { birdGeometry, CHIME, DIAL, FROG, isLiving, type LivingKey, livingModel } from './livingModels'
import { isSeasonal, seasonalModel } from './seasonalModels'

const HEARING = 14
export const RIM = { radius: 0.34, height: 0.776 }
export const FLIGHT = 1.8

// The living and seasonal decorations and the garden furniture, which this layer draws; everything else is a model of
// its own.
export const isAnimated = (key: string) => isLiving(key) || isSeasonal(key) || isFurniture(key)
export const animatedModel = (key: string) =>
  isSeasonal(key) ? seasonalModel(key) : isFurniture(key) ? furnitureModel(key) : (authoredLiving(key) ?? livingModel(key as LivingKey))

const STIR_REACH = 0.8
const FOOTPRINTS: Record<string, [number, number]> = { pond: [1.8, 1.8], hammock: [1.9, 0.7], ...FURNITURE_FOOTPRINTS }

const windiness = (mph: number) => THREE.MathUtils.clamp((mph - 6) / 19, 0, 1)
const nearby = (distance: number) => Math.max(0, 1 - distance / HEARING) ** 2

// Silent in calm air, fullest in a gale beside the hero, fading out over HEARING tiles.
export const chimeLevel = (windMph: number, distance: number) => windiness(windMph) * nearby(distance)
export const chimeGap = (windMph: number) => 9 - 7.4 * windiness(windMph)

// Where the gnomon's shadow falls on the dial, as a ground vector from its foot, and how dark it is: away from the
// sun, longer as it sinks, gone below the horizon and faint under cloud.
export function dialShadow({ azimuth, elevation }: Pick<SunPhase, 'azimuth' | 'elevation'>, cloud: number) {
  const a = THREE.MathUtils.degToRad(azimuth)
  const length = THREE.MathUtils.clamp(DIAL.gnomon / Math.tan(THREE.MathUtils.degToRad(Math.max(elevation, 1))), 0.03, DIAL.radius)
  return {
    x: -Math.sin(a) * length,
    z: Math.cos(a) * length,
    shade: THREE.MathUtils.smoothstep(elevation, 0, 8) * (1 - 0.75 * cloud),
  }
}

const trodden = (farm: FarmOut, { x, y }: Point) =>
  'py'.includes(farm.layout.rows[y]?.[x] ?? 't') ||
  owned(farm).some(({ decoration, item }) => item.walkable && decoration.x === x && decoration.y === y)

// An arch opens north to south unless more of the way runs east to west through it.
export function archTurn(farm: FarmOut, { x, y }: Point) {
  const across = [-1, 1].filter((dx) => trodden(farm, { x: x + dx, y })).length
  const along = [-1, 1].filter((dy) => trodden(farm, { x, y: y + dy })).length
  return across > along ? Math.PI / 2 : 0
}

// How a placed decoration faces: its own quarter turns, on top of the way an arch opens. A sundial's gnomon, and the
// sundial planter's, points north whatever its turn, as a real one must, so its shadow tells the time.
export function yawFor(farm: FarmOut, { key, tile, turns }: Pick<PlannedDecoration, 'key' | 'tile' | 'turns'>) {
  if (key === 'sundial' || key === 'sundial_planter') return 0
  return (key === 'trellis_arch' ? archTurn(farm, tile) : 0) + yawOf(turns)
}

export interface Visit {
  perch: THREE.Vector3
  facing: number
  from: THREE.Vector3
  to: THREE.Vector3
  stay: number
  dips: number[]
}

export interface Pose {
  position: THREE.Vector3
  heading: number
  pitch: number
  flap: number
  done: boolean
}

const arc = (from: THREE.Vector3, to: THREE.Vector3, s: number) => {
  const lift = new THREE.Vector3().lerpVectors(from, to, 0.5).setY(Math.max(from.y, to.y) + 0.8)
  return new THREE.Vector3()
    .copy(from)
    .multiplyScalar((1 - s) ** 2)
    .addScaledVector(lift, 2 * s * (1 - s))
    .addScaledVector(to, s * s)
}
const headingOf = (from: THREE.Vector3, to: THREE.Vector3) => Math.atan2(to.x - from.x, to.z - from.z)

// A visit's timeline: fly in, sit on the rim dipping to drink now and then, fly off. Without motion the bird only sits.
export function birdPose(visit: Visit, t: number, still: boolean): Pose {
  const { perch, facing, from, to, stay } = visit
  const sitting = { position: perch.clone(), heading: facing, pitch: 0, flap: 0, done: false }
  if (still) return { ...sitting, done: t >= stay }
  if (t < FLIGHT) {
    const s = 1 - (1 - t / FLIGHT) ** 2
    const gliding = t > FLIGHT - 0.3
    return {
      position: arc(from, perch, s),
      heading: headingOf(from, perch),
      pitch: 0,
      flap: gliding ? 0.5 : 0.35 + 0.85 * Math.sin(t * 24),
      done: false,
    }
  }
  const sat = t - FLIGHT
  if (sat < stay) {
    const dip = visit.dips.find((at) => sat >= at && sat < at + 0.5)
    return { ...sitting, pitch: dip === undefined ? 0 : 0.85 * Math.sin((Math.PI * (sat - dip)) / 0.5) }
  }
  const s = Math.min(1, (sat - stay) / FLIGHT) ** 2
  return {
    position: arc(perch, to, s),
    heading: headingOf(perch, to),
    pitch: -0.2 * (1 - s),
    flap: 0.35 + 0.85 * Math.sin(t * 26),
    done: sat - stay >= FLIGHT,
  }
}

export function visitTo(bath: THREE.Vector3, random: () => number): Visit {
  const side = random() < 0.5 ? -1 : 1
  const a = (side > 0 ? 0 : Math.PI) + (random() - 0.5) * 0.8
  const perch = new THREE.Vector3(bath.x + Math.cos(a) * RIM.radius, RIM.height, bath.z + Math.sin(a) * RIM.radius)
  const away = (turn: number, reach: number) =>
    new THREE.Vector3(perch.x + Math.cos(turn) * reach, perch.y + 3.5, perch.z + Math.sin(turn) * reach)
  const stay = 5 + random() * 5
  return {
    perch,
    facing: headingOf(perch, bath.clone().setY(perch.y)),
    from: away(a + (random() - 0.5) * 1.5, 6),
    to: away(a + Math.PI * (random() - 0.5), 7),
    stay,
    dips: [0.8 + random(), stay * 0.5 + random(), stay - 1.4].filter((at, i, all) => i === 0 || at > all[i - 1] + 0.8),
  }
}

type Bird = { mode: 'away'; wait: number } | { mode: 'visiting'; visit: Visit; t: number; still: boolean }

export interface World {
  hero: THREE.Vector3
  look: WeatherLook
  sun: SunPhase | undefined
  glow: number
}

const LIVING_VERTEX_HEAD = `
attribute float aRough;
attribute vec4 aMove;
varying float vRough;
uniform float uTime, uSway, uSwing, uCroak, uFlap, uShade, uStir, uFlame;
uniform vec2 uWind, uShadow, uStirAt;
vec3 livingTilt(vec3 o, float a) {
  vec2 n = vec2(-uWind.y, uWind.x);
  float u = dot(o.xz, uWind);
  float w = dot(o.xz, n);
  float c = cos(a);
  float s = sin(a);
  vec2 xz = uWind * (u * c - o.y * s) + n * w;
  return vec3(xz.x, u * s + o.y * c, xz.y);
}`

const LIVING_VERTEX = `
vec3 transformed = vec3(position);
vRough = aRough;
{
  float code = aMove.w;
  vec3 pivot = aMove.xyz;
  vec3 o = position - pivot;
  float phase = pivot.x * 3.1 + pivot.z * 2.3 + pivot.y * 5.7;
  float flutter = 0.6 * sin(uTime * 3.3 + phase) + 0.4 * sin(uTime * 5.1 + phase * 1.7);
  float swing = 0.65 + 0.35 * sin(uTime * 2.4 + phase) + 0.2 * sin(uTime * 6.3 + phase * 2.0);
  if (code > 0.5 && code < 1.5) transformed = pivot + livingTilt(o, uSway * flutter);
  else if (code > 1.5 && code < 2.5) transformed = pivot + livingTilt(o, uSwing * swing);
  else if (code > 2.5 && code < 3.5) transformed = pivot + livingTilt(o, -uSway * (0.9 + 0.5 * sin(uTime * 1.7 + phase)));
  else if (code > 3.5 && code < 4.5) {
    float reach = length(uShadow);
    vec2 ahead = reach > 0.0001 ? uShadow / reach : vec2(0.0, 1.0);
    transformed.xz = pivot.xz + vec2(ahead.y, -ahead.x) * o.x + uShadow * o.z;
    vColor.rgb *= 1.0 - 0.55 * uShade;
  }
  else if (code > 4.5 && code < 5.5) transformed = pivot + o * (1.0 + uCroak);
  else if (code > 5.5 && code < 6.5) {
    float a = sign(o.x) * uFlap;
    transformed = pivot + vec3(o.x * cos(a) - o.y * sin(a), o.x * sin(a) + o.y * cos(a), o.z);
  }
  else if (code > 6.5 && code < 7.5) {
    vec2 away = pivot.xz - uStirAt;
    float d = length(away);
    float lift = uStir * (1.0 - smoothstep(0.15, ${STIR_REACH.toFixed(2)}, d));
    float h = fract(sin(phase) * 43758.5453);
    vec2 out2 = (d > 0.0001 ? away / d : vec2(cos(phase), sin(phase))) * lift * (0.3 + 0.5 * h);
    transformed = pivot + livingTilt(o, lift * (1.5 + 2.5 * h) * sin(uTime * (3.0 + 4.0 * h) + phase));
    transformed += vec3(out2.x, lift * (0.3 + 0.6 * h) * (0.75 + 0.25 * sin(uTime * 5.0 + phase)), out2.y);
  }
  else if (code > 7.5 && code < 8.5) {
    float lick = 0.82 + 0.18 * sin(uTime * 9.0 + phase) + 0.1 * sin(uTime * 23.0 + phase * 3.0);
    float lean = 0.05 * sin(uTime * 4.0 + phase) * o.y;
    transformed = pivot + vec3(o.x * uFlame + lean, o.y * uFlame * lick, o.z * uFlame + lean * 0.6);
  }
  else if (code > 8.5) {
    float a = (0.025 + uSwing * 0.6) * sin(uTime * 1.3 + phase);
    transformed = pivot + vec3(o.x, o.y * cos(a) - o.z * sin(a), o.y * sin(a) + o.z * cos(a));
  }
}`

// Stands a decoration up on screen: each vertex keeps its depth, but the foot's sideways offset scales with that depth
// as it would in a flat projection, so a tall post off to the side no longer leans out towards the screen's edge.
const UPRIGHT = `#include <project_vertex>
{
  vec4 foot = modelViewMatrix * vec4(aFoot, 1.0);
  mvPosition.x += foot.x * (mvPosition.z / foot.z - 1.0);
  gl_Position = projectionMatrix * mvPosition;
}`

function standUp(shader: THREE.WebGLProgramParametersWithUniforms) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aFoot;')
    .replace('#include <project_vertex>', UPRIGHT)
}

function upright<T extends THREE.Material>(material: T) {
  material.onBeforeCompile = standUp
  material.customProgramCacheKey = () => 'living-upright'
  return material
}

const WATER_NORMAL = `#include <normal_fragment_maps>
{
  vec2 p = vWaterXZ;
  vec2 g = uRipple * (
    vec2(0.8, 0.3) * cos(dot(p, vec2(0.8, 0.3)) * 9.0 + uTime * 1.6) * 0.5 +
    vec2(-0.4, 0.9) * cos(dot(p, vec2(-0.4, 0.9)) * 14.0 + uTime * 2.1) * 0.35 +
    vec2(0.6, -0.7) * cos(dot(p, vec2(0.6, -0.7)) * 23.0 - uTime * 2.7) * 0.2);
  float rings = 0.0;
  if (uRain > 0.01) {
    vec2 cell = floor(p / 0.3);
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
      vec2 c = cell + vec2(float(i), float(j));
      vec2 h = fract(sin(vec2(dot(c, vec2(127.1, 311.7)), dot(c, vec2(269.5, 183.3)))) * 43758.5453);
      float cycle = uTime * 0.9 + h.x;
      float life = fract(cycle);
      if (fract(h.y * 7.31 + floor(cycle) * 0.618) > uRain) continue;
      vec2 d = p - (c + 0.2 + 0.6 * fract(h * 3.7 + floor(cycle) * 0.31)) * 0.3;
      float r = length(d);
      float ring = exp(-pow((r - life * 0.15) / 0.01, 2.0)) * (1.0 - life);
      g += d / max(r, 0.0001) * ring * 0.5;
      rings += ring;
    }
  }
  normal = normalize((viewMatrix * vec4(normalize(vec3(-g.x, 1.0, -g.y)), 0.0)).xyz);
  diffuseColor.rgb += rings * 0.06;
}`

function livingMaterial(uniforms: Record<string, THREE.IUniform>, emissive = 0x000000) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${LIVING_VERTEX_HEAD}`)
      .replace('#include <begin_vertex>', LIVING_VERTEX)
    standUp(shader)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vRough;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vRough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= diffuseColor.rgb;')
  }
  material.customProgramCacheKey = () => 'living'
  return material
}

function waterMaterial(uniforms: Record<string, THREE.IUniform>) {
  const material = new THREE.MeshStandardMaterial({ color: 0x3f6b66, roughness: 0.1, metalness: 0.3, envMapIntensity: 2.2 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWaterXZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;')
    standUp(shader)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWaterXZ;\nuniform float uTime, uRipple, uRain;')
      .replace('#include <normal_fragment_maps>', WATER_NORMAL)
  }
  material.customProgramCacheKey = () => 'living-water'
  return material
}

// A copy of a model's layer moved into place, its pivots and foot with it.
function placed(geometry: THREE.BufferGeometry, matrix: THREE.Matrix4) {
  const copy = geometry.clone().applyMatrix4(matrix)
  const point = new THREE.Vector3()
  for (const name of ['aMove', 'aFoot']) {
    const attribute = copy.getAttribute(name)
    if (!attribute) continue
    for (let i = 0; i < attribute.count; i++) {
      point.set(attribute.getX(i), attribute.getY(i), attribute.getZ(i)).applyMatrix4(matrix)
      attribute.setXYZ(i, point.x, point.y, point.z)
    }
  }
  return copy
}

// A switched-off lamp's glass, drawn with the stone and wood in its smoky colour.
function darkened(glass: THREE.BufferGeometry) {
  const { count } = glass.getAttribute('position')
  const color = new THREE.Color(UNLIT).toArray()
  glass.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: count * 3 }, (_, i) => color[i % 3]), 3))
  return glass
}

const LAYERS = ['solid', 'detail', 'shadow', 'water', 'glass', 'ember', 'pool'] as const

// The six living decorations, the twelve seasonal ones and the garden furniture. Every placement of every kind is merged
// into one mesh per layer (stone and wood, the small details, a simplified silhouette that alone casts their shadow,
// water, lamp glass, a fire, the pools of light), so they cost a handful of draw calls however many are placed. Their
// motion runs in the shaders off a few shared uniforms; only the visiting bird is moved here.
export class LivingDecorations {
  readonly group = new THREE.Group()
  // Bath rims a bird can stand on, for anything else that wants to land birds there.
  perches: THREE.Vector3[] = []
  readonly uniforms = {
    uTime: { value: 0 },
    uSway: { value: 0 },
    uSwing: { value: 0 },
    uCroak: { value: 0 },
    uFlap: { value: 0 },
    uShade: { value: 0 },
    uWind: { value: new THREE.Vector2(1, 0) },
    uShadow: { value: new THREE.Vector2() },
    uRipple: { value: 0 },
    uRain: { value: 0 },
    uStir: { value: 0 },
    uStirAt: { value: new THREE.Vector2() },
    uFlame: { value: 0 },
  }
  private readonly solid = livingMaterial(this.uniforms)
  private readonly ember = livingMaterial(this.uniforms, 0xffffff)
  private readonly water = waterMaterial(this.uniforms)
  private readonly glass: THREE.MeshStandardMaterial
  private readonly pool = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  private readonly hidden = new THREE.MeshBasicMaterial()
  // Draws the simplified silhouette into the shadow map only; on screen it leaves no colour and no depth.
  private readonly shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
  private readonly box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)
  private readonly bird = new THREE.Mesh(birdGeometry(), this.solid)
  private meshes: THREE.Mesh[] = []
  private proxies: THREE.Object3D[] = []
  private key = ''
  private baths: THREE.Vector3[] = []
  private chimes: { at: THREE.Vector3; wait: number }[] = []
  private frogs: THREE.Vector3[] = []
  private piles: THREE.Vector3[] = []
  private stirring = false
  private readonly heroWas = new THREE.Vector3()
  private braziers: { at: THREE.Vector3; wait: number }[] = []
  private croakWait = 3
  private croakT = Infinity
  private visitor: Bird = { mode: 'away', wait: 9 }

  constructor(
    glow: Glow,
    private readonly random: () => number = Math.random,
  ) {
    this.glass = upright(glow.material(...LAMP))
    this.bird.castShadow = true
    this.bird.visible = false
    this.bird.rotation.order = 'YXZ'
    this.group.add(this.bird)
  }

  // Draws the living decorations among `decorations` and returns a hidden box over each, for taps to pick.
  set(decorations: PlannedDecoration[], farm: FarmOut) {
    const yaws = decorations.map((planned) => yawFor(farm, planned))
    const key = JSON.stringify([decorations.map(({ id, key, x, z, lit }) => [id, key, x, z, lit]), yaws])
    if (key === this.key) return this.proxies
    this.key = key
    this.clear()
    const lists = { solid: [], detail: [], shadow: [], water: [], glass: [], ember: [], pool: [] } as Record<(typeof LAYERS)[number], THREE.BufferGeometry[]>
    const matrix = new THREE.Matrix4()
    decorations.forEach(({ id, key: item, x, z, tile, lit }, i) => {
      const model = animatedModel(item)
      matrix.makeRotationY(yaws[i]).setPosition(x, 0, z)
      for (const layer of LAYERS) {
        const geometry = model[layer]
        if (!geometry || (!lit && layer === 'pool')) continue
        const moved = placed(geometry, matrix)
        if (!lit && layer === 'glass') lists.solid.push(darkened(moved))
        else lists[layer].push(moved)
      }
      const proxy = new THREE.Mesh(this.box, this.hidden)
      proxy.visible = false
      proxy.position.set(x, 0, z)
      proxy.rotation.y = yaws[i]
      const [w, d] = FOOTPRINTS[item] ?? [0.7, 0.7]
      proxy.scale.set(w, model.height, d)
      proxy.userData.tile = tile
      proxy.userData.decorationId = id
      this.proxies.push(proxy)
      const at = new THREE.Vector3(x, 0, z)
      if (item === 'bird_bath') this.baths.push(at)
      if (item === 'wind_chime') this.chimes.push({ at: at.clone().add(new THREE.Vector3(CHIME.x, CHIME.y - 0.4, 0)), wait: this.random() * 4 })
      if (item === 'pond') this.frogs.push(at.clone().add(new THREE.Vector3(FROG.x, 0, FROG.z)))
      if (item === 'leaf_pile') this.piles.push(at)
      if (item === 'brazier') this.braziers.push({ at: at.clone().setY(0.7), wait: this.random() * 3 })
    })
    for (const layer of LAYERS) {
      if (!lists[layer].length) continue
      const mesh = new THREE.Mesh(mergeGeometries(lists[layer]), this.materials[layer])
      lists[layer].forEach((geometry) => geometry.dispose())
      mesh.castShadow = layer === 'shadow'
      mesh.receiveShadow = layer !== 'pool' && layer !== 'shadow'
      mesh.name = `living-${layer}`
      if (layer === 'shadow') mesh.layers.set(SHADOW_ONLY)
      this.meshes.push(mesh)
    }
    this.perches = this.baths.map((bath) => bath.clone().setY(RIM.height))
    if (this.visitor.mode === 'visiting') this.visitor = { mode: 'away', wait: 4 }
    for (const object of [...this.meshes, ...this.proxies]) this.group.add(object)
    return this.proxies
  }

  private get materials() {
    return { solid: this.solid, detail: this.solid, shadow: this.shadowOnly, water: this.water, glass: this.glass, ember: this.ember, pool: this.pool }
  }

  // One living decoration on its own, to show before it is placed. It shares the built model and these materials, so
  // it owns nothing to dispose.
  preview(key: string) {
    const model = animatedModel(key)
    const group = new THREE.Group()
    for (const layer of LAYERS) {
      const geometry = model[layer]
      if (!geometry || layer === 'pool') continue
      const mesh = new THREE.Mesh(geometry, this.materials[layer])
      mesh.castShadow = layer === 'shadow'
      group.add(mesh)
    }
    return group
  }

  tick(dt: number, { hero, look, sun, glow }: World) {
    const still = reducedMotion()
    const u = this.uniforms
    const wind = windiness(look.wind)
    if (!still) u.uTime.value += dt
    u.uSway.value = still ? 0 : 0.05 + 0.22 * wind
    u.uSwing.value = still ? 0 : 0.04 + 0.26 * wind
    u.uRipple.value = still ? 0.1 : 0.1 + 0.15 * wind
    u.uRain.value = look.rain
    const blow = windVector(look)
    if (Math.hypot(blow.x, blow.z) > 0) u.uWind.value.set(blow.x, blow.z).normalize()
    if (sun) {
      const shadow = dialShadow(sun, look.cloud)
      u.uShadow.value.set(shadow.x, shadow.z)
      u.uShade.value = shadow.shade
    }
    this.pool.opacity = glow
    const pool = this.meshes.find(({ material }) => material === this.pool)
    if (pool) pool.visible = glow > 0.02
    u.uFlame.value = 0.45 + 0.55 * glow
    this.ember.emissiveIntensity = 0.35 + 1.15 * glow
    this.stir(dt, hero, still)
    this.crackle(dt, hero, glow)
    this.chime(dt, hero, look.wind)
    this.croak(dt, hero, sun?.phase === 'dusk', still)
    this.visit(dt, still, glow < 0.3 && look.rain < 0.1 && look.snow < 0.1)
  }

  private chime(dt: number, hero: THREE.Vector3, mph: number) {
    for (const chime of this.chimes) {
      chime.wait -= dt
      if (chime.wait > 0) continue
      chime.wait = chimeGap(mph) * (0.6 + this.random() * 0.8)
      const gain = chimeLevel(mph, chime.at.distanceTo(hero))
      if (gain > 0.01) sfx.play('chime', { gain, pan: THREE.MathUtils.clamp((chime.at.x - hero.x) / 6, -0.8, 0.8) })
    }
  }

  // Walking through a leaf pile lifts the leaves around the hero; they drift back down once he has passed.
  private stir(dt: number, hero: THREE.Vector3, still: boolean) {
    const u = this.uniforms
    const step = hero.distanceTo(this.heroWas)
    this.heroWas.copy(hero)
    const walking = step > dt * 0.3 && step < 1
    const inside = walking && !still && this.piles.some((pile) => Math.hypot(pile.x - hero.x, pile.z - hero.z) < STIR_REACH * 0.7)
    if (inside) {
      if (!this.stirring && u.uStir.value < 0.4) sfx.play('rustle', { gain: 0.8 })
      u.uStirAt.value.set(hero.x, hero.z)
      u.uStir.value = Math.min(1, u.uStir.value + dt * 5)
    } else u.uStir.value = Math.max(0, u.uStir.value - dt * 0.7)
    this.stirring = inside
  }

  // A brazier crackles softly now and then once the evening comes, heard only nearby.
  private crackle(dt: number, hero: THREE.Vector3, glow: number) {
    for (const brazier of this.braziers) {
      brazier.wait -= dt
      if (brazier.wait > 0) continue
      brazier.wait = 1.5 + this.random() * 3.5
      const gain = 0.7 * THREE.MathUtils.smoothstep(glow, 0.3, 0.8) * nearby(brazier.at.distanceTo(hero) * 1.6)
      if (gain > 0.01) sfx.play('crackle', { gain, pan: THREE.MathUtils.clamp((brazier.at.x - hero.x) / 6, -0.8, 0.8) })
    }
  }

  private croak(dt: number, hero: THREE.Vector3, dusk: boolean, still: boolean) {
    this.croakT += dt
    const puff = (t: number, width: number) => (t > 0 && t < width ? Math.sin((Math.PI * t) / width) : 0)
    this.uniforms.uCroak.value = still ? 0 : 0.9 * Math.max(puff(this.croakT, 0.14), puff(this.croakT - 0.24, 0.2))
    if (!dusk || !this.frogs.length) return
    this.croakWait -= dt
    if (this.croakWait > 0) return
    this.croakWait = 4 + this.random() * 8
    const frog = this.frogs.reduce((best, at) => (at.distanceTo(hero) < best.distanceTo(hero) ? at : best))
    const gain = nearby(frog.distanceTo(hero))
    this.croakT = 0
    if (gain > 0.01) sfx.play('croak', { gain, pan: THREE.MathUtils.clamp((frog.x - hero.x) / 6, -0.8, 0.8) })
  }

  private visit(dt: number, still: boolean, fair: boolean) {
    const visitor = this.visitor
    if (visitor.mode === 'away') {
      this.bird.visible = false
      this.uniforms.uFlap.value = 0
      visitor.wait -= dt
      if (visitor.wait > 0 || !fair || !this.baths.length) return
      const bath = this.baths[Math.floor(this.random() * this.baths.length)]
      this.visitor = { mode: 'visiting', visit: visitTo(bath, this.random), t: 0, still }
      return
    }
    visitor.t += dt
    const pose = birdPose(visitor.visit, visitor.t, visitor.still)
    if (pose.done) {
      this.visitor = { mode: 'away', wait: 10 + this.random() * 25 }
      this.bird.visible = false
      return
    }
    this.bird.visible = true
    this.bird.position.copy(pose.position)
    this.bird.rotation.set(pose.pitch, pose.heading, 0)
    this.uniforms.uFlap.value = pose.flap
  }

  private clear() {
    for (const object of [...this.meshes, ...this.proxies]) this.group.remove(object)
    this.meshes.forEach((mesh) => mesh.geometry.dispose())
    this.meshes = []
    this.proxies = []
    this.baths = []
    this.chimes = []
    this.frogs = []
    this.piles = []
    this.braziers = []
  }

  dispose() {
    this.clear()
    this.group.removeFromParent()
    for (const resource of [this.solid, this.ember, this.water, this.pool, this.shadowOnly, this.hidden, this.box]) resource.dispose()
  }
}
