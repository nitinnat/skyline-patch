export type Sun = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'
export type PotSize = 'S' | 'M' | 'L'
export type Category = 'leafy_herb' | 'fruiting' | 'flowering' | 'succulent' | 'shrub' | 'generic'
export type Stage = 'seedling' | 'growing' | 'blooming' | 'dormant'
export type QuestKind = 'water' | 'protect' | 'bring_out' | 'look_in'
export type QuestStatus = 'open' | 'done' | 'expired'
export type LogAction =
  | 'watered'
  | 'soil_wet'
  | 'sheltered'
  | 'unsheltered'
  | 'looked_ok'
  | 'looked_off'
  | 'stage_changed'

export interface ProfileSummary {
  id: number
  display_name: string
  category: Category
  water_interval_days: number
  min_temp_f: number
  max_temp_f: number
  max_wind_mph: number
  needs_review: boolean
}

export interface CareProfile extends ProfileSummary {
  species_key: string
  details: Partial<Record<string, string>>
}

export interface Plant {
  id: number
  pot_id: number
  name: string
  variety: string | null
  stage: Stage
  profile: ProfileSummary
}

export interface Pot {
  id: number
  area_id: number
  x: number
  y: number
  size: PotSize
  sheltered: boolean
  plants: Plant[]
}

export interface Area {
  id: number
  name: string
  width_ft: number
  depth_ft: number
  sun: Sun
  rain_reaches: boolean
  pots: Pot[]
}

export interface Garden {
  id: number
  name: string
  latitude: number
  longitude: number
  timezone: string
  coins: number
  areas: Area[]
}

export interface Place {
  name: string
  region: string | null
  country: string | null
  latitude: number
  longitude: number
  timezone: string
}

export type GardenCreate = Pick<Garden, 'name' | 'latitude' | 'longitude' | 'timezone'>
export type AreaCreate = Omit<Area, 'id' | 'pots'>
export type AreaPatch = Partial<AreaCreate>
export type PotCreate = Pick<Pot, 'x' | 'y' | 'size'>
export type PotPatch = Partial<PotCreate & Pick<Pot, 'sheltered'>>
export type PlantCreate = Pick<Plant, 'name' | 'stage'> & { variety?: string | null }
export type PlantPatch = Partial<PlantCreate>
export type ProfilePatch = Partial<Omit<ProfileSummary, 'id' | 'display_name' | 'needs_review'>>

export interface TodayPlant {
  id: number
  name: string
  variety: string | null
  stage: Stage
  category: Category
  profile_id: number
  needs_review: boolean
}

export interface TodayPot {
  id: number
  x: number
  y: number
  size: PotSize
  sheltered: boolean
  rest_reason: string | null
  plants: TodayPlant[]
}

export interface TodayArea extends Omit<Area, 'pots'> {
  pots: TodayPot[]
}

export interface Weather {
  temp_min_f: number
  temp_max_f: number
  precip_in: number
  wind_gust_mph: number
}

export interface Quest {
  id: number
  kind: QuestKind
  pot_id: number
  plant_id: number
  title: string
  reason: string
  reward_coins: number
  status: QuestStatus
}

export interface TodayOut {
  garden: Pick<Garden, 'name' | 'coins'>
  day: string
  headline: string | null
  weather: Weather | null
  areas: TodayArea[]
  quests: Quest[]
}

export interface WaterIn {
  answer: 'watered' | 'soil_wet'
  note?: string | null
}

export interface CompleteIn {
  answer: 'done' | 'looks_good' | 'something_off'
  note?: string | null
}

export interface ActionOut {
  log_id: number
  coins_earned: number
  coins: number
  message: string
}

export interface PhotoOut {
  photo_url: string
}

export interface HistoryEntry {
  id: number
  action: LogAction
  note: string | null
  photo_url: string | null
  plant_name: string | null
  created_at: string
}

export interface Yard {
  area_id: number
  x: number
  y: number
  w: number
  h: number
}

export interface Building {
  x: number
  y: number
  w: number
  h: number
  door: [number, number]
}

export interface Layout {
  width: number
  height: number
  rows: string[]
  yards: Yard[]
  cottage: Building
  shop: Building
  shed: Building
  spawn: [number, number]
}

export interface FarmPlant {
  id: number
  name: string
  stage: Stage
  category: Category
}

export interface LastCare {
  action: LogAction
  created_at: string
}

export interface FarmPot {
  id: number
  tile_x: number
  tile_y: number
  size: PotSize
  sheltered: boolean
  plants: FarmPlant[]
  last_care: LastCare | null
  open_quests: string[]
}

export interface CatalogueItem {
  key: string
  name: string
  price: number
  sprite: string
  walkable: boolean
}

export interface Decoration {
  id: number
  item_key: string
  x: number | null
  y: number | null
}

export interface FarmOut {
  coins: number
  layout: Layout
  pots: FarmPot[]
  catalogue: CatalogueItem[]
  decorations: Decoration[]
}

export interface BuyOut {
  coins: number
  decoration: Decoration
}
