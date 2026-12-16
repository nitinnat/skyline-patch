import type { NativeForm } from '../api/types'
import { partsLoader } from './buildingModels'
import { paintGrassDetailSoon } from './groundDetail'

// The meadow's scattered detail authored in Blender by `assets/meadow/rebuild.sh`, one file per kind under
// `models/meadow`, each a painted `Body`.
export const DETAIL_KINDS = ['tuft', 'clover', 'pebble', 'daisy', 'buttercup', 'bluebell', 'tall', 'shrub'] as const
export type DetailKind = (typeof DETAIL_KINDS)[number]

// A sown meadow's and a pond edge's natives by the form each is drawn in, the young rosette of a meadow's first season,
// the seed head each stands as once over and the reeds a pond-edge plant is out of flower. These have no build in code: a kind whose file could not be had is not drawn.
export const NATIVE_KINDS = [
  'coneflower',
  'susan',
  'blanket',
  'blazingstar',
  'penstemon',
  'lupine',
  'milkweed',
  'showymilkweed',
  'bergamot',
  'aster',
  'poppy',
  'clarkia',
  'columbine',
  'flax',
  'yarrow',
  'pickerelweed',
  'iris',
  'cardinal',
  'lobelia',
  'arrowhead',
  'marigold',
  'yerbamansa',
  'rosette',
  'seedhead',
  'reeds',
] as const satisfies readonly (NativeForm | 'rosette' | 'seedhead' | 'reeds')[]
export type NativeKind = (typeof NATIVE_KINDS)[number]
export type MeadowKind = DetailKind | NativeKind

const kinds = partsLoader<MeadowKind>('models/meadow', 'meadowModels')

// A meadow's mown trail: the edge the meadow keeps against it and the lookout bench at its end, authored by
// `assets/landscaping/rebuild.sh`. Neither has a build in code.
export const TRAIL_PIECES = ['mown_edge', 'lookout_bench'] as const
export type TrailPiece = (typeof TRAIL_PIECES)[number]
const trailPieces = partsLoader<TrailPiece>('models/landscaping', 'trailModels')

// Settles once every kind has loaded or could not be and the ground's grass detail is painted. The farm waits for it,
// so a kind built in code shows only when its file could not be had; one that could not be is asked for again next time.
export const loadMeadowModels = () =>
  Promise.all([
    ...DETAIL_KINDS.map(kinds.ready),
    ...NATIVE_KINDS.map(kinds.ready),
    ...TRAIL_PIECES.map(trailPieces.ready),
    paintGrassDetailSoon(),
  ]).then(() => undefined)

export const authoredDetail = (kind: MeadowKind) => kinds.parts(kind)?.get('Body')
export const authoredTrail = (piece: TrailPiece) => trailPieces.parts(piece)?.get('Body')
