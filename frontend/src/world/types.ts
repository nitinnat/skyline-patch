export const MODEL_IDS = [
  'tomato',
  'chilli',
  'capsicum',
  'brinjal',
  'okra',
  'beans',
  'cucumber',
  'strawberry',
  'lemon',
  'curry_leaf',
  'tulsi',
  'basil',
  'mint',
  'coriander',
  'spinach',
  'fenugreek',
  'rosemary',
  'thyme',
  'oregano',
  'lemongrass',
  'aloe',
  'jade',
  'snake_plant',
  'money_plant',
  'monstera',
  'spider_plant',
  'peace_lily',
  'zz_plant',
  'areca_palm',
  'hibiscus',
  'jasmine',
  'rose',
  'marigold',
  'petunia',
  'geranium',
  'bougainvillea',
  'lavender',
  'chrysanthemum',
  'periwinkle',
  'adenium',
] as const
export type ModelId = (typeof MODEL_IDS)[number]

export const FORMS = [
  'bushy_herb',
  'upright_shrub',
  'staked_vine',
  'low_fruiting_bush',
  'flower_clump',
  'flower_spike',
  'rosette_succulent',
  'column_cactus',
  'fern',
  'grass_tuft',
  'trailing_vine',
  'climber',
  'small_tree',
  'broadleaf_tropical',
  'bulb',
  'palm',
] as const
export type PlantForm = (typeof FORMS)[number]

export type LeafShape =
  | 'round'
  | 'oval'
  | 'lance'
  | 'needle'
  | 'compound'
  | 'lobed'
  | 'heart'
  | 'strap'
  | 'succulent'
  | 'frond'
  | 'split'
export type FlowerShape = 'none' | 'star' | 'cup' | 'daisy' | 'trumpet' | 'spike' | 'cluster' | 'rose' | 'pom'
export const FRUIT_SHAPES = ['none', 'round', 'oval', 'long', 'pod', 'berry', 'citrus'] as const
export type FruitShape = (typeof FRUIT_SHAPES)[number]

export interface PlantLook {
  leaf: LeafShape
  leaf_color: string
  leaf_size: number
  height_in: number
  spread_in: number
  density: number
  flower_shape: FlowerShape
  flower_color?: string | null
  fruit_shape: FruitShape
  fruit_color?: string | null
  fruit_unripe_color?: string | null
  fruit_size?: number | null
  fruit_length_in?: number | null
}

export interface PlantKind {
  model: ModelId | null
  form: PlantForm
  look: PlantLook
}

export type Glaze = 'terracotta' | 'indigo' | 'cream'
export type Outfit = 'everyday' | 'weekend' | 'gardening'
