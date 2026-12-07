import * as THREE from 'three'

const SHEEN = new THREE.Color(0xe6f4f1)

// Greenhouse glass, faintly green-blue: nearly clear where it faces the eye and silvering towards grazing, where it
// mirrors the sky, with soft diagonal glints, and the warm damp air inside misting it a little above the knee wall at
// `foot`. It is `clear` face on.
export function greenhouseGlass(foot: number, clear: number) {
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
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.uFoot = { value: foot }
    shader.uniforms.uSheen = { value: SHEEN }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlassAt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGlassAt = (modelMatrix * vec4(transformed, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlassAt;\nuniform float uFoot;\nuniform vec3 uSheen;')
      .replace(
        '#include <opaque_fragment>',
        `float grazing = pow(1.0 - abs(dot(normalize(vViewPosition), normal)), 3.0);
float mist = 0.22 * (1.0 - smoothstep(uFoot, uFoot + 0.6, vGlassAt.y));
float glare = 0.16 * smoothstep(0.82, 0.97, sin((vGlassAt.x + vGlassAt.y * 0.8 + vGlassAt.z * 0.5) * 2.1));
vec3 sheen = uSheen * min(1.0, 0.15 + 3.0 * dot(outgoingLight, vec3(0.333)));
outgoingLight = mix(outgoingLight, sheen, clamp(grazing * 0.7 + mist + glare * 2.0, 0.0, 1.0));
diffuseColor.a = clamp(diffuseColor.a + grazing * 0.5 + mist + glare, 0.0, 0.8);
#include <opaque_fragment>`,
      )
  }
  glass.customProgramCacheKey = () => 'greenhouse-glass'
  return glass
}
