import * as THREE from 'three'

export interface DrawCount {
  calls: number
  triangles: number
}

// What `renderer.info.render` would report for one frame of `scene` seen from `camera`: the shadow pass of every
// shadow-casting directional light, then the main pass, following WebGLRenderer's visibility, frustum culling,
// material groups, draw ranges, instancing and two-pass transparent double-sided materials. A shadow camera with layers
// of its own beyond the first draws those, as WebGLShadowMap does. Render hooks are not run,
// so anything a hook hides at draw time (butterflies at night, fireflies by day) is counted as drawn.
export function countDraws(scene: THREE.Scene, camera: THREE.Camera): DrawCount {
  const count = { calls: 0, triangles: 0 }
  scene.updateMatrixWorld()
  camera.updateMatrixWorld()
  const frustum = new THREE.Frustum()

  const draw = (object: THREE.Mesh | THREE.Line | THREE.Points, material: THREE.Material, group: THREE.GeometryGroup | null) => {
    const { geometry } = object
    const index = geometry.index
    let start = geometry.drawRange.start
    let end = geometry.drawRange.start + geometry.drawRange.count
    if (group) {
      start = Math.max(start, group.start)
      end = Math.min(end, group.start + group.count)
    }
    end = Math.min(end, index ? index.count : geometry.attributes.position.count)
    const elements = end - Math.max(start, 0)
    const instances = object instanceof THREE.InstancedMesh ? object.count : 1
    if (elements < 0 || instances === 0) return
    const passes = material.transparent && material.side === THREE.DoubleSide && !material.forceSinglePass ? 2 : 1
    count.calls += passes
    if (object instanceof THREE.Mesh) count.triangles += passes * instances * (elements / 3)
  }

  const drawn = ({ material, geometry }: THREE.Mesh | THREE.Line | THREE.Points) =>
    Array.isArray(material)
      ? geometry.groups.flatMap((group) => {
          const chosen = material[group.materialIndex ?? 0]
          return chosen?.visible ? [[chosen, group] as const] : []
        })
      : material.visible
        ? [[material, null] as const]
        : []

  const pass = (from: THREE.Camera, shadow: boolean, layers: THREE.Layers) => {
    frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(from.projectionMatrix, from.matrixWorldInverse))
    const visit = (object: THREE.Object3D) => {
      if (!object.visible) return
      const drawable = object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points
      if (drawable && object.layers.test(layers) && (!shadow || object.castShadow)) {
        if (!object.frustumCulled || frustum.intersectsObject(object))
          for (const [material, group] of drawn(object)) draw(object, material, group)
      }
      object.children.forEach(visit)
    }
    visit(scene)
  }

  const suns: THREE.DirectionalLight[] = []
  const gather = (object: THREE.Object3D) => {
    if (!object.visible) return
    if (object instanceof THREE.DirectionalLight && object.castShadow && object.layers.test(camera.layers)) suns.push(object)
    object.children.forEach(gather)
  }
  gather(scene)
  for (const sun of suns) {
    sun.shadow.updateMatrices(sun)
    const own = (sun.shadow.camera.layers.mask & ~1) !== 0
    pass(sun.shadow.camera, true, own ? sun.shadow.camera.layers : camera.layers)
  }
  pass(camera, false, camera.layers)
  return count
}
