import * as THREE from 'three'

const SHEEN = new THREE.Color(0xe6f4f1)
// The most snow the weather lays on the farm, as `world/weather.ts` sets it in the scene's `userData.snow`.
const DEEPEST = 0.65

// Greenhouse glass, faintly green-blue: nearly clear where it faces the eye and silvering towards grazing, where it
// mirrors the sky, with soft diagonal glints, and the warm damp air inside misting it a little above the knee wall at
// `foot`. It is `clear` face on. Snow lying in the scene drifts over the roof's panes, lit as the glass is, while the
// upright walls shed it and stay clear.
export function greenhouseGlass(foot: number, clear: number) {
  const snow = { value: 0 }
  const glass = new THREE.MeshStandardMaterial({
    color: 0xbfe3da,
    transparent: true,
    opacity: clear,
    roughness: 0.04,
    metalness: 0.1,
    envMapIntensity: 1.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  })
  glass.onBeforeRender = (_renderer, scene) => {
    snow.value = Number(scene.userData.snow ?? 0) / DEEPEST
  }
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.uFoot = { value: foot }
    shader.uniforms.uSheen = { value: SHEEN }
    shader.uniforms.uSnow = snow
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlassAt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGlassAt = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlassAt;\nuniform float uFoot;\nuniform vec3 uSheen;\nuniform float uSnow;')
      .replace(
        '#include <opaque_fragment>',
        `float grazing = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
float mist = 0.22 * (1.0 - smoothstep(uFoot, uFoot + 0.6, vGlassAt.y));
float glare = 0.16 * smoothstep(0.82, 0.97, sin((vGlassAt.x + vGlassAt.y * 0.8 + vGlassAt.z * 0.5) * 2.1));
vec3 sheen = uSheen * min(1.0, 0.15 + 3.0 * dot(outgoingLight, vec3(0.333)));
outgoingLight = mix(outgoingLight, sheen, clamp(grazing * 0.7 + mist + glare * 2.0, 0.0, 1.0));
diffuseColor.a = clamp(diffuseColor.a + grazing * 0.5 + mist + glare, 0.0, 0.8);
float facing = abs(normalize(cross(dFdx(vGlassAt), dFdy(vGlassAt))).y);
float drift = uSnow * smoothstep(0.45, 0.75, facing) * (0.8 + 0.2 * sin(vGlassAt.x * 5.0 + sin(vGlassAt.z * 7.0) * 2.0));
vec3 snowLit = vec3(0.93, 0.95, 1.0) * totalDiffuse / max(material.diffuseColor, vec3(0.05));
outgoingLight = mix(outgoingLight, snowLit, drift);
diffuseColor.a = mix(diffuseColor.a, 0.96, drift);
#include <opaque_fragment>`,
      )
  }
  glass.customProgramCacheKey = () => 'greenhouse-glass'
  return glass
}
