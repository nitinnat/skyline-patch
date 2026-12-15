import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { modelFiles } from '../world/modelFiles'

// The authored trees, built by `assets/trees/rebuild.sh`: a file a kind, holding a mesh for each variant in each look,
// a coarser `light` one of each, which stands in the woods off the map and casts the shadow of the full one on it, and
// for each look with a crown of leaves a `far` one, the full one less every face the crown hides from the camera, which
// the map draws zoomed out.
export const TREE_KINDS = {
  broadleaf: { variants: 3, looks: ['summer', 'spring', 'autumn', 'bare'], crowns: ['summer', 'spring', 'autumn'] },
  conifer: { variants: 3, looks: ['evergreen'], crowns: [] },
  fruit_tree: { variants: 2, looks: ['leaf', 'blossom', 'fruit', 'bare'], crowns: ['leaf', 'blossom', 'fruit'] },
} as const

export type TreeKind = keyof typeof TREE_KINDS
export type TreeLook<K extends TreeKind> = (typeof TREE_KINDS)[K]['looks'][number]

export const treeKey = <K extends TreeKind>(kind: K, variant: number, look: TreeLook<K>) => `${kind}/${variant + 1}-${look}`

export const treeKeys = () =>
  Object.entries(TREE_KINDS).flatMap(([kind, { variants, looks, crowns }]) =>
    Array.from({ length: variants }, (_, variant) => variant).flatMap((variant) =>
      looks.flatMap((look) =>
        ['', '-light', ...(new Set<string>(crowns).has(look) ? ['-far'] : [])].map((detail) => `${kind}/${variant + 1}-${look}${detail}`),
      ),
    ),
  )

// Each tree's geometry by its key. `paint` is its painted colour, with an alpha of 1 on the foliage the season tints.
export type TreeModels = Map<string, THREE.BufferGeometry>

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)

const floats = (from: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) =>
  new THREE.BufferAttribute(
    Float32Array.from({ length: from.count * from.itemSize }, (_, k) => from.getComponent(Math.floor(k / from.itemSize), k % from.itemSize)),
    from.itemSize,
  )

async function fetchKind(kind: string, models: TreeModels) {
  const response = await modelFiles.fetch(`models/trees/${kind}.glb`)
  if (!response.ok) return false
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')
  scene.updateMatrixWorld(true)
  scene.traverse((node) => {
    if (!(node instanceof THREE.Mesh)) return
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', floats(node.geometry.getAttribute('position')))
    geometry.setAttribute('normal', floats(node.geometry.getAttribute('normal')))
    geometry.setAttribute('paint', floats(node.geometry.getAttribute('color')))
    geometry.setIndex(node.geometry.index)
    geometry.applyMatrix4(node.matrixWorld)
    models.set(`${kind}/${node.name}`, geometry)
    for (const material of [node.material].flat()) material.dispose()
  })
  return true
}

async function fetchTrees(): Promise<TreeModels | null> {
  const models: TreeModels = new Map()
  try {
    const found = await Promise.all(Object.keys(TREE_KINDS).map((kind) => fetchKind(kind, models)))
    if (found.every(Boolean) && treeKeys().every((key) => models.has(key))) return models
  } catch (error) {
    console.warn('[treeModels] Could not load the trees', error)
  }
  for (const geometry of models.values()) geometry.dispose()
  return null
}

let loading: Promise<TreeModels | null> | undefined
let loaded: TreeModels | null | undefined

// Settles with every tree once all three files have loaded, or with null when any of them cannot be had. The trees
// are kept for the life of the page: each land frees the buffers it drew them from, and the next draws them again.
export function loadTreeModels() {
  loading ??= fetchTrees().then((models) => (loaded = models))
  return loading
}

// The trees if they have loaded, null if they cannot be had and undefined until they have been asked for and answered.
export const treeModels = () => loaded
