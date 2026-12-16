import * as THREE from 'three'
import { partsLoader } from '../farm/buildingModels'
import type { Finishes } from '../interior/shell'
import type { Vessel } from './pantry'

// The jar, bottle, crock and bunch authored in Blender by `assets/kitchen/rebuild.sh`, each as `<Vessel>_<role>` in
// one file: the matte `Body`, the glazed `Gloss`, and the `Fill` of what is in it, drawn in greys for the colour of
// what was picked to tint.
const files = partsLoader<'vessels'>('models/kitchen', 'vesselModels')

export const loadVesselModels = () => files.ready('vessels')

const tint = new THREE.Color()

// The vessel standing at the origin with its fill tinted `color`: a bunch's leaves are matte, a jar's contents glazed
// behind its glass. Empty until the file has loaded, which it then asks for again. The tinted fill is the group's own;
// the rest is shared.
export function vesselModel(vessel: Vessel, color: string, f: Finishes) {
  const group = new THREE.Group()
  const parts = files.parts('vessels')
  if (!parts) {
    void files.ready('vessels')
    return group
  }
  tint.set(color)
  for (const role of ['Body', 'Gloss', 'Fill'] as const) {
    const shared = parts.get(`${vessel}_${role}`)
    if (!shared) continue
    const geometry = role === 'Fill' ? tinted(shared) : shared
    const mesh = new THREE.Mesh(geometry, role === 'Body' || (role === 'Fill' && vessel === 'Bunch') ? f.matte : f.glossy)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  return group
}

function tinted(shared: THREE.BufferGeometry) {
  const geometry = shared.clone()
  const color = geometry.getAttribute('color')
  for (let i = 0; i < color.count; i++) color.setXYZ(i, color.getX(i) * tint.r, color.getY(i) * tint.g, color.getZ(i) * tint.b)
  return geometry
}
