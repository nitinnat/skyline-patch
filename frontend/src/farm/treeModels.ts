import * as THREE from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js'
import { modelFiles, textureDecoder } from '../world/modelFiles'

// The authored trees, built by `assets/trees/rebuild.sh`: a file a kind, holding a mesh for each variant in each look
// and a coarser `light` one of each, which stands in the woods off the map, draws the map's trees zoomed out and casts
// their shadow on it. Every file carries the same atlas of bark, leaf sprays and needles, which the trees are cut out
// of and drawn with.
export const TREE_KINDS = {
  broadleaf: { variants: 3, looks: ['summer', 'spring', 'autumn', 'bare'] },
  conifer: { variants: 3, looks: ['evergreen'] },
  fruit_tree: { variants: 2, looks: ['leaf', 'blossom', 'fruit', 'bare'] },
  native_shrub: { variants: 6, looks: ['leaf', 'bloom', 'fruit', 'bare'] },
} as const

export type TreeKind = keyof typeof TREE_KINDS
export type TreeLook<K extends TreeKind> = (typeof TREE_KINDS)[K]['looks'][number]

export const treeKey = <K extends TreeKind>(kind: K, variant: number, look: TreeLook<K>) => `${kind}/${variant + 1}-${look}`

export const treeKeys = () =>
  Object.entries(TREE_KINDS).flatMap(([kind, { variants, looks }]) =>
    Array.from({ length: variants }, (_, variant) => variant).flatMap((variant) =>
      looks.flatMap((look) => ['', '-light'].map((detail) => `${kind}/${variant + 1}-${look}${detail}`)),
    ),
  )

// Each tree's geometry by its key. `paint` is its painted colour, with an alpha of 1 on the foliage the season tints.
export type TreeModels = Map<string, THREE.BufferGeometry>

// The atlas is decoded once, from the first file to need it.
let atlas: Promise<THREE.Texture> | undefined
async function decodeAtlas(parser: GLTFParser, index: number) {
  const { bufferView, mimeType } = parser.json.images[parser.json.textures[index].source]
  const texture = await textureDecoder.decode(new Blob([await parser.getDependency('bufferView', bufferView)], { type: mimeType }))
  texture.flipY = false
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.anisotropy = 4
  texture.needsUpdate = true
  return texture
}

const loader = new GLTFLoader()
  .setMeshoptDecoder(MeshoptDecoder)
  .register((parser) => ({ name: 'tree_atlas', loadTexture: (index: number) => (atlas ??= decodeAtlas(parser, index)) }))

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
    geometry.setAttribute('uv', floats(node.geometry.getAttribute('uv')))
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
    if (found.every(Boolean) && treeKeys().every((key) => models.has(key)) && atlas) {
      leaves = await atlas
      return models
    }
  } catch (error) {
    console.warn('[treeModels] Could not load the trees', error)
  }
  for (const geometry of models.values()) geometry.dispose()
  return null
}

let loading: Promise<TreeModels | null> | undefined
let loaded: TreeModels | null | undefined
let leaves: THREE.Texture | undefined

// Settles with every tree once all its files have loaded, or with null when any of them cannot be had. The trees
// are kept for the life of the page: each land frees the buffers it drew them from, and the next draws them again.
export function loadTreeModels() {
  loading ??= fetchTrees().then((models) => (loaded = models))
  return loading
}

// The trees if they have loaded, null if they cannot be had and undefined until they have been asked for and answered.
export const treeModels = () => loaded

// The atlas the trees are drawn with, once they have loaded.
export const treeAtlas = () => leaves
