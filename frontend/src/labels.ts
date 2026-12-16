import type {
  AreaKind,
  Category,
  HistoryEntry,
  Light,
  LogAction,
  PotSize,
  ProfileSummary,
  PropagationMethod,
  QuestKind,
  Stage,
  Sun,
  Symptom,
} from './api/types'
import type { Outfit } from './world/types'

export const STAGE_LABELS: Record<Stage, string> = {
  seedling: 'Seedling',
  growing: 'Growing',
  blooming: 'Flowering or fruiting',
  dormant: 'Dormant',
}

export const SIZE_LABELS: Record<PotSize, string> = { S: 'Small', M: 'Medium', L: 'Large' }

export const SUN_LABELS: Record<Sun, string> = {
  N: 'North',
  NE: 'North-east',
  E: 'East',
  SE: 'South-east',
  S: 'South',
  SW: 'South-west',
  W: 'West',
  NW: 'North-west',
}

export const LIGHT_LABELS: Record<Light, string> = { full_sun: 'Full sun', part_sun: 'Part sun', shade: 'Shade' }

export const KIND_LABELS: Record<AreaKind, string> = { balcony: 'Balcony', bed: 'Ground bed', indoor: 'Indoors' }

export const OUTFIT_LABELS: Record<Outfit, string> = { everyday: 'Everyday', weekend: 'Weekend', gardening: 'Gardening' }

export const CATEGORY_LABELS: Record<Category, string> = {
  leafy_herb: 'Leafy herb',
  fruiting: 'Fruiting',
  flowering: 'Flowering',
  succulent: 'Succulent',
  shrub: 'Shrub',
  generic: 'Other',
}

export type Mark = QuestKind | 'rest'

export const ACTION_LABELS: Record<LogAction, string> = {
  watered: 'Watered',
  soil_wet: 'Soil was still wet',
  sheltered: 'Moved to shelter',
  unsheltered: 'Brought back out',
  looked_ok: 'Looked good',
  looked_off: 'Something was off',
  stage_changed: 'Stage changed',
  grew: 'Grew',
  photo: 'Photo',
  noticed: 'Looked closer',
  looked_better: 'Perking up',
  looked_same: 'About the same',
  looked_worse: 'Not better yet',
  picked: 'Harvested',
  sown: 'Sown in a tray',
  sprouted: 'Sprouted',
  potted_up: 'Potted up',
  planted_out: 'Planted out in a bed',
  noted: 'Note',
  fed: 'Fed',
  cutting: 'Took a cutting',
  divided: 'Divided',
  seed_saved: 'Saved seed',
}

export const SYMPTOM_LABELS: Record<Symptom, string> = {
  yellow_leaves: 'Yellow leaves',
  drooping: 'Drooping',
  spots: 'Spots',
  pests: 'Pests',
  crispy_edges: 'Crispy edges',
  not_growing: 'Not growing',
}

export function keysOf<K extends string>(labels: Record<K, string>) {
  const keys: K[] = []
  for (const key in labels) keys.push(key)
  return keys
}

export function roomFor(w: number, h: number) {
  if (w * h === 1) return 'a small pot'
  if (Math.min(w, h) === 1) return 'a long planter'
  return w * h <= 4 ? 'a big tub' : 'a raised bed'
}

export const takenFrom = (method: PropagationMethod, name: string) =>
  ({ cutting: `A cutting of ${name}`, division: `A division of ${name}`, seed: `Seed saved from ${name}` })[method]

export const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

// Fruit counted is "picked"; a number of harvests is always "harvests", never "picked".
export const harvestTally = (harvests: number, picked: number | null) =>
  picked === null ? count(harvests, 'harvest') : `${picked} picked, ${count(harvests, 'harvest')}`

export const withArticle = (name: string) => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`

export const careSummary = ({ water_interval_days, min_temp_f, max_temp_f, max_wind_mph }: ProfileSummary) =>
  `Water about every ${count(water_interval_days, 'day')}. ` +
  `Happy between ${min_temp_f}°F and ${max_temp_f}°F. Shelter above ${max_wind_mph} mph wind.`

export const plantNames = (plants: { name: string }[]) => plants.map(({ name }) => name).join(', ')

export const GREW_WORDS: Record<Stage, string> = {
  seedling: 'Sprouted again',
  growing: 'Started growing',
  blooming: 'Started flowering',
  dormant: 'Went dormant',
}

export const grewLine = (name: string, stage: Stage) => `${name} ${GREW_WORDS[stage].toLowerCase()}`

export function careWords({ action, note }: Pick<HistoryEntry, 'action' | 'note'>) {
  const symptom = action === 'noticed' && keysOf(SYMPTOM_LABELS).find((key) => key === note)
  if (symptom) return `${ACTION_LABELS[action]}: ${SYMPTOM_LABELS[symptom].toLowerCase()}`
  const stage = (action === 'stage_changed' || action === 'grew') && keysOf(STAGE_LABELS).find((key) => key === note)
  if (!stage) return ACTION_LABELS[action]
  return action === 'grew' ? GREW_WORDS[stage] : `${ACTION_LABELS[action]} to ${STAGE_LABELS[stage]}`
}

const DAY_MS = 86_400_000

export const ago = (days: number) =>
  days === 0
    ? 'today'
    : days === 1
      ? 'yesterday'
      : days < 14
        ? `${days} days ago`
        : days < 60
          ? `${Math.floor(days / 7)} weeks ago`
          : `${Math.floor(days / 30)} months ago`

export const lastFed = (on: string | null, today: string) =>
  on ? `Last fed ${ago((Date.parse(today) - Date.parse(on)) / DAY_MS)}` : 'No feed logged yet'

export function dayLabel(at: string, today: string, timeZone: string) {
  const days =
    (Date.parse(today) - Date.parse(new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(at)))) / DAY_MS
  if (days < 1) return 'Today'
  if (days === 1) return 'Yesterday'
  return days < 7
    ? new Date(at).toLocaleDateString('en-US', { weekday: 'long', timeZone })
    : `${count(days, 'day')} ago`
}
