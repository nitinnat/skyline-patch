import { Mesh, type Euler, type Object3D } from 'three'
import type { Creature } from './flock'
import { acquireVisitor, poseVisitor, type VisitorAsset, type VisitorModel, VISITOR_MODELS } from './visitorModels'
import { VISITORS } from './visitors'

export function loadVisitorFlock(group: Object3D) {
  const models = new Map<Creature, { key: string; model: VisitorModel }>()
  const assets = new Map<string, VisitorAsset>()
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
    },
    draw(creature: Creature, rotation: Euler, scale: number, rise: number) {
      const visitor = VISITORS[creature.visitor]
      const asset = assets.get(visitor.key)
      if (!asset) return false
      const slot = models.get(creature)
      const model = slot?.key === visitor.key ? slot.model : asset.create()
      const { body, wings } = model
      if (slot?.model !== model) {
        slot?.model.body.removeFromParent()
        models.set(creature, { key: visitor.key, model })
        body.name = visitor.key
        if (visitor.body === 'bird') {
          body.traverse((part) => {
            if (part instanceof Mesh && !wings.some((wing) => wing.getObjectById(part.id))) part.castShadow = true
          })
        }
        group.add(body)
      }
      body.visible = true
      body.position.set(creature.x, creature.y + rise, creature.z)
      body.rotation.copy(rotation)
      body.scale.setScalar(scale)
      poseVisitor(wings, visitor.body, creature.flap, creature.spread)
      return true
    },
    dispose() {
      disposed = true
      for (const { model } of models.values()) model.body.removeFromParent()
      for (const lease of leases) lease.release()
      models.clear()
      assets.clear()
    },
  }
}
