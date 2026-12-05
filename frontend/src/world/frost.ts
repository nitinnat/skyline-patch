import type * as THREE from 'three'
import type { Weather } from '../api/types'
import { clock } from './motion'

// Frost on the ground as a material tweak rather than meshes: a patchy pale rime on whatever faces the sky, and tiny
// glints on a world-space grid that wink as the camera moves and the clock runs. Two shared amounts drive every frosted
// material, so the scene sets them once a frame.

const rime = { value: 0 }
const glint = { value: 0 }

export function setFrost(cover: number, sparkle: number) {
  rime.value = cover
  glint.value = sparkle
}

export const frostForecast = (weather: Weather | null) => weather !== null && weather.temp_min_f <= 32

const VERTEX = `#include <project_vertex>
vec4 frostWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
frostWorld = instanceMatrix * frostWorld;
#endif
vFrostAt = (modelMatrix * frostWorld).xyz;`

const COMMON = `#include <common>
uniform float uRime;
uniform float uGlint;
uniform float uFrostTime;
varying vec3 vFrostAt;
float frostHash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}
float frostNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(frostHash(i), frostHash(i + vec2(1.0, 0.0)), f.x), mix(frostHash(i + vec2(0.0, 1.0)), frostHash(i + 1.0), f.x), f.y);
}`

const RIME = `#include <normal_fragment_maps>
float frostLie = smoothstep(0.25, 0.85, inverseTransformDirection(normal, viewMatrix).y);
float frostPatch = frostNoise(vFrostAt.xz * 0.8) * 0.6 + frostNoise(vFrostAt.xz * 3.1) * 0.4;
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.83, 0.89, 0.96), uRime * frostLie * smoothstep(0.2, 0.75, frostPatch) * 0.7);`

const GLINT = `#include <emissivemap_fragment>
vec2 glintGrid = vFrostAt.xz * 7.0;
vec2 glintCell = floor(glintGrid);
float glintSeed = frostHash(glintCell);
vec2 glintOffset = fract(glintGrid) - 0.5 - (vec2(frostHash(glintCell + 1.7), frostHash(glintCell + 3.1)) - 0.5) * 0.6;
vec3 glintEye = normalize(cameraPosition - vFrostAt);
float glintFacing = pow(max(0.0, sin(dot(glintEye, vec3(glintSeed * 91.0, 23.0, glintSeed * 57.0)) + uFrostTime * (0.6 + glintSeed) + glintSeed * 40.0)), 24.0);
float glint = step(0.62, glintSeed) * smoothstep(0.16, 0.02, length(glintOffset)) * glintFacing;
totalEmissiveRadiance += vec3(0.8, 0.9, 1.0) * uGlint * frostLie * smoothstep(0.3, 0.6, frostPatch) * glint * 3.0;`

export function frosted<M extends THREE.MeshStandardMaterial>(material: M) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.uniforms.uRime = rime
    shader.uniforms.uGlint = glint
    shader.uniforms.uFrostTime = clock
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFrostAt;')
      .replace('#include <project_vertex>', VERTEX)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', COMMON)
      .replace('#include <normal_fragment_maps>', RIME)
      .replace('#include <emissivemap_fragment>', GLINT)
  }
  material.customProgramCacheKey = () => `${key.call(material)}-frost`
  return material
}
