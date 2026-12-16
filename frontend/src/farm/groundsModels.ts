import type * as THREE from 'three'
import { partsLoader } from './buildingModels'

// The grounds' pieces authored in Blender by `assets/grounds/rebuild.sh`, each a node in one of three files kept for
// the page: a vegetable bed's boards, posts, soil and lattice; the cottage door's wreaths, mat and planter and the fairy
// lights along the yard fences; and the plot's sale rope, pennants, posts and stake, and the brook's footbridge.
export const GROUNDS = ['beds', 'door', 'land'] as const
export type GroundsFile = (typeof GROUNDS)[number]

const files = partsLoader<GroundsFile>('models/grounds', 'groundsModels')

// Settles once every file has loaded or could not be. The farm and the Shop's pictures wait for it, so a piece built in
// code shows only when its file could not be had; one that could not be is asked for again next time.
export const loadGroundsModels = () => Promise.all(GROUNDS.map(files.ready)).then(() => undefined)

// The painted pieces of `file` by name, or undefined while it has not loaded, which then asks for it again.
export function groundsKit(file: GroundsFile) {
  const parts = files.parts(file)
  if (!parts) void files.ready(file)
  return parts && ((name: string, part = 'Body') => parts.get(`${name}_${part}`) ?? missing(file, name, part))
}

function missing(file: string, name: string, part: string): never {
  throw new Error(`models/grounds/${file}.glb has no ${name}_${part}`)
}

export type GroundsKit = NonNullable<ReturnType<typeof groundsKit>>

// The ends of a tile-long piece that keep their length when it is stretched, as `assets/grounds` authors them.
const END = 0.04

// A copy of a tile-long piece laid along x stretched to `length`: its ends keep their length and only what lies
// between them is drawn out, so its chamfers and sawn ends stay true.
export function stretched(source: THREE.BufferGeometry, length: number) {
  const geometry = source.clone()
  const position = geometry.getAttribute('position')
  const inner = 0.5 - END
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    position.setX(i, Math.abs(x) <= inner ? (x * (length / 2 - END)) / inner : x + Math.sign(x) * (length - 1) / 2)
  }
  return geometry
}
