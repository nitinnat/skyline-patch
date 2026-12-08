import { Box3, BufferAttribute, BufferGeometry, DynamicDrawUsage, Matrix3, Matrix4, Mesh, Sphere, Vector3, type Euler, type Material, type Object3D } from 'three'
import type { Creature } from './flock'
import { acquireVisitor, poseVisitor, type VisitorAsset, type VisitorModel, VISITOR_MODELS } from './visitorModels'
import { VISITORS } from './visitors'

// All insect membranes share a material. Bake their posed vertices into one transparent draw.
function insectWings(group: Object3D) {
  const geometry = new BufferGeometry()
  const bounds = new Box3()
  const sphere = new Sphere()
  geometry.boundingSphere = sphere
  const attributes = ['position', 'normal', 'color'] as const
  const transform = new Matrix4()
  const inverse = new Matrix4()
  const normal = new Matrix3()
  const point = new Vector3()
  let batch: Mesh<BufferGeometry, Material> | undefined
  let vertices = 0
  let indices = 0

  const reserve = (name: typeof attributes[number] | 'index', count: number) => {
    const current = name === 'index' ? geometry.index : geometry.getAttribute(name)
    if (current && current.count >= count) return current
    const size = Math.max(count, (current?.count ?? 0) * 2)
    const data = name === 'index' ? new Uint32Array(size) : new Float32Array(size * 3)
    if (current) {
      data.set(current.array)
      geometry.dispose()
    }
    const attribute = new BufferAttribute(data, name === 'index' ? 1 : 3).setUsage(DynamicDrawUsage)
    if (name === 'index') geometry.setIndex(attribute)
    else geometry.setAttribute(name, attribute)
    return attribute
  }

  return {
    reset() {
      vertices = indices = 0
      bounds.makeEmpty()
      if (batch) batch.visible = false
    },
    draw(wing: Mesh<BufferGeometry, Material>) {
      const source = wing.geometry
      const index = source.index
      if (!index) return
      if (!batch) {
        const material = wing.material.clone()
        material.forceSinglePass = true
        batch = new Mesh(geometry, material)
        batch.name = 'insect wings'
        batch.frustumCulled = false
        group.add(batch)
      }
      wing.visible = false
      wing.updateWorldMatrix(true, false)
      transform.multiplyMatrices(inverse.copy(group.matrixWorld).invert(), wing.matrixWorld)
      normal.getNormalMatrix(transform)
      const count = source.getAttribute('position').count
      for (const name of attributes) {
        const from = source.getAttribute(name)
        const to = reserve(name, vertices + count)
        for (let i = 0; i < count; i++) {
          point.fromBufferAttribute(from, i)
          if (name === 'position') bounds.expandByPoint(point.applyMatrix4(transform))
          if (name === 'normal') point.applyNormalMatrix(normal)
          to.setXYZ(vertices + i, point.x, point.y, point.z)
        }
        to.needsUpdate = true
      }
      const out = reserve('index', indices + index.count)
      for (let i = 0; i < index.count; i++) out.setX(indices + i, vertices + index.getX(i))
      out.needsUpdate = true
      indices += index.count
      vertices += count
      geometry.setDrawRange(0, indices)
      bounds.getBoundingSphere(sphere)
      batch.visible = true
    },
    dispose() {
      batch?.removeFromParent()
      batch?.material.dispose()
      geometry.dispose()
    },
  }
}

export function loadVisitorFlock(group: Object3D) {
  const models = new Map<Creature, { key: string; model: VisitorModel; membranes: Mesh<BufferGeometry, Material>[] }>()
  const assets = new Map<string, VisitorAsset>()
  const membranes = insectWings(group)
  let disposed = false
  const leases = VISITOR_MODELS.map((key) => {
    const lease = acquireVisitor(key)
    void lease.ready.then((asset) => {
      if (asset && !disposed) assets.set(key, asset)
    })
    return lease
  })

  return {
    hide() {
      for (const { model } of models.values()) model.body.visible = false
      membranes.reset()
    },
    draw(creature: Creature, rotation: Euler, scale: number, rise: number) {
      const visitor = VISITORS[creature.visitor]
      const asset = assets.get(visitor.key)
      if (!asset) return false
      let slot = models.get(creature)
      if (slot?.key !== visitor.key) {
        slot?.model.body.removeFromParent()
        const model = asset.create()
        const { body, wings } = model
        const wingMeshes: Mesh<BufferGeometry, Material>[] = []
        slot = { key: visitor.key, model, membranes: wingMeshes }
        models.set(creature, slot)
        body.name = visitor.key
        if (visitor.body === 'bee') {
          for (const wing of wings) wing.traverse((part) => {
            if (part instanceof Mesh && !Array.isArray(part.material) && part.material.name === 'Wing membrane') wingMeshes.push(part)
          })
        }
        if (visitor.body === 'bird') {
          body.traverse((part) => {
            if (part instanceof Mesh && !wings.some((wing) => wing.getObjectById(part.id))) part.castShadow = true
          })
        }
        group.add(body)
      }
      const { body, wings } = slot.model
      body.visible = true
      body.position.set(creature.x, creature.y + rise, creature.z)
      body.rotation.copy(rotation)
      body.scale.setScalar(scale)
      poseVisitor(wings, visitor.body, creature.flap, creature.spread)
      for (const wing of slot.membranes) membranes.draw(wing)
      return true
    },
    dispose() {
      disposed = true
      membranes.dispose()
      for (const { model } of models.values()) model.body.removeFromParent()
      for (const lease of leases) lease.release()
      models.clear()
      assets.clear()
    },
  }
}
