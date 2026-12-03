import type { Category, PotSize, ProfileSummary, Stage, Sun } from './api/types'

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

export const CATEGORY_LABELS: Record<Category, string> = {
  leafy_herb: 'Leafy herb',
  fruiting: 'Fruiting',
  flowering: 'Flowering',
  succulent: 'Succulent',
  shrub: 'Shrub',
  generic: 'Other',
}

export function keysOf<K extends string>(labels: Record<K, string>) {
  const keys: K[] = []
  for (const key in labels) keys.push(key)
  return keys
}

export const spot = (x: number, y: number) => `column ${x + 1}, row ${y + 1}`

export const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

export const careSummary = ({ water_interval_days, min_temp_f, max_temp_f, max_wind_mph }: ProfileSummary) =>
  `Water about every ${count(water_interval_days, 'day')}. ` +
  `Happy between ${min_temp_f}°F and ${max_temp_f}°F. Shelter above ${max_wind_mph} mph wind.`
