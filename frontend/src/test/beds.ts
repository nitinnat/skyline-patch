import type { BedPlanting, CatalogueItem, Crop, FarmBed, FarmOut, FarmPlant, FarmPot, Harvest, Quest, Stage, TodayPot } from '../api/types'
import { freeForDecoration } from '../farm/grid'
import { footprint } from '../farm/turns'

type CropLook = Pick<Crop, 'key' | 'name' | 'category' | 'model' | 'form' | 'look' | 'per_square' | 'span' | 'min_temp_f' | 'family'>

export const CROPS: CropLook[] = [
  {
    key: 'radish', name: 'Radish', category: 'leafy_herb', model: null, form: 'bushy_herb', per_square: 16, span: 1, min_temp_f: 30, family: 'Brassicaceae',
    look: { leaf: 'lobed', leaf_color: '#4f8f3a', leaf_size: 1, height_in: 12, spread_in: 10, density: 0.7, flower_shape: 'none', fruit_shape: 'none' },
  },
  {
    key: 'lettuce', name: 'Lettuce', category: 'leafy_herb', model: null, form: 'bushy_herb', per_square: 4, span: 1, min_temp_f: 32, family: 'Asteraceae',
    look: { leaf: 'round', leaf_color: '#7fbf5a', leaf_size: 1.4, height_in: 8, spread_in: 10, density: 0.9, flower_shape: 'none', fruit_shape: 'none' },
  },
  {
    key: 'tomato', name: 'Tomato', category: 'fruiting', model: 'tomato', form: 'staked_vine', per_square: 1, span: 1, min_temp_f: 50, family: 'Solanaceae',
    look: {
      leaf: 'compound', leaf_color: '#4f8a3c', leaf_size: 1, height_in: 48, spread_in: 20, density: 0.7, flower_color: '#f2c230',
      flower_shape: 'star', fruit_color: '#d8322a', fruit_unripe_color: '#7fae4a', fruit_shape: 'round', fruit_size: 0.8,
    },
  },
  {
    key: 'carrot', name: 'Carrot', category: 'leafy_herb', model: null, form: 'bushy_herb', per_square: 16, span: 1, min_temp_f: 30, family: 'Apiaceae',
    look: { leaf: 'compound', leaf_color: '#4f8f3a', leaf_size: 0.6, height_in: 12, spread_in: 8, density: 0.7, flower_shape: 'none', fruit_shape: 'none' },
  },
  {
    key: 'basil', name: 'Basil', category: 'leafy_herb', model: 'basil', form: 'bushy_herb', per_square: 4, span: 1, min_temp_f: 50, family: 'Lamiaceae',
    look: { leaf: 'oval', leaf_color: '#4f9a3a', leaf_size: 1.3, height_in: 18, spread_in: 14, density: 0.8, flower_color: '#f2eef2', flower_shape: 'spike', fruit_shape: 'none' },
  },
  {
    key: 'zucchini', name: 'Zucchini', category: 'fruiting', model: null, form: 'low_fruiting_bush', per_square: 1, span: 3, min_temp_f: 50, family: 'Cucurbitaceae',
    look: {
      leaf: 'lobed', leaf_color: '#4f8a3c', leaf_size: 2, height_in: 24, spread_in: 36, density: 0.65, flower_color: '#f2d23a',
      flower_shape: 'trumpet', fruit_color: '#3f6a2a', fruit_unripe_color: '#5f8a3a', fruit_shape: 'long', fruit_size: 1.3,
    },
  },
  {
    key: 'spinach', name: 'Spinach', category: 'leafy_herb', model: 'spinach', form: 'bushy_herb', per_square: 9, span: 1, min_temp_f: 30, family: 'Amaranthaceae',
    look: { leaf: 'oval', leaf_color: '#3f7f34', leaf_size: 1.2, height_in: 10, spread_in: 10, density: 0.85, flower_shape: 'none', fruit_shape: 'none' },
  },
]
export const BED_ITEMS: CatalogueItem[] = [
  { key: 'veg_bed_4x4', name: 'Vegetable bed, 4 x 4 ft', price: 300, level: 4, walkable: false, w: 4, h: 4, season: null },
  { key: 'veg_bed_4x8', name: 'Vegetable bed, 4 x 8 ft', price: 440, level: 6, walkable: false, w: 8, h: 4, season: null },
]

const crop = (key: string) => CROPS.find((one) => one.key === key) ?? CROPS[0]

export function plantOf(id: number, key: string, stage: Stage = 'growing'): FarmPlant {
  const { name, category, model, form, look } = crop(key)
  return { id, name, stage, category, catalogue_key: key, model, form, look, light: 'full_sun', notes: null, estimated: false, deciduous: false, scientific_name: null }
}

export const planting = (plant_id: number, key: string, x: number, y: number, w = 1, h = 1): BedPlanting => {
  const { per_square, span } = crop(key)
  const count = span > 1 ? (w / span) * (h / span) : per_square * w * h
  return { plant_id, x, y, w, h, count, sown_on: '2026-01-10', planted_out_on: null }
}

// A 4x8 bed and a 4x4 bed, every square planted, on the first free grass of `base` they fit, with their pots.
export function plantedBeds(base: FarmOut, stage: Stage = 'growing'): FarmOut {
  const farm: FarmOut = structuredClone({ ...base, catalogue: [...base.catalogue, ...BED_ITEMS] })
  const rows = [
    ['tomato', 'tomato', 'basil', 'basil', 'lettuce', 'lettuce', 'radish', 'radish'],
    ['tomato', 'tomato', 'basil', 'basil', 'lettuce', 'lettuce', 'carrot', 'carrot'],
  ]
  const layouts = [
    { item: BED_ITEMS[1], plantings: rows.flatMap((row, r) => row.map((key, x) => [key, x, r * 2, 1, 2] as const)) },
    { item: BED_ITEMS[0], plantings: [['zucchini', 0, 0, 3, 3], ['radish', 3, 0, 1, 4], ['carrot', 0, 3, 3, 1]] as const },
  ]
  let id = 900
  for (const [index, { item, plantings }] of layouts.entries()) {
    const at = farm.layout.rows
      .flatMap((row, y) => [...row].map((_, x) => ({ x, y })))
      .find((spot) => footprint(item, spot).every((tile) => freeForDecoration(farm, tile)))
    if (!at) throw new Error('No room for a bed on this farm.')
    const decoration = { id: 800 + index, item_key: item.key, x: at.x, y: at.y, turns: 0, lit: true }
    const bed: FarmBed = {
      decoration_id: decoration.id, pot_id: 700 + index, area_id: 600 + index, name: 'Vegetable bed', sun: 'S',
      w: item.w, h: item.h, max_w: item.w, max_h: item.h,
      plantings: plantings.map(([key, x, y, w, h]) => planting(++id, key, x, y, w, h)),
      trial: null,
    }
    const pot: FarmPot = {
      id: bed.pot_id, tile_x: at.x, tile_y: at.y, w: item.w, h: item.h,
      tiles: footprint(item, at).map(({ x, y }) => [x, y]), size: 'L', sheltered: false,
      plants: bed.plantings.map(({ plant_id }, i) => plantOf(plant_id, plantings[i][0], stage)),
      last_care: null, open_quests: [], open_quest_kinds: [], new_milestone: false,
    }
    farm.decorations.push(decoration)
    farm.beds.push(bed)
    farm.pots.push(pot)
  }
  return farm
}

const LIFTED = ['radish', 'carrot']

// As the catalogue has it for the crops these tests grow, all annuals: roots lifted whole, fruit picked, leaves cut.
export const harvestOf = ({ category, catalogue_key }: Pick<FarmPlant, 'category' | 'catalogue_key'>): Harvest | null =>
  catalogue_key && LIFTED.includes(catalogue_key) ? 'whole' : category === 'fruiting' ? 'pick' : category === 'leafy_herb' ? 'cut' : null

// As Today gives it for these crops, none with harvest months: nothing from a seedling, and fruit once it flowers.
const harvestNow = (plant: FarmPlant): Harvest | null =>
  plant.stage === 'seedling' || (harvestOf(plant) === 'pick' && plant.stage !== 'blooming') ? null : harvestOf(plant)

// The same bed as Today lists it, its plants with their care profiles.
export function todayPot(farm: FarmOut, bed: FarmBed): TodayPot {
  const pot = farm.pots.find(({ id }) => id === bed.pot_id)
  if (!pot) throw new Error('The bed has no pot on this farm.')
  return {
    id: pot.id, x: 0, y: 0, w: bed.w, h: bed.h, size: 'L', sheltered: false, rest_reason: null, next_water_on: null, planted_on: null, last_fed_on: null,
    plants: pot.plants.map((plant) => ({
      ...plant, variety: null, profile_id: plant.id, expected: null, expected_footing: null, harvest: harvestOf(plant), harvest_now: harvestNow(plant), harvest_ends: true, harvest_months: null, propagation: null,
      water_interval_days: 2, min_temp_f: 35, max_temp_f: 90, max_wind_mph: 30, scientific_name: null, sources: [],
    })),
  }
}

export const bedQuests = (bed: FarmBed): Quest[] => [
  {
    id: 51, kind: 'water', pot_id: bed.pot_id, plant_id: bed.plantings[0].plant_id, title: `Water the ${bed.name}`,
    reason: `The ${bed.name} is due for water. Check the soil first, then water the whole bed.`, reward_coins: 10,
    status: 'open', paid: false, check_back: false, cause: null, forecast: null,
  },
  {
    id: 52, kind: 'look_in', pot_id: bed.pot_id, plant_id: bed.plantings[0].plant_id, title: 'Look in on the Tomato',
    reason: 'How does the Tomato look today?', reward_coins: 5, status: 'open', paid: false, check_back: false, cause: null, forecast: null,
  },
]
