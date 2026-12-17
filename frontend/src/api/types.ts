import type { Season } from '../world/season'
import type { ModelId, Outfit, PlantForm, PlantLook } from '../world/types'
import type { SketchAct } from '../world/sketches'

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
  | 'grew'
  | 'photo'
  | 'noticed'
  | 'looked_better'
  | 'looked_same'
  | 'looked_worse'
  | 'picked'
  | 'sown'
  | 'sprouted'
  | 'potted_up'
  | 'planted_out'
  | 'noted'
  | 'fed'
  | 'cutting'
  | 'divided'
  | 'seed_saved'
export type CareAction = Exclude<
  LogAction,
  'stage_changed' | 'grew' | 'photo' | 'noticed' | 'picked' | 'sown' | 'sprouted' | 'potted_up' | 'planted_out' | 'noted'
>
export type Symptom = 'yellow_leaves' | 'drooping' | 'spots' | 'pests' | 'crispy_edges' | 'not_growing'
export type Outcome = 'better' | 'same' | 'worse'

export interface ProfileSummary extends PlantLooks {
  id: number
  display_name: string
  water_interval_days: number
  min_temp_f: number
  max_temp_f: number
  max_wind_mph: number
}

export interface CareProfile extends ProfileSummary {
  species_key: string
  details: Record<string, unknown>
}

export interface Plant {
  id: number
  pot_id: number
  name: string
  variety: string | null
  stage: Stage
  profile: ProfileSummary
}

export interface PlantChanged extends Plant {
  milestone: Celebrated | null
}

export interface Pot {
  id: number
  area_id: number
  x: number
  y: number
  w: number
  h: number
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
  kind: AreaKind | 'ground'
  room: RoomKey | null
  pots: Pot[]
}

export interface Progress {
  xp: number
  level: number
  level_xp: number
  next_level_xp: number
}

export interface Garden extends Progress {
  id: number
  name: string
  latitude: number
  longitude: number
  timezone: string
  place_name: string | null
  coins: number
  outfit: Outfit
  beard: boolean
  season_seen: string | null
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

export type Town = Omit<Place, 'timezone'>

export type GardenCreate = Pick<Garden, 'name' | 'latitude' | 'longitude' | 'timezone' | 'place_name'>
export type GardenPatch = Partial<GardenCreate & Pick<Garden, 'outfit' | 'beard'>>
export type AreaCreate = Omit<Area, 'id' | 'pots' | 'kind' | 'room'> & { kind?: AreaKind; room?: RoomKey | null }
export type AreaPatch = Partial<AreaCreate>
type PotPlace = Pick<Pot, 'x' | 'y' | 'size'> & Partial<Pick<Pot, 'w' | 'h'>>
export type PotCreate = PotPlace & { plant?: PlantCreate }
export type PotPatch = Partial<PotPlace & Pick<Pot, 'sheltered'>>
export type PlantSource =
  | { name: string }
  | { catalogue_key: string }
  | { scientific_name: string; common_name: string | null; inat_id: number }
  | { from_log: number }
export type PlantCreate = PlantSource & Pick<Plant, 'stage'> & { variety?: string | null }
export type PlantPatch = Partial<Pick<Plant, 'name' | 'stage' | 'variety'>>
export type ProfilePatch = Partial<
  Pick<ProfileSummary, 'category' | 'water_interval_days' | 'min_temp_f' | 'max_temp_f' | 'max_wind_mph'>
>

// How a crop is taken: fruit picked as it ripens, leaves cut while the plant grows on, or the whole plant, lifted or
// cut at its base. Null for a plant that gives no harvest.
export type Harvest = 'pick' | 'cut' | 'whole'

// What a growth estimate rests on beyond the plant's typical growing times: the garden's own weather records,
// or seasons guessed from its latitude. Stalled has no date, because that guess puts it more than a year off.
export type ExpectedFooting = 'times' | 'records' | 'seasons' | 'stalled'

export type PropagationMethod = 'cutting' | 'division' | 'seed'

// What extension sources say of each way to make more of the plant; a null method is one no source names for it.
export type Propagation = Record<PropagationMethod, string | null> & { species: string; sources: string[] }

export interface TodayPlant extends PlantLooks {
  id: number
  name: string
  variety: string | null
  stage: Stage
  profile_id: number
  water_interval_days: number
  min_temp_f: number
  max_temp_f: number
  max_wind_mph: number
  scientific_name: string | null
  // The catalogue's growth sources for it, none for a plant the catalogue does not know.
  sources: string[]
  expected: string | null
  expected_footing: ExpectedFooting | null
  harvest: Harvest | null
  // The harvest there is to take today: none from a seedling or a plant standing bare out of season, and fruit once it
  // flowers unless the plant has harvest months.
  harvest_now: Harvest | null
  // Whether harvesting the lot ends the plant: never a perennial, or a plant the catalogue does not know.
  harvest_ends: boolean
  // The months a perennial crops in, as the northern hemisphere has them.
  harvest_months: number[] | null
  propagation: Propagation | null
  // Whether the catalogue says it drops its leaves for winter.
  deciduous: boolean
}

export interface TodayPot {
  id: number
  x: number
  y: number
  w: number
  h: number
  size: PotSize
  sheltered: boolean
  rest_reason: string | null
  next_water_on: string | null
  // The garden day its first live plant was added; no watering is taken before it.
  planted_on: string | null
  last_fed_on: string | null
  plants: TodayPlant[]
}

// A greenhouse's seed trays come as an area of their own, a `nursery`, which Setup never shows.
export interface TodayArea extends Omit<Area, 'pots' | 'kind'> {
  kind: Area['kind'] | 'nursery'
  pots: TodayPot[]
}

export interface Weather {
  temp_min_f: number
  temp_max_f: number
  precip_in: number
  wind_gust_mph: number
}

export type Condition =
  | 'clear'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'heavy_rain'
  | 'snow'
  | 'storm'
  | 'unknown'

export type OutlookNoteKind = 'cold' | 'heat' | 'wind' | 'rain'

export interface OutlookNote {
  kind: OutlookNoteKind
  text: string
}

export interface OutlookDay extends Weather {
  day: string
  sky: Condition | null
  notes: OutlookNote[]
}

// A bed crop the coldest night from tonight on goes below the cold limit of.
export interface ColdCrop {
  key: string
  day: string
  temp_min_f: number
}

export interface Outlook {
  week?: OutlookNote[]
  days: OutlookDay[]
  cold: ColdCrop[]
}

export interface WeatherNow {
  condition: Condition
  temperature_f: number | null
  cloud_cover: number | null
  precipitation_in: number | null
  wind_mph: number | null
  wind_direction_deg: number | null
  is_day: boolean | null
  observed_at: string | null
  dry_days: number | null
  // Yesterday's dominant wind direction, in degrees it blew from.
  yesterday_wind_deg: number | null
}

export type Limit = 'cold' | 'heat' | 'wind'

export interface Quest {
  id: number
  kind: QuestKind
  pot_id: number
  plant_id: number
  title: string
  reason: string
  reward_coins: number
  status: QuestStatus
  // Paid once already: a quest an undo opened again pays nothing for a second answer.
  paid: boolean
  check_back: boolean
  cause: Limit | null
  forecast: string | null
}

export interface TodayOut {
  garden: Pick<Garden, 'name' | 'coins'>
  day: string
  headline: string | null
  weather: Weather | null
  // The low of the night ahead, or without the forecast's hours, today's.
  tonight_low_f: number | null
  areas: TodayArea[]
  quests: Quest[]
}

export interface WaterIn {
  answer: 'watered' | 'soil_wet'
  note?: string | null
  on?: string
}

export interface CompleteIn {
  answer: 'done' | 'looks_good' | 'something_off' | Outcome
  note?: string | null
}

export interface Paid extends Progress {
  coins_earned: number
  coins: number
  xp_earned: number
  leveled_up: boolean
  unlocked: string[]
  message: string
}

export interface ActionOut extends Paid {
  log_id: number
  can_undo: boolean
}

export interface FedOut {
  log_id: number
  can_undo: boolean
  message: string
}

export interface AnswerAllOut extends Paid {
  answered: { quest_id: number; pot_id: number; result: ActionOut }[]
}

export interface ProjectStep {
  label: string
  have: number
  need: number
}

// `in_season` is false for a seasonal project between its seasons; `claimed_on` is when its latest run was claimed.
export interface Project {
  key: string
  name: string
  blurb: string
  season: Season | null
  purse: number
  steps: ProjectStep[]
  complete: boolean
  claimed: boolean
  claimed_on: string | null
  in_season: boolean
}

// The Garden Year: each season's first claimed project, and the pavilion's stage, one for each season kept.
export interface GardenYear {
  stage: number
  seasons: { season: Season; kept_on: string | null }[]
}

export interface ClaimOut extends Paid {
  project: Project
}

export interface GrewPlant {
  plant_id: number
  name: string
  stage: Stage
}

// `count` is the season's harvests, and `picked` the fruit counted in them, or null where none was.
export interface PickedTally {
  plant_id: number
  name: string
  count: number
  picked: number | null
}

export interface WrapUp {
  day: string
  show: boolean
  answered: number
  coins_earned: number
  xp_earned: number
  grew: GrewPlant[]
  picked: PickedTally[]
  tomorrow: string | null
}

export interface HarvestedPlant extends PlantLooks {
  id: number
  name: string
  variety: string | null
  stage: Stage
}

// `harvested` is a plant ended by its last harvest, as "Harvested the lot" does.
export interface Removal {
  on: string
  how: 'harvested' | 'cleared' | 'died'
}

// One plant's harvests in one season, and the area it grew in.
export interface Harvested {
  plant: HarvestedPlant
  place: string
  removed: Removal | null
  count: number
  picked: number | null
  first_on: string
  last_on: string
}

export interface SeasonHarvests {
  season: Season
  start: string
  plants: Harvested[]
}

export interface YearHarvests {
  year: number
  plants: number
  harvests: number
  picked: number | null
  first: { name: string; day: string }
  seasons: SeasonHarvests[]
}

export interface Harvests {
  years: YearHarvests[]
}

// Everything picked, counted by the plant it came from, less what the kitchen has taken. `unit` agrees with `count`.
export interface LarderLine {
  plant_key: string
  name: string
  unit: string
  count: number
  first_picked: string
  last_picked: string
  plant: HarvestedPlant | null
}

// The farm's own shelf holds what its animals give, such as the eggs collected from the henhouse.
export interface Larder {
  shelves: { category: Category | 'farm'; lines: LarderLine[] }[]
  honey: HoneyLine[]
}

// The farm's own honey in the larder, a line per variety: jars the hive made, never picked in the real garden.
export interface HoneyLine {
  variety: HoneyVariety
  count: number
  first_collected: string
  last_collected: string
}

// A method of the kitchen's recipe book: what it takes by larder key, how many of it one batch takes, and its source.
export interface RecipePage {
  key: string
  name: string
  kind: 'dry' | 'pickle' | 'preserve' | 'freeze' | 'infuse' | 'ferment'
  vessel: 'jar' | 'bottle' | 'crock' | 'bunch'
  produce: string
  takes: string[]
  amount: number
  source: { title: string; url: string }
  batches: number
  first_made: string | null
  made: MadeBatch[]
}

// One batch of a method, and the day he logged making it in his real kitchen too, with its photo if he took one.
export interface MadeBatch {
  id: number
  produce: string
  made_on: string
  made_real_on: string | null
  photo_url: string | null
}

export interface RecipeBook {
  methods: RecipePage[]
}

export interface Batch {
  id: number
  method: string
  plant_key: string
  made_on: string
}

// `settled`: every day it rests on was measured and its half of the year is over; `so_far`: that half is not over;
// `gaps`: the half is over but some of its days were never measured.
export interface Frost {
  on: string | null
  state: 'settled' | 'so_far' | 'gaps'
}

export interface FrostYear {
  year: number
  last_spring: Frost
  first_autumn: Frost
  frost_free_days: number | null
}

// `days` of the month's `of` were measured.
export interface AlmanacMonth {
  start: string
  days: number
  of: number
  rain_in: number
  high_f: number
  low_f: number
}

export interface AlmanacWeek {
  start: string
  end: string
  high_f: number
  low_f: number
}

export interface SeasonRecord {
  season: Season
  start: string
  days: number
  rain_in: number
  frost_nights: number
  hot_days: number
  watered: number
  sheltered: number
}

export interface Almanac {
  measured_days: number
  since: string | null
  enough: boolean
  frosts: FrostYear[]
  months: AlmanacMonth[]
  hottest: AlmanacWeek | null
  coldest: AlmanacWeek | null
  seasons: SeasonRecord[]
}

export interface PlantDay {
  name: string
  on: string
}

// What his own records hold for today's date in an earlier year: a plant's best moment of that day, or the first frost
// of that autumn. `photo` is the plant's photo from that day, where one was taken.
export interface Memory {
  kind: 'first_harvest' | 'first_flower' | 'picked' | 'planted_out' | 'sown' | 'photo' | 'first_frost'
  day: string
  years_ago: number
  name: string | null
  place: string | null
  picked: number | null
  low_f: number | null
  photo: string | null
}

// One fact two years both hold, from his own records. `change` is in days for a first (later is positive) and in
// harvests for the total (more is positive). `to_date` is set while the year is under way: harvests then count last
// year's only up to the same date.
export interface Comparison {
  kind: 'first_harvest' | 'first_flower' | 'first_frost' | 'harvests'
  change: number
  name: string | null
  on: string | null
}

export interface YearOnYear {
  year: number
  to_date: string | null
  lines: Comparison[]
}

// The garden's firsts, from its own records. Frost and snow are the cold season's, which turns at midsummer;
// `last_first_frost` is the season before's, given only where every day up to it was measured. The flower and harvest
// are the calendar year's, and `bloom` the soonest flowering the growth outlooks expect, named as closely as they allow.
// `due` are the recent firsts the farm has yet to mark.
export interface Firsts {
  year: number
  first_frost: string | null
  first_snow: string | null
  last_first_frost: string | null
  first_flower: PlantDay | null
  first_harvest: PlantDay | null
  bloom: (PlantDay & { around: string }) | null
  due: DueFirst[]
}

// A first from the last week whose farm moment has not played yet. Frost and snow carry the cold season's year.
export interface DueFirst {
  kind: 'frost' | 'snow' | 'flower' | 'harvest'
  year: number
  on: string
  name: string | null
}

// The book of one calendar year, every line from the garden's own records: a section with nothing kept is null or
// empty. Frosts are given only where every day they rest on was measured; `so_far` is the year still running.
export interface YearBook {
  year: number
  so_far: boolean
  firsts: {
    sown: PlantDay | null
    flower: PlantDay | null
    harvest: PlantDay | null
    last_spring_frost: string | null
    first_autumn_frost: string | null
    first_snow: string | null
  }
  harvest: { plants: number; harvests: number; picked: number | null; crops: YearCrop[] } | null
  weather: {
    days: number
    rain_in: number
    frost_nights: number
    hottest: Reading
    coldest: Reading
    wettest: Reading | null
  } | null
  projects: { key: string; name: string; on: string }[]
  visitors: { kind: string; on: string }[]
}

export interface YearCrop {
  name: string
  harvests: number
  picked: number | null
}

export interface Reading {
  on: string
  value: number
}

// A batch made in the kitchen from the larder (epic #565), in the order it was made: what it is called, the method it
// was made by and what it is kept in, and the colour of what was picked for it.
export interface PantryJar {
  id: number
  name: string
  method: string
  vessel: RecipePage['vessel']
  plant_key: string
  color: string
  made_on: string
  made_real: boolean
}

// A first flower or harvest against the catalogue: its day range from sowing where the sowing day is known, else
// its months. `later` is only as sure as the log, which comes on or after the day itself.
export interface PlantTiming {
  on: string | null
  days: number | null
  books: [number, number] | null
  months: number[] | null
  against: 'earlier' | 'within' | 'later' | 'in_season' | 'out_of_season' | null
}

// `every_days` is the usual gap between watering days, named once the month holds three of them.
export interface WateringMonth {
  start: string
  waterings: number
  every_days: number | null
}

// `day` is how many days since sowing a plant that still grows is today.
export interface PlantCard {
  plant: HarvestedPlant
  place: string
  removed: Removal | null
  sown_on: string | null
  day: number | null
  flowers: PlantTiming
  harvest: PlantTiming
  watering: WateringMonth[]
  harvests: number
  picked: number | null
  frosts_sheltered: number
  sources: string[]
}

export interface PlantCards {
  plants: PlantCard[]
}

export type PostcardKind = 'season' | 'manual' | 'moment'

export interface Postcard {
  id: number
  season: Season
  year: number
  kind: PostcardKind
  caption: string | null
  created_at: string
  photo_url: string
}

export interface PotPhotoOut {
  log_id: number
  photo_url: string
}

export type Milestone =
  | {
      kind: 'first_watered' | 'first_fruit' | 'first_harvest' | 'frost' | 'waterings_50' | 'waterings_100' | 'year'
      day: string
      stage: null
    }
  | { kind: 'first_flower' | 'stage'; day: string; stage: Stage }

export type Celebrated = 'first_flower' | 'first_fruit' | 'first_harvest'

// `count` is how many fruit a pick took, from 1 to 999; a pick of the lot or of a leaf or root crop has none.
export interface PickIn {
  lot: boolean
  count?: number
}

export interface PickedOut {
  log_id: number
  harvests: number
  picked: number | null
  milestone: Celebrated | null
  finished: boolean
  message: string
}

export interface JournalPhoto {
  id: number
  url: string
  day: string
  stage: Stage
}

export interface Named {
  id: number
  name: string
}

// A photo from anywhere in the garden. The plant is the one it names, or the one plant its pot held when it was
// taken; a plant since removed keeps its photos.
export interface AlbumPhoto {
  id: number
  url: string
  thumb_url: string
  day: string
  plant: Named | null
  // A photo of a pot that held several plants then, named after them.
  pot: Named | null
  area: Named | null
  // A photo of a batch made in his real kitchen, by its method's name.
  batch: string | null
}

// `plants`, `pots` and `areas` are every plant, shared pot and area with a photo, for narrowing the list.
export interface PhotosPage {
  photos: AlbumPhoto[]
  next_offset: number | null
  plants: Named[]
  pots: Named[]
  areas: Named[]
}

export type PhotoFilter = { plant?: number; pot?: number; area?: number }

export interface Journal {
  plant: {
    id: number
    pot_id: number
    name: string
    variety: string | null
    species: string
    stage: Stage
    yard: string
    since: string | null
  }
  photos: JournalPhoto[]
  milestones: Milestone[]
  totals: { watered: number; sheltered: number; photos: number; harvests: number; picked: number | null; fed: number }
  threads: CareThread[]
  waterings?: string[]
  parent?: Kin | null
  children?: Kin[]
}

// A plant one pot grew from or gave, and the day the cutting, division or seed was taken.
export interface Kin {
  plant_id: number
  name: string
  method: PropagationMethod
  on: string
  growing: boolean
}

export interface PropagationLog {
  log_id: number
  method: PropagationMethod
  on: string
  plant: PlantLooks & { id: number; name: string; variety: string | null; growing: boolean }
}

export interface CareThread {
  noticed_on: string
  symptom: Symptom
  tip: string
  check_back_on: string
  outcome: Outcome | null
  outcome_on: string | null
  photo: JournalPhoto | null
}

export interface SymptomOut extends CareThread {
  log_id: number
}

export interface HistoryEntry {
  id: number
  action: LogAction
  note: string | null
  photo_url: string | null
  plant_name: string | null
  count: number | null
  countable: boolean
  created_at: string
  can_undo: boolean
}

export interface UndoOut {
  log_ids: number[]
  message: string
}

export type AreaKind = 'balcony' | 'bed' | 'indoor'
export type RoomKey = 'living' | 'kitchen'
export type Light = 'full_sun' | 'part_sun' | 'shade'

export interface PlantLooks {
  category: Category
  catalogue_key: string | null
  model: ModelId | null
  form: PlantForm
  look: PlantLook
  light: Light | null
  notes: string | null
  estimated: boolean
}

export interface CataloguePlant extends Pick<PlantLooks, 'category' | 'model' | 'form' | 'look'> {
  light: Light
  key: string
  name: string
  scientific_name: string
}

export interface OnlinePlant {
  common_name: string | null
  scientific_name: string
  rank: string
  inat_id: number
}

export interface PlantingItem {
  catalogue_key: string
  stage: Stage
  size: PotSize
  w?: number
  h?: number
  count: number
}

export interface Yard {
  area_id: number
  name: string
  kind: AreaKind | 'ground'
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
  greenhouse: Building | null
  spawn: [number, number]
}

export interface FarmPlant extends PlantLooks {
  id: number
  name: string
  stage: Stage
  deciduous: boolean
  scientific_name: string | null
}

export interface LastCare {
  action: LogAction
  created_at: string
}

export interface FarmPot {
  id: number
  tile_x: number
  tile_y: number
  w: number
  h: number
  tiles: [number, number][]
  size: PotSize
  sheltered: boolean
  plants: FarmPlant[]
  last_care: LastCare | null
  open_quests: string[]
  open_quest_kinds: QuestKind[]
  new_milestone: boolean
}

// Its tiles count from the corner of its cottage room.
export interface IndoorPot extends FarmPot {
  room: RoomKey
}

export interface CatalogueItem {
  key: string
  name: string
  price: number
  level: number
  walkable: boolean
  w: number
  h: number
  season: Season | null
}

// A Garden Project's reward piece: earned by claiming the project and never sold.
export interface Landmark extends CatalogueItem {
  project: string
}

// A piece made in the shed from `bundles` bundles of sticks gathered after gales, placed like any and never sold.
export interface MadeItem extends CatalogueItem {
  bundles: number
}

// The past gale days whose sticks still lie under the trees, oldest first, the bundles in the shed not yet made into
// a piece, and the gust in mph that brings sticks down.
export interface Wood {
  lying: string[]
  bundles: number
  gale_mph: number
}

export interface WoodGathered extends Wood {
  gathered: number
}

export interface MadeOut {
  decoration: Decoration
  wood: Wood
}

export interface HomeUpgrade {
  key: string
  name: string
  level: number
  price: number
}

export interface Decoration {
  id: number
  item_key: string
  x: number | null
  y: number | null
  turns: number
  lit: boolean
}

// Where an indoor piece goes: furniture stands on the floor, a rug lies under it, art hangs on a wall and curtains
// over a window.
export type PieceSpot = 'floor' | 'rug' | 'wall' | 'window'

export interface Piece {
  key: string
  name: string
  price: number
  level: number
  spot: PieceSpot
  w: number
  h: number
  // Made at the workshop bench, never sold.
  made: boolean
}

// An indoor piece: stored while `interior` is null, otherwise at a tile inside it, turned `turn` quarters from facing
// south (1 faces east). A wall piece's tile is the floor in front of the wall it hangs on.
export interface Furniture {
  id: number
  item_key: string
  interior: 'cottage' | null
  x: number | null
  y: number | null
  turns: number
}

export interface Tiles {
  x: number
  y: number
  w: number
  h: number
}

// o an old fruit tree, b the brook, k its footbridge, d a pond he dug
export type Feature = [number, number, 'o' | 'b' | 'k' | 'd']

export interface Land {
  key: string
  name: string
  blurb: string
  price: number
  level: number
  owned: boolean
  rect: Tiles
  wild: Tiles
  gap: Tiles | null
  stake: [number, number] | null
  features: Feature[]
  trail: [number, number][]
}

export type LandFuture = 'meadow' | 'pond' | 'woodland'

export interface PlotFuture {
  plot_key: string
  future: LandFuture | null
  sown_on: string | null
}

export interface NativeRegion {
  key: string
  name: string
  sow: number[]
  summary: string
  source: string
}

export type NativeForm =
  | 'coneflower'
  | 'susan'
  | 'blanket'
  | 'blazingstar'
  | 'penstemon'
  | 'lupine'
  | 'milkweed'
  | 'showymilkweed'
  | 'bergamot'
  | 'aster'
  | 'poppy'
  | 'clarkia'
  | 'columbine'
  | 'flax'
  | 'yarrow'
  | 'pickerelweed'
  | 'iris'
  | 'cardinal'
  | 'lobelia'
  | 'arrowhead'
  | 'marigold'
  | 'yerbamansa'

export interface Native {
  symbol: string
  name: string
  latin: string
  bloom: number[]
  colours: string[]
  source: string
  form: NativeForm
}

export type ShrubForm = 'serviceberry' | 'dogwood' | 'redbud' | 'elder' | 'beautyberry' | 'sumac'
export type AutumnColour = 'red' | 'orange' | 'yellow' | 'purple'

// A native shrub or small tree of a woodland edge. `autumn` is the colour its leaves turn, null where no source names it.
export interface Shrub {
  symbol: string
  name: string
  latin: string
  bloom: number[]
  colours: string[]
  fruit: number[]
  fruit_colour: string
  autumn: AutumnColour | null
  evergreen: boolean
  sources: string[]
  form: ShrubForm
}

export interface Restoration {
  region: NativeRegion | null
  natives: Native[]
  pond_edge: Native[]
  shrubs: Shrub[]
  sow_now: boolean
  plots: PlotFuture[]
}

export type LandscapeLayer = 'ground' | 'plant' | 'edge_n' | 'edge_w'

export interface Material {
  key: string
  name: string
  layer: 'ground' | 'path' | 'edge' | 'plant'
  price: number
}

export interface LandscapeTile {
  x: number
  y: number
  layer: LandscapeLayer
  kind: string
}

export interface Landscaped {
  coins: number
  spent: number
}

// One row per kind: the farm's first meeting, and how often he has seen it in his real garden.
export interface Sighting {
  kind: string
  first_seen_at: string | null
  real_count: number
  real_last_seen_on: string | null
  real_photo_url: string | null
}

export type Tally = Record<string, number>

export interface VisitorCount {
  id: number
  counted_on: string
  seconds: number
  tally: Tally
}

export interface SeasonCount {
  year: number
  counts: number
  days: number
  visitors: number
  kinds: Tally
}

export interface CountsBySeason {
  season: Season
  now: SeasonCount
  before: SeasonCount
}

// An act he watched a visitor do, with the stored temperature of that hour and the rain of that day.
export interface Sketch {
  visitor_key: string
  act: SketchAct
  seen_at: string
  temp_f: number | null
  precip_in: number | null
}

export type BroodPhase = 'egg' | 'caterpillar' | 'chrysalis' | 'emerged'

// Eggs a butterfly laid on one of his plants on the farm, and what they have become: the farm's own, never real care.
export interface Brood {
  id: number
  kind: string
  plant_id: number | null
  pot_id: number | null
  laid_on: string
  phase: BroodPhase
  emerged_on: string | null
}

// The squares one planting covers from the bed's corner in its unturned frame, and how many plants grow there.
export interface BedPlanting {
  plant_id: number
  x: number
  y: number
  w: number
  h: number
  count: number
  sown_on: string | null
  planted_out_on: string | null
}

// A vegetable bed: a decoration on the farm and the pot its plantings share. `w` and `h` are its size unturned,
// `max_w` and `max_h` the size bought.
export interface FarmBed {
  decoration_id: number
  pot_id: number
  area_id: number
  name: string
  sun: Sun
  w: number
  h: number
  max_w: number
  max_h: number
  plantings: BedPlanting[]
  // Set on the farm's trial bed, which holds no plant of the garden's.
  trial: Trial | null
}

// A catalogue plant tried in the farm's trial bed, grown on the garden's own weather: never one of the garden's plants.
// `stage` is null until it is up; `grown_days` of its `days` since it went in grew in full. `stress` is every stored day
// since it went in past one of its catalogue limits, oldest first, and `stressed` today's first.
export interface TrialPlanting extends Pick<Crop, 'name' | 'category' | 'model' | 'form' | 'look'> {
  id: number
  catalogue_key: string
  x: number
  y: number
  w: number
  h: number
  count: number
  sown_on: string | null
  planted_out_on: string | null
  up_on: string
  stage: Stage | null
  days: number
  grown_days: number
  expected: string | null
  stress: TrialStress[]
  stressed: Limit | null
  // Set once it reaches harvest age, drawn from its own milestones and the stored days that went past its limits.
  verdict: TrialVerdict | null
  reasons: string[]
}

export type TrialVerdict = 'well' | 'slow' | 'cold' | 'heat' | 'wind' | 'unfinished'

// A trial he ended, kept as the farm's. `look` is null for a plant since gone from the catalogue.
export interface TrialRecord extends Pick<TrialPlanting, 'id' | 'catalogue_key' | 'name' | 'count' | 'sown_on' | 'planted_out_on' | 'reasons'> {
  model: ModelId | null
  form: PlantForm | null
  look: PlantLook | null
  ended_on: string
  verdict: TrialVerdict
}

// A day's low, high or strongest gust, `figure`, past the trial's limit, `bound`.
export interface TrialStress {
  on: string
  limit: Limit
  figure: number
  bound: number
}

export interface Trial {
  plantings: TrialPlanting[]
}

export interface TrialPlantingIn {
  catalogue_key: string
  x: number
  y: number
  w: number
  h: number
  start: 'sow' | 'plant_out'
}

export interface Crop {
  key: string
  name: string
  category: Category
  model: ModelId | null
  form: PlantForm
  look: PlantLook
  per_square: number
  span: number
  min_temp_f: number
  family: string | null
}

export interface PlantOutIn {
  decoration_id: number
  x: number
  y: number
  w: number
  h: number
}

// A crop planned for a block of a bed's squares in a coming season: his intention only, never a plant of the garden's.
export interface PlanItem {
  id: number
  season: string
  decoration_id: number
  catalogue_key: string
  x: number
  y: number
  w: number
  h: number
  count: number
}

export type PlanItemIn = Pick<PlanItem, 'decoration_id' | 'catalogue_key' | 'x' | 'y' | 'w' | 'h'>

// A crop his beds grew on these squares, by the day it was sown or planted out.
export interface Grown extends Pick<PlanItem, 'decoration_id' | 'catalogue_key' | 'x' | 'y' | 'w' | 'h'> {
  name: string
  family: string
  started: string
  season: string
}

// The seasons open to plan, the one under way first, each by the day it starts. A crop family should not come back to
// the same squares for `rotation.years` years, by `rotation.source`.
export interface Plans {
  seasons: { key: string; starts: string }[]
  items: PlanItem[]
  rotation: { years: number; source: string; grown: Grown[] }
}

export interface PlantingIn {
  catalogue_key: string
  x: number
  y: number
  w: number
  h: number
  start: 'sow' | 'plant_out'
  on: string
}

export interface FarmOut extends Progress {
  coins: number
  outfit: Outfit
  beard: boolean
  layout: Layout
  pots: FarmPot[]
  indoor_pots: IndoorPot[]
  catalogue: CatalogueItem[]
  landmarks: Landmark[]
  made: MadeItem[]
  wood: Wood
  decorations: Decoration[]
  beds: FarmBed[]
  home_level: number
  // How many of each kind of animal the farm has, the cat it started with included.
  animals: Record<string, number>
  home: HomeUpgrade[]
  land: Land[]
  landscape: LandscapeTile[]
  landscaping: Material[]
  pieces: Piece[]
  furniture: Furniture[]
  greenhouse: Greenhouse
  // The cuttings rooting in jars on the kitchen sill, newest first.
  rooting: PropagationLog[]
  // Whether this season's wreath, made at the workshop, hangs on the cottage door, and how many bunches hang on the
  // shed's drying rack, drying or tied.
  door_wreath: boolean
  hung_bunches: number
}

export type SowingPhase = 'sown' | 'sprouted' | 'ready'

// Seeds in a run of tray cells. The expected days are the catalogue's estimates, null where it has no numbers;
// `growth` runs from 0 as they come up to 1 when they are ready to pot up; `spacing` is how they go into a vegetable
// bed's squares, null where they are not a bed crop.
export interface Sowing {
  plant_id: number
  name: string
  variety: string | null
  category: Category
  first_cell: number
  cells: number
  sown_on: string
  sprouted_on: string | null
  light: Light | null
  spread_in: number | null
  spacing: Pick<Crop, 'per_square' | 'span'> | null
  sprouts_on: string | null
  ready_on: string | null
  phase: SowingPhase
  growth: number
}

// A seed tray is a pot in the greenhouse; `slot` is its place on the benches.
export interface Tray {
  id: number
  slot: number
  sowings: Sowing[]
}

export interface Greenhouse extends HomeUpgrade {
  cells: number
  columns: number
  benches: number
  trays: Tray[]
}

// Seed he saved, labelled with the day and the plant; viability is how many years such seed typically keeps.
export interface SeedPacket {
  log_id: number
  saved_on: string
  parent: PropagationLog['plant']
  viability: { low: number; high: number; sources: string[] } | null
  sown: number
}

export interface SowIn {
  catalogue_key?: string
  packet?: number
  variety?: string | null
  cells: number
  sown_on?: string
}

// `measured` is the frost the calendar rests on, from a year measured through; `on` is the same day in its season.
// `none`: the measured years held no frost. `unknown`: no half of a year has been measured through yet.
export interface FrostLine {
  state: 'dated' | 'none' | 'unknown'
  measured: string | null
  on: string | null
}

// Sowing dates from his frosts and the catalogue's day counts, null where either is missing. `short`: the days to
// `crop` run past the first frost even when sown the day after the last, so there is no outdoor window.
export interface SowingRow {
  key: string
  name: string
  scientific_name: string
  growing: boolean
  sow_indoors: string | null
  transplant: string | null
  direct_from: string | null
  direct_until: string | null
  short: boolean
  germinate_days: [number, number]
  transplant_days: [number, number] | null
  crop_days: [number, number] | null
  crop: 'harvest' | 'flower' | null
  sources: string[]
}

// One finding from his last season, with the counts it rests on.
export interface Lesson {
  kind: 'places' | 'pace' | 'timing' | 'looked' | 'weather'
  finding: string
  numbers: string[]
  source: string | null
}

export interface SeasonLessons {
  season: Season
  start: string
  lessons: Lesson[]
}

export interface SowingCalendar {
  season: number
  spring: FrostLine
  autumn: FrostLine
  rows: SowingRow[]
}

export type Access = 'local' | 'paired' | 'none'

export interface AccessOut {
  access: Access
}

// `on_laptop` is true on the laptop's own listener, whether or not this browser has the laptop's rights there.
// `read_pass` comes with those rights only (api/laptop.ts).
export interface Asking extends AccessOut {
  on_laptop: boolean
  read_pass?: string
}

// `key` is absent for a browser that already had the laptop's rights and keeps the key it has.
export interface Opened extends AccessOut {
  key?: string
}

export interface PairingCode {
  id: number
  code: string
  expires_in: number
}

export interface CodeLeft {
  expires_in: number | null
  code_works: boolean
}

export interface PhoneSetup {
  url: string | null
  fingerprint: string
}

export interface PairedDevice {
  id: number
  name: string
  created_at: string
  last_seen: string
  expired: boolean
}

export interface PushOut {
  public_key: string
  subscribed: string[]
  refused: string[]
}

export interface UpgradeHomeOut {
  coins: number
  home_level: number
}

export interface BuyOut {
  coins: number
  decoration: Decoration
}

export interface BuyPieceOut {
  coins: number
  furniture: Furniture
}

export interface LandBought {
  coins: number
  key: string
}

export interface Hive {
  honey: number
  holds: number
  jars: number
  blooms: number
  daily: number
  flying_today: boolean
  flight_f: number
  source: string
  blend: Partial<Record<HoneyVarietyKey, number>>
  variety: HoneyVariety
}

export type HoneyVarietyKey = 'citrus_blossom' | 'herb' | 'wildflower'

// A honey named for the blooms most of it came from, with its sourced note.
export interface HoneyVariety {
  key: HoneyVarietyKey
  name: string
  note: string
  source: string
}

export interface HoneyCollected extends Hive {
  taken: number
  taken_variety: HoneyVariety | null
}

// The workshop: what is in flower on the farm to gather today, the basket of bunches not yet pressed, and the press.
export type GatherKind = 'pot' | 'plot'
export type BunchPlant = PlantLooks & { deciduous: boolean }

export interface GatherSource {
  kind: GatherKind
  id: number
  name: string
  plot_key: string | null
  plant: BunchPlant | null
  gathered: boolean
}

export interface Bunch {
  id: number
  name: string
  gathered_on: string
  plant: BunchPlant | null
}

export interface Pressing {
  id: number
  bunch: Bunch
  started_on: string
  ready_on: string
  days_left: number
  ready: boolean
}

// Pressings mounted in a frame: the wall piece `furniture_id`, in the shed or hung in the cottage.
export interface PressedFrame {
  id: number
  furniture_id: number
  made_on: string
  flowers: Bunch[]
}

export interface Workshop {
  sources: GatherSource[]
  basket: Bunch[]
  pressings: Pressing[]
  frames: PressedFrame[]
  press_days: number
  source: string
}

// A beeswax candle poured at the bench: curing until `ready_on`, then set out as the farm piece `decoration_id`.
export interface Candle {
  id: number
  poured_on: string
  ready_on: string
  ready: boolean
  decoration_id: number | null
}

// The wax of every jar of honey he has collected, `wax_per_pound` of its weight, less what his candles took.
export interface Candles {
  jars: number
  wax_oz: number
  candle_oz: number
  wax_per_pound: number
  candles: Candle[]
  source: string
}

// The shed's drying rack: the basket's bunches that dry well hung, what hangs drying, and the wreaths and hanging bunches
// made from them. `season` is a season's key, like "2026-autumn"; `wreath` is the current season's, on the cottage door.
export type DriedKind = 'wreath' | 'bunch'

export interface Drying {
  id: number
  bunch: Bunch
  hung_on: string
  ready_on: string
  days_left: number
  ready: boolean
}

export interface DriedPiece {
  id: number
  kind: DriedKind
  season: string
  made_on: string
  flowers: string[]
}

export interface Rack {
  dries: number[]
  dryings: Drying[]
  pieces: DriedPiece[]
  wreath: DriedPiece | null
  season: string
  dry_days: number
  source: string
}

// A kind of farm animal, how many the farm has and the most it takes, with what the shop says once it has them all.
export interface Animal {
  key: string
  name: string
  price: number
  level: number
  cap: number
  home: number
  plenty: string
  owned: number
}

// A night at the shed this past week: whether a field mouse came and whether a cat caught it.
export interface MouseNight {
  night: string
  mouse: boolean
  caught: boolean
}

export interface Animals {
  animals: Animal[]
  // The past week's nights, last night first, and whether a mouse comes by the shed this evening.
  mice: { cats: number; catch: number; nights: MouseNight[]; caught: number; tonight: boolean }
}

// The placed henhouse: the eggs in its nest boxes, the eggs collected into the larder, and today's real day length with
// the eggs a day of it gives.
export interface Coop {
  eggs: number
  holds: number
  collected: number
  hens: number
  daylight: number
  daily: number
  steady_hours: number
  source: string
}

export interface EggsCollected extends Coop {
  taken: number
}

export interface NightHour {
  at: string
  temp_f: number
  gust_mph: number
}

// The kept night hours since the moth sheet went out, on the garden's wall clock.
export interface MothSheet {
  since: string
  hours: NightHour[]
}
