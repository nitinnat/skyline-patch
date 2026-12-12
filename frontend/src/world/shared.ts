// Geometries, materials and textures that no one build owns: what a cache keeps for the whole page, and what a room
// draws all its builds with and frees itself as it goes. farmModels' disposeOwned never frees them.
const shared = new WeakSet<object>()

export function keep<T extends object>(resource: T) {
  shared.add(resource)
  return resource
}

export const isShared = (resource: object) => shared.has(resource)
