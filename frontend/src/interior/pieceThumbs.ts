import * as THREE from 'three'
import type { Building } from '../api/types'
import { bedShowcase, showcaseReady } from '../beds/bedModel'
import { boughtBed } from '../beds/layout'
import { modelThumb } from '../components/plantThumbs'
import { cottage } from '../farm/cottage'
import { decoration, loadDecorModels } from '../farm/decorModels'
import { disposeOwned, Glow } from '../farm/farmModels'
import { loadGroundsModels } from '../farm/groundsModels'
import { greenhouseLamps, greenhouseModel } from '../greenhouse/exterior'
import { isAnimated, LivingDecorations } from '../farm/living'
import { pieceModel } from './furnitureModels'
import type { ThumbKind } from './PieceThumb'
import { loadFurnitureModels, pieceParts } from './roomModels'
import { createFinishes } from './shell'
import { createCat } from '../world/cat'
import { buildCat, COATS, loadCatModel } from '../world/catBody'

// The Shop's cards picture its authored pieces, indoors and out, and the beds' frames and the crops they are sown with,
// so they are drawn once those have loaded or could not be.
await Promise.all([loadDecorModels(), loadFurnitureModels(), loadGroundsModels(), showcaseReady(), loadCatModel()])

const finishes = createFinishes()
const glows = {
  shade: new THREE.MeshStandardMaterial({ color: 0xf1dfbd, emissive: 0xffb35c, emissiveIntensity: 0.45, roughness: 0.6, side: THREE.DoubleSide }),
  ember: new THREE.MeshStandardMaterial({ color: 0x3a1a0c, emissive: 0xff6a1a, emissiveIntensity: 1.2, roughness: 0.9 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xffa040 }),
}

// A piece is framed by its own shape, as large as the card lets it with a margin all round. A piece built in code while
// its file could not be had is kept apart from its authored picture, which is drawn the next time the card is shown
// once the file has loaded.
const PIECE_VIEW = { snug: true, fill: 0.78 }

// The stove is framed by its firebox and kettle, its flue running on up out of the picture.
const VIEWS: Record<string, typeof PIECE_VIEW & { below?: number }> = { wood_stove: { ...PIECE_VIEW, below: 1.15 } }

const pieceThumb = (key: string) =>
  modelThumb(`piece-${key}${pieceParts(key) ? '' : '-built'}`, () => pieceModel(key, finishes, glows, 1.6), VIEWS[key] ?? PIECE_VIEW)

const glow = new Glow()
const living = new LivingDecorations(glow)

// A model merged for one picture is the picture's own to free, with the lamps it lit. A bed's frame and a living
// decoration's preview are shared, a bed's crops are let go of, and furniture is drawn from shared parts on these
// finishes.
function freeMerged(model: THREE.Object3D) {
  disposeOwned(model)
  glow.forgetLights()
}

// A bed is low and wide, so its picture looks further down on it and spans the card's width, the plot as much as the
// smallest bed.
const BED_VIEW = { snug: true, aspect: 1.5, toward: new THREE.Vector3(0, 0.62, 0.8).normalize() }

// A tall, slender piece is framed by its own shape, so it stands as large as the card lets it with room above it and
// for its shadow below, where framing by its box would push its top to the card's edge and leave it small.
const SLENDER = new Set(['birdhouse'])
const SLENDER_VIEW = { snug: true, fill: 0.9, toward: new THREE.Vector3(-0.45, 0.3, 0.84).normalize() }

function decorationThumb(key: string) {
  const bed = boughtBed(key)
  if (bed) return modelThumb(`decoration-${key}`, () => bedShowcase(bed), BED_VIEW)
  if (SLENDER.has(key)) return modelThumb(`decoration-${key}`, () => living.preview(key), SLENDER_VIEW)
  if (isAnimated(key)) return modelThumb(`decoration-${key}`, () => living.preview(key))
  return modelThumb(`decoration-${key}`, () => decoration(key, glow), { free: freeMerged })
}

// The cottage as it stands once an upgrade is built, on the farm's own five by three footprint.
const UPGRADES = ['window_boxes', 'porch', 'chimney', 'loft']
const COTTAGE = { name: 'cottage' as const, x: 0, z: 0, w: 5, d: 3, door: 0 }

const homeThumb = (key: string) =>
  modelThumb(`home-${key}`, () => cottage(COTTAGE, glow, { level: UPGRADES.indexOf(key) + 1, season: 'summer' }), { free: freeMerged })

// The glass greenhouse on a plot of its own, its benches bare.
const PLOT: Building = { x: 0, y: 0, w: 4, h: 3, door: [2, 3] }
const lamps = greenhouseLamps(glow)
const greenhouseThumb = () => modelThumb('greenhouse', () => greenhouseModel(PLOT, { trays: [], cells: 0, columns: 0 }, lamps), { free: freeMerged })

// An animal sitting up and looking out of the card, in the coat the next one of its kind will have.
const SPOT = { x: 0, y: 0, z: 0 }
function animalThumb(key: string) {
  const [, index] = key.split(':')
  return modelThumb(`animal-${key}`, () => {
    const body = buildCat(COATS[Number(index ?? 0)])
    body.pose(createCat({ sunny: [SPOT], porch: SPOT, route: () => null }, () => 0.5).cat, 1, 0)
    body.object.updateMatrixWorld(true)
    return body.object
  }, { snug: true, fill: 1.15, free: (model) => model.traverse((part) => part instanceof THREE.SkinnedMesh && part.material.dispose()) })
}

export const thumbOf = (kind: ThumbKind, key: string) =>
  ({ furniture: pieceThumb, decoration: decorationThumb, home: homeThumb, greenhouse: greenhouseThumb, animal: animalThumb })[kind](
    key,
  )
