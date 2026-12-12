import { partsLoader } from './buildingModels'
import { paintGrassDetailSoon } from './groundDetail'

// The meadow's scattered detail authored in Blender by `assets/meadow/rebuild.sh`, one file per kind under
// `models/meadow`, each a painted `Body`.
export const DETAIL_KINDS = ['tuft', 'clover', 'pebble', 'daisy', 'buttercup', 'bluebell', 'tall', 'shrub'] as const
export type DetailKind = (typeof DETAIL_KINDS)[number]

const kinds = partsLoader<DetailKind>('models/meadow', 'meadowModels')

// Settles once every kind has loaded or could not be and the ground's grass detail is painted. The farm waits for it,
// so a kind built in code shows only when its file could not be had; one that could not be is asked for again next time.
export const loadMeadowModels = () => Promise.all([...DETAIL_KINDS.map(kinds.ready), paintGrassDetailSoon()]).then(() => undefined)

export const authoredDetail = (kind: DetailKind) => kinds.parts(kind)?.get('Body')
