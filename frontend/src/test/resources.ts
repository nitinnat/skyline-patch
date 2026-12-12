import * as THREE from 'three'

type Resource = THREE.BufferGeometry | THREE.Material | THREE.Texture

// Every geometry, material and texture drawn under `root`.
export function resourcesOf(root: THREE.Object3D) {
  const found = new Set<Resource>()
  root.traverse((part) => {
    if (!(part instanceof THREE.Mesh)) return
    found.add(part.geometry)
    for (const material of [part.material].flat()) {
      found.add(material)
      for (const value of Object.values(material)) if (value instanceof THREE.Texture) found.add(value)
    }
  })
  return found
}

// The resources under `root` that are freed from now on, filled in as they are.
export function freedUnder(root: THREE.Object3D) {
  const freed = new Set<Resource>()
  for (const resource of resourcesOf(root)) resource.addEventListener('dispose', () => freed.add(resource))
  return freed
}

// What is drawn under `root` although it has been freed, which the renderer would have to upload again.
export const drawnFreed = (root: THREE.Object3D, freed: Set<Resource>) => [...resourcesOf(root)].filter((resource) => freed.has(resource))
