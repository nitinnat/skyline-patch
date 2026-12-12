import * as THREE from 'three'
import { vi } from 'vitest'
import type { Stage } from '../world/stage'
import { createWeather } from '../world/weather'

// How much snow `mesh` is drawn with in `scene`: its material compiled and readied for the draw as the renderer would.
export function snowOn(mesh: THREE.Mesh, scene: THREE.Scene) {
  const [material] = [mesh.material].flat()
  const shader = Object.assign(Object.create(null), {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  })
  const renderer = Object.create(THREE.WebGLRenderer.prototype)
  material.onBeforeCompile(shader, renderer)
  material.onBeforeRender(renderer, scene, new THREE.PerspectiveCamera(), mesh.geometry, mesh, new THREE.Group())
  return (shader.uniforms.uSnowCover?.value ?? 0) * (shader.uniforms.uSnowDepth?.value ?? 1)
}

// A stage that draws nothing, whose ticks `run` steps through by hand.
export function fakeStage() {
  const tickers = new Set<(dt: number) => void>()
  const stage: Stage = {
    scene: new THREE.Scene(),
    camera: new THREE.PerspectiveCamera(35, 1, 0.05, 400),
    frame() {},
    pick: () => null,
    onTick(tick) {
      tickers.add(tick)
      return () => void tickers.delete(tick)
    },
    invalidate() {},
    setSky: vi.fn(),
    pause() {},
    drawn: () => ({ calls: 0, triangles: 0 }),
    snapshot: () => document.createElement('canvas'),
    dispose() {},
  }
  stage.camera.position.set(10, 12, 24)
  stage.camera.lookAt(10, 0, 10)
  const run = (seconds: number) => {
    for (let t = 0; t < seconds; t += 0.05) for (const tick of [...tickers]) tick(0.05)
  }
  return { stage, tickers, run }
}

// A farm scene holding `parts`, with deep snow lying on it.
export function snowedOn(...parts: THREE.Object3D[]) {
  const { stage, run } = fakeStage()
  stage.scene.add(...parts)
  const weather = createWeather(stage, new THREE.Box3(new THREE.Vector3(-10, 0, -10), new THREE.Vector3(10, 5, 10)))
  weather.lie(true)
  run(1)
  return { scene: stage.scene, weather }
}

// The meshes of the plants under `root`, drawn in their plant finishes.
export function leavesOf(root: THREE.Object3D) {
  const found: THREE.Mesh[] = []
  root.traverse((part) => part instanceof THREE.Mesh && !Array.isArray(part.material) && part.material.userData.finish && found.push(part))
  return found
}
