import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import type {
  Animals,
  AccessOut,
  ClaimOut,
  Almanac,
  Firsts,
  Asking,
  Area,
  Brood,
  CodeLeft,
  CountsBySeason,
  VisitorCount,
  Decoration,
  Furniture,
  Harvests,
  Larder,
  Workshop,
  Candle,
  Candles,
  Rack,
  RecipeBook,
  PhotosPage,
  Project,
  LandBought,
  Landscaped,
  PickedOut,
  PushOut,
  PlantChanged,
  PlantCards,
  Pot,
  Propagation,
  Sighting,
  Sketch,
  UndoOut,
  UpgradeHomeOut,
  BuyPieceOut,
  Postcard,
  Restoration,
  ActionOut,
  BuyOut,
  CareProfile,
  CataloguePlant,
  FarmOut,
  Feature,
  Greenhouse,
  IndoorPot,
  Journal,
  Garden,
  GardenYear,
  HistoryEntry,
  Land,
  LastCare,
  OnlinePlant,
  PairedDevice,
  PairingCode,
  Place,
  PotPhotoOut,
  SeasonLessons,
  Sowing,
  SowingCalendar,
  SowingRow,
  Stage,
  SymptomOut,
  ProfileSummary,
  TodayOut,
  Town,
  Outlook,
  WeatherNow,
  WrapUp,
  YearBook,
  Yard,
} from '../api/types'

const fruitless = { fruit_shape: 'none', fruit_color: null, fruit_unripe_color: null, fruit_size: null } as const

const basil: ProfileSummary = {
  id: 1,
  display_name: 'Basil',
  category: 'leafy_herb',
  water_interval_days: 2,
  min_temp_f: 50,
  max_temp_f: 95,
  max_wind_mph: 35,
  catalogue_key: 'basil',
  model: 'basil',
  form: 'bushy_herb',
  look: {
    leaf: 'oval',
    leaf_color: '#4f9a3a',
    leaf_size: 1.3,
    height_in: 18,
    spread_in: 14,
    density: 0.8,
    flower_shape: 'spike',
    flower_color: '#f2eef2',
    ...fruitless,
  },
  light: 'full_sun',
  notes: 'Pinch the tips to keep it bushy and harvest before it flowers.',
  estimated: false,
}
const tomato: ProfileSummary = {
  ...basil,
  id: 2,
  display_name: 'Tomato',
  category: 'fruiting',
  max_wind_mph: 30,
  catalogue_key: 'tomato',
  model: 'tomato',
  form: 'staked_vine',
  look: {
    leaf: 'compound',
    leaf_color: '#4f8a3c',
    leaf_size: 1,
    height_in: 48,
    spread_in: 20,
    density: 0.7,
    flower_shape: 'star',
    flower_color: '#f2c230',
    fruit_shape: 'round',
    fruit_color: '#d8322a',
    fruit_unripe_color: '#7fae4a',
    fruit_size: 0.8,
  },
  notes: 'Stake it early and water deeply and evenly to avoid cracked fruit.',
}
const marigold: ProfileSummary = {
  ...basil,
  id: 3,
  display_name: 'Marigold',
  category: 'flowering',
  min_temp_f: 40,
  catalogue_key: 'marigold',
  model: 'marigold',
  form: 'flower_clump',
  look: {
    leaf: 'compound',
    leaf_color: '#4c8a3a',
    leaf_size: 0.8,
    height_in: 24,
    spread_in: 16,
    density: 0.8,
    flower_shape: 'pom',
    flower_color: '#f59a1b',
    ...fruitless,
  },
  notes: 'Deadhead spent blooms for more flowers.',
}
const aloe: ProfileSummary = {
  ...basil,
  id: 4,
  display_name: 'Aloe',
  category: 'succulent',
  water_interval_days: 14,
  max_temp_f: 105,
  max_wind_mph: 40,
  catalogue_key: 'aloe-vera',
  model: 'aloe',
  form: 'rosette_succulent',
  look: {
    leaf: 'succulent',
    leaf_color: '#7fa36a',
    leaf_size: 1.2,
    height_in: 18,
    spread_in: 18,
    density: 0.6,
    flower_shape: 'spike',
    flower_color: '#f0a030',
    ...fruitless,
  },
  notes: 'Water deeply, and only when the soil is dry.',
}
const rosemary: ProfileSummary = {
  ...basil,
  id: 5,
  display_name: 'Rosemary',
  category: 'shrub',
  water_interval_days: 7,
  min_temp_f: 20,
  max_wind_mph: 45,
  catalogue_key: 'rosemary',
  model: 'rosemary',
  form: 'upright_shrub',
  look: {
    leaf: 'needle',
    leaf_color: '#4a6f52',
    leaf_size: 0.6,
    height_in: 30,
    spread_in: 24,
    density: 0.7,
    flower_shape: 'star',
    flower_color: '#8aa0d8',
    ...fruitless,
  },
  notes: 'Water only when the top inch is dry; it hates wet feet.',
}
const cutting: ProfileSummary = {
  id: 6,
  display_name: 'Mystery cutting',
  category: 'generic',
  water_interval_days: 3,
  min_temp_f: 40,
  max_temp_f: 95,
  max_wind_mph: 30,
  catalogue_key: null,
  model: null,
  form: 'bushy_herb',
  look: {
    leaf: 'round',
    leaf_color: '#5f9446',
    leaf_size: 1,
    height_in: 14,
    spread_in: 14,
    density: 0.7,
    flower_shape: 'none',
    flower_color: null,
    ...fruitless,
  },
  light: null,
  notes: null,
  estimated: true,
}

export const demoGarden: Garden = {
  id: 1,
  name: 'Demo garden',
  latitude: 40.0,
  longitude: -100.0,
  timezone: 'America/Chicago',
  place_name: 'Demo Town, Nebraska',
  coins: 120,
  xp: 120,
  level: 2,
  level_xp: 30,
  next_level_xp: 136,
  outfit: 'everyday',
  beard: true,
  season_seen: null,
  areas: [
    {
      id: 1,
      name: 'Front yard',
      width_ft: 6,
      depth_ft: 4,
      sun: 'S',
      rain_reaches: true,
      kind: 'balcony',
      room: null,
      pots: [
        {
          id: 1,
          area_id: 1,
          x: 0,
          y: 0,
          w: 1,
          h: 1,
          size: 'M',
          sheltered: false,
          plants: [{ id: 1, pot_id: 1, name: 'Basil', variety: 'Genovese', stage: 'growing', profile: basil }],
        },
        {
          id: 2,
          area_id: 1,
          x: 2,
          y: 1,
          w: 1,
          h: 1,
          size: 'L',
          sheltered: false,
          plants: [
            { id: 2, pot_id: 2, name: 'Tomato', variety: 'Cherry', stage: 'blooming', profile: tomato },
            { id: 3, pot_id: 2, name: 'Marigold', variety: null, stage: 'seedling', profile: marigold },
          ],
        },
        {
          id: 3,
          area_id: 1,
          x: 4,
          y: 2,
          w: 1,
          h: 1,
          size: 'S',
          sheltered: false,
          plants: [{ id: 4, pot_id: 3, name: 'Aloe', variety: null, stage: 'dormant', profile: aloe }],
        },
      ],
    },
    {
      id: 2,
      name: 'Balcony',
      width_ft: 4,
      depth_ft: 3,
      sun: 'E',
      rain_reaches: false,
      kind: 'balcony',
      room: null,
      pots: [
        {
          id: 4,
          area_id: 2,
          x: 1,
          y: 0,
          w: 1,
          h: 1,
          size: 'M',
          sheltered: true,
          plants: [{ id: 5, pot_id: 4, name: 'Rosemary', variety: null, stage: 'growing', profile: rosemary }],
        },
        {
          id: 5,
          area_id: 2,
          x: 3,
          y: 2,
          w: 1,
          h: 1,
          size: 'S',
          sheltered: true,
          plants: [{ id: 6, pot_id: 5, name: 'Mystery cutting', variety: null, stage: 'seedling', profile: cutting }],
        },
        { id: 6, area_id: 2, x: 0, y: 2, w: 1, h: 1, size: 'S', sheltered: false, plants: [] },
      ],
    },
  ],
}

export const demoPlaces: Place[] = [
  {
    name: 'Demo Town',
    region: 'Nebraska',
    country: 'United States',
    latitude: 40.0,
    longitude: -100.0,
    timezone: 'America/Chicago',
  },
  { name: 'Demo Springs', region: null, country: null, latitude: 40.0, longitude: -100.0, timezone: 'America/Chicago' },
]

export const fictionalTown: Town = {
  name: 'Fernhollow',
  region: 'Lowmarsh',
  country: 'Fictionland',
  latitude: 40.02,
  longitude: -100.04,
}

export const demoProfile: CareProfile = {
  ...basil,
  species_key: 'basil',
  details: {
    light: 'Six or more hours of direct sun.',
    feeding: 'A light liquid feed every two weeks.',
    stages: 'Grows fast in warm weather and flowers in midsummer.',
    harvest: 'Pinch the tips often to keep it bushy.',
    pests: 'Watch for aphids under the leaves.',
    notes: 'Bring it inside before the first cold night.',
  },
}

const restReasons: Partial<Record<number, string>> = { 3: 'You found the soil still wet.' }
const expectations: Partial<Record<number, string>> = { 2: 'first fruit around July 20' }
const harvests: Partial<Record<string, 'pick' | 'cut'>> = { tomato: 'pick', basil: 'cut', rosemary: 'cut' }
export const basilPropagation: Propagation = {
  species: 'Ocimum basilicum',
  cutting: 'Roots easily from shoot-tip cuttings.',
  division: null,
  seed: 'Sown from seed indoors on a sunny windowsill.',
  sources: [
    'https://www.purdue.edu/hla/sites/yardandgarden/propagate-herbs-now-for-yearlong-enjoyment/',
    'https://www.rhs.org.uk/propagation/propagating-herbs',
  ],
}

export const unseen = { real_count: 0, real_last_seen_on: null, real_photo_url: null }

const uncounted = (year: number) => ({ year, counts: 0, days: 0, visitors: 0, kinds: {} })
export const noCounts: CountsBySeason = { season: 'winter', now: uncounted(2025), before: uncounted(2024) }

export const demoToday: TodayOut = {
  garden: { name: demoGarden.name, coins: demoGarden.coins },
  day: '2026-06-15',
  headline: 'Windy today',
  weather: { temp_min_f: 58, temp_max_f: 84, precip_in: 0, wind_gust_mph: 34 },
  tonight_low_f: 58,
  areas: demoGarden.areas.map(({ pots, ...area }) => ({
    ...area,
    pots: pots.map(({ area_id, plants, ...pot }) => ({
      ...pot,
      rest_reason: restReasons[pot.id] ?? null,
      next_water_on: null,
      planted_on: null,
      last_fed_on: null,
      plants: plants.map(({ pot_id, profile, ...plant }) => {
        const { id, display_name, ...looks } = profile
        const expected = expectations[plant.id] ?? null
        const harvest = harvests[looks.catalogue_key ?? ''] ?? null
        return {
          ...plant,
          ...looks,
          profile_id: id,
          scientific_name: null,
          sources: [],
          expected,
          expected_footing: expected ? ('times' as const) : null,
          harvest,
          harvest_now: plant.stage === 'seedling' || (harvest === 'pick' && plant.stage !== 'blooming') ? null : harvest,
          harvest_ends: false,
          harvest_months: null,
          propagation: looks.catalogue_key === 'basil' ? basilPropagation : null,
          deciduous: false,
        }
      }),
    })),
  })),
  quests: [
    {
      id: 1,
      kind: 'water',
      pot_id: 1,
      plant_id: 1,
      title: 'Water the Basil',
      reason: 'The Basil is due for water. Check the soil first.',
      reward_coins: 10,
      status: 'open',
      paid: false,
      check_back: false,
      cause: null,
      forecast: null,
    },
    {
      id: 3,
      kind: 'protect',
      pot_id: 2,
      plant_id: 2,
      title: 'Shelter the Tomato',
      reason: 'Gusts of 34 mph today, it suffers above 30 mph.',
      reward_coins: 15,
      status: 'open',
      paid: false,
      check_back: false,
      cause: 'wind',
      forecast: 'Gusts of 34 mph today',
    },
    {
      id: 4,
      kind: 'bring_out',
      pot_id: 4,
      plant_id: 5,
      title: 'Bring the Rosemary back out',
      reason: 'The forecast is clear for the next three days.',
      reward_coins: 10,
      status: 'open',
      paid: false,
      check_back: false,
      cause: null,
      forecast: null,
    },
    {
      id: 5,
      kind: 'look_in',
      pot_id: 2,
      plant_id: 3,
      title: 'Look in on the Marigold',
      reason: 'How does the Marigold look today?',
      reward_coins: 5,
      status: 'open',
      paid: false,
      check_back: false,
      cause: null,
      forecast: null,
    },
    {
      id: 2,
      kind: 'water',
      pot_id: 2,
      plant_id: 2,
      title: 'Water the Tomato',
      reason: 'The Tomato is due for water. Check the soil first.',
      reward_coins: 10,
      status: 'done',
      paid: false,
      check_back: false,
      cause: null,
      forecast: null,
    },
  ],
}

export const demoCode: PairingCode = { id: 1, code: '482913', expires_in: 300 }

export const demoPhoneSetup = { url: 'https://garden-laptop.local:5181', fingerprint: 'AB:CD:00:01:02:03:04:05:06:07:08:09:0A:0B:0C:0D:0E:0F:10:11:12:13:14:15:16:17:18:19:1A:1B:1C:1D' }

export const demoPush: PushOut = { public_key: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', subscribed: [], refused: [] }

export const demoDevices: PairedDevice[] = [
  { id: 1, name: 'Safari on iPhone', created_at: '2026-06-10T18:00:00Z', last_seen: '2026-06-15T08:30:00Z', expired: false },
]

export const demoBrowsers: PairedDevice[] = [
  { id: 1, name: 'Chrome on Mac', created_at: '2026-06-01T18:00:00Z', last_seen: '2026-06-15T08:30:00Z', expired: false },
]

export const demoAction: ActionOut = {
  log_id: 7,
  can_undo: true,
  coins_earned: 10,
  coins: 130,
  xp_earned: 10,
  xp: 130,
  level: 2,
  level_xp: 40,
  next_level_xp: 136,
  leveled_up: false,
  unlocked: [],
  message: 'Nice work. +10 coins.',
}

export const demoThread: SymptomOut = {
  log_id: 9,
  noticed_on: '2026-06-15',
  symptom: 'yellow_leaves',
  tip: 'Yellowing, especially on lower leaves, can come from soggy soil or a plant that is getting hungry.',
  check_back_on: '2026-06-18',
  outcome: null,
  outcome_on: null,
  photo: null,
}

export const demoJournal: Journal = {
  plant: { id: 2, pot_id: 2, name: 'Tomato', variety: 'Cherry', species: 'Tomato', stage: 'blooming', yard: 'Balcony', since: '2026-05-01' },
  photos: [],
  milestones: [],
  totals: { watered: 12, sheltered: 0, photos: 0, harvests: 3, picked: null, fed: 0 },
  threads: [],
  waterings: [],
}

export const demoPhoto: Pick<PotPhotoOut, 'photo_url'> = { photo_url: '/media/demo.jpg' }

export const demoHistory: HistoryEntry[] = [
  {
    id: 6,
    action: 'watered',
    note: null,
    photo_url: null,
    plant_name: null,
    count: null,
    countable: false,
    created_at: '2026-06-15T13:05:00Z',
    can_undo: false,
  },
  {
    id: 4,
    action: 'looked_off',
    note: 'Yellow lower leaves.',
    photo_url: demoPhoto.photo_url,
    plant_name: 'Tomato',
    count: null,
    countable: false,
    created_at: '2026-06-12T23:40:00Z',
    can_undo: false,
  },
  {
    id: 2,
    action: 'stage_changed',
    note: 'blooming',
    photo_url: null,
    plant_name: 'Tomato',
    count: null,
    countable: false,
    created_at: '2026-06-10T15:00:00Z',
    can_undo: false,
  },
]

const yards: Yard[] = [
  { x: 5, y: 9, w: 6, h: 4 },
  { x: 17, y: 9, w: 4, h: 3 },
].map((cells, index) => {
  const { id, name, kind } = demoGarden.areas[index]
  return { area_id: id, name, kind, ...cells }
})
const lastCare: Partial<Record<number, LastCare>> = {
  1: { action: 'watered', created_at: '2026-06-13T14:10:00Z' },
  2: { action: 'watered', created_at: '2026-06-15T13:05:00Z' },
  3: { action: 'soil_wet', created_at: '2026-06-14T13:20:00Z' },
  4: { action: 'sheltered', created_at: '2026-06-11T22:30:00Z' },
  5: { action: 'sheltered', created_at: '2026-06-14T23:15:00Z' },
}
const openQuests = (potId: number) => {
  const open = demoToday.quests.filter((quest) => quest.pot_id === potId && quest.status === 'open')
  return {
    open_quests: open.map((quest) => quest.title),
    open_quest_kinds: open.map((quest) => quest.kind),
    new_milestone: false,
  }
}
// Houseplants in the cottage, their tiles counting from the corner of their room.
const indoorPot = (id: number, room: IndoorPot['room'], size: IndoorPot['size'], name: string, profile: ProfileSummary, water = false): IndoorPot => {
  const { category, catalogue_key, model, form, look, light, notes, estimated } = profile
  return {
    id,
    room,
    tile_x: 0,
    tile_y: 0,
    w: 1,
    h: 1,
    tiles: [[0, 0]],
    size,
    sheltered: false,
    plants: [{ id, name, stage: 'growing', category, catalogue_key, model, form, look, light, notes, estimated, deciduous: false, scientific_name: null }],
    last_care: null,
    open_quests: water ? [`Water the ${name}`] : [],
    open_quest_kinds: water ? ['water'] : [],
    new_milestone: false,
  }
}

// The land around the demo garden, none of it bought yet.
export const demoLand: Land[] = [
  {
    key: 'east_meadow',
    name: 'East Meadow',
    blurb: 'Open grass past the trees, east of the shop.',
    price: 800,
    level: 5,
    owned: false,
    rect: { x: 38, y: 2, w: 12, h: 26 },
    wild: { x: 40, y: 2, w: 10, h: 24 },
    gap: { x: 38, y: 5, w: 2, h: 3 },
    stake: [37, 6],
    features: [],
    trail: [],
  },
  {
    key: 'south_orchard',
    name: 'South Orchard Corner',
    blurb: 'Grass below the yards, with three old fruit trees.',
    price: 2000,
    level: 10,
    owned: false,
    rect: { x: 2, y: 28, w: 28, h: 10 },
    wild: { x: 2, y: 30, w: 26, h: 8 },
    gap: { x: 15, y: 28, w: 3, h: 2 },
    stake: [16, 27],
    features: [
      [5, 33, 'o'],
      [9, 31, 'o'],
      [11, 35, 'o'],
    ],
    trail: [],
  },
  {
    key: 'brook_clearing',
    name: 'Brook Clearing',
    blurb: 'The far corner, where a shallow brook runs under a footbridge.',
    price: 3400,
    level: 16,
    owned: false,
    rect: { x: 30, y: 28, w: 20, h: 10 },
    wild: { x: 32, y: 30, w: 18, h: 8 },
    gap: { x: 33, y: 28, w: 3, h: 2 },
    stake: [34, 27],
    features: [
      ...[33, 34, 36, 37, 38, 39].map((y): Feature => [43, y, 'b']),
      [43, 35, 'k'],
      ...[44, 45, 46, 47, 48, 49, 50, 51].map((x): Feature => [x, 33, 'b']),
    ],
    trail: [],
  },
]

// The map the backend's build_layout draws for the demo garden's two areas.
export const demoGreenhouse: Greenhouse = {
  key: 'greenhouse',
  name: 'Glass greenhouse',
  level: 6,
  price: 900,
  cells: 24,
  columns: 6,
  benches: 8,
  trays: [],
}

function sowing(
  plant_id: number,
  name: string,
  category: Sowing['category'],
  first_cell: number,
  cells: number,
  more: Partial<Sowing> = {},
): Sowing {
  return {
    plant_id,
    name,
    variety: null,
    category,
    first_cell,
    cells,
    sown_on: '2026-01-01',
    sprouted_on: null,
    light: 'full_sun',
    spread_in: 20,
    spacing: null,
    sprouts_on: null,
    ready_on: null,
    phase: 'sown',
    growth: 0,
    ...more,
  }
}

export const demoAnimals: Animals = {
  animals: [
    { key: 'cat', name: 'Cat', price: 700, level: 8, cap: 2, home: 1, plenty: 'Two cats have the farm covered.', owned: 1 },
  ],
  mice: {
    cats: 1,
    catch: 0.6,
    caught: 2,
    nights: ['2026-05-02', '2026-05-01', '2026-04-30', '2026-04-29', '2026-04-28', '2026-04-27', '2026-04-26'].map((night, index) => ({
      night,
      mouse: index < 3,
      caught: index < 2,
    })),
    tonight: false,
  },
}

export const demoFarm: FarmOut = {
  coins: demoGarden.coins,
  xp: demoGarden.xp,
  level: demoGarden.level,
  level_xp: demoGarden.level_xp,
  next_level_xp: demoGarden.next_level_xp,
  outfit: demoGarden.outfit,
  beard: demoGarden.beard,
  layout: {
    width: 40,
    height: 30,
    rows: [
      'tttttttttttttttttttttttttttttttttttttttt',
      'tttttttttttttttttttttttttttttttttttttttt',
      'ttgCCCCCggHHHggggggggggggSSSSSggggggggtt',
      'ttgCCCCCggHHHggggggggggggSSSSSggggggggtt',
      'ttgCCCCCggHHHggggggggggggSSSSSggggggggtt',
      'ttgggpgggggpgggggggggggggggpggggggggggtt',
      'ttppppppppppppppppppppppppppggggggggggtt',
      'ttgfffffpffffggffffpfffgggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggtt',
      'ttgfyyyyyyyyfggffffffffgggggggggggggggtt',
      'ttgffffffffffgggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggtt',
      'tttttttttttttttttttttttttttttttttttttttt',
      'tttttttttttttttttttttttttttttttttttttttt',
    ],
    yards,
    cottage: { x: 3, y: 2, w: 5, h: 3, door: [5, 5] },
    shop: { x: 25, y: 2, w: 5, h: 3, door: [27, 5] },
    shed: { x: 10, y: 2, w: 3, h: 3, door: [11, 5] },
    greenhouse: null,
    spawn: [5, 6],
  },
  pots: demoGarden.areas.flatMap((area, index) =>
    area.pots.map((pot) => ({
      id: pot.id,
      tile_x: yards[index].x + pot.x,
      tile_y: yards[index].y + pot.y,
      w: 1,
      h: 1,
      tiles: [[yards[index].x + pot.x, yards[index].y + pot.y]],
      size: pot.size,
      sheltered: pot.sheltered,
      plants: pot.plants.map(({ id, name, stage, profile }) => {
        const { category, catalogue_key, model, form, look, light, notes, estimated } = profile
        return { id, name, stage, category, catalogue_key, model, form, look, light, notes, estimated, deciduous: false, scientific_name: null }
      }),
      last_care: lastCare[pot.id] ?? null,
      ...openQuests(pot.id),
    })),
  ),
  indoor_pots: [
    indoorPot(101, 'living', 'S', 'Aloe', aloe, true),
    indoorPot(102, 'living', 'L', 'Mystery cutting', cutting),
    indoorPot(103, 'kitchen', 'M', 'Basil', basil),
  ],
  catalogue: [
    { key: 'fence', name: 'Fence', price: 30, level: 1, walkable: false, w: 1, h: 1, season: null },
    { key: 'stepping_stone', name: 'Stepping stone', price: 30, level: 1, walkable: true, w: 1, h: 1, season: null },
    { key: 'flower_bed', name: 'Flower bed', price: 40, level: 1, walkable: false, w: 1, h: 1, season: null },
    { key: 'signpost', name: 'Signpost', price: 40, level: 2, walkable: false, w: 1, h: 1, season: null },
    { key: 'barrel', name: 'Barrel', price: 50, level: 2, walkable: false, w: 1, h: 1, season: null },
    { key: 'lantern', name: 'Lantern', price: 60, level: 3, walkable: false, w: 1, h: 1, season: null },
    { key: 'bench', name: 'Bench', price: 80, level: 3, walkable: false, w: 1, h: 1, season: null },
    { key: 'well', name: 'Well', price: 120, level: 4, walkable: false, w: 1, h: 1, season: null },
    { key: 'wind_chime', name: 'Wind chime', price: 300, level: 6, walkable: false, w: 1, h: 1, season: null },
    { key: 'bird_bath', name: 'Bird bath', price: 450, level: 9, walkable: false, w: 1, h: 1, season: null },
    { key: 'trellis_arch', name: 'Trellis arch', price: 400, level: 12, walkable: true, w: 1, h: 1, season: null },
    { key: 'sundial', name: 'Sundial', price: 600, level: 16, walkable: false, w: 1, h: 1, season: null },
    { key: 'lamp_post', name: 'Lamp post', price: 500, level: 20, walkable: false, w: 1, h: 1, season: null },
    { key: 'pond', name: 'Pond', price: 700, level: 24, walkable: false, w: 2, h: 2, season: null },
    { key: 'mailbox', name: 'Mailbox', price: 140, level: 2, walkable: false, w: 1, h: 1, season: null },
    { key: 'garden_chair', name: 'Garden chair', price: 160, level: 2, walkable: false, w: 1, h: 1, season: null },
    { key: 'garden_table', name: 'Garden table', price: 220, level: 3, walkable: false, w: 1, h: 1, season: null },
    { key: 'picnic_blanket', name: 'Picnic blanket', price: 180, level: 3, walkable: false, w: 2, h: 1, season: null },
    { key: 'raised_bed', name: 'Raised bed', price: 260, level: 4, walkable: false, w: 2, h: 1, season: null },
    { key: 'watering_can_stand', name: 'Watering-can stand', price: 200, level: 4, walkable: false, w: 1, h: 1, season: null },
    { key: 'adirondack_chair', name: 'Adirondack chair', price: 320, level: 5, walkable: false, w: 1, h: 1, season: null },
    { key: 'large_planter', name: 'Large planter', price: 240, level: 6, walkable: false, w: 1, h: 1, season: null },
    { key: 'bird_feeder', name: 'Bird feeder', price: 210, level: 7, walkable: false, w: 1, h: 1, season: null },
    { key: 'log_pile', name: 'Log pile', price: 120, level: 3, walkable: false, w: 1, h: 1, season: null },
    { key: 'nest_box', name: 'Nest box', price: 160, level: 4, walkable: false, w: 1, h: 1, season: null },
    { key: 'bee_hotel', name: 'Bee hotel', price: 180, level: 5, walkable: false, w: 1, h: 1, season: null },
    { key: 'winter_feeder', name: 'Winter feeder', price: 220, level: 6, walkable: false, w: 1, h: 1, season: null },
    { key: 'garden_barrow', name: 'Garden wheelbarrow', price: 300, level: 8, walkable: false, w: 1, h: 1, season: null },
    { key: 'bistro_set', name: 'Bistro set', price: 420, level: 9, walkable: false, w: 2, h: 1, season: null },
    { key: 'trough_planter', name: 'Trough planter', price: 340, level: 11, walkable: false, w: 2, h: 1, season: null },
    { key: 'lantern_trio', name: 'Lantern trio', price: 360, level: 13, walkable: false, w: 1, h: 1, season: null },
    { key: 'parasol', name: 'Parasol', price: 380, level: 14, walkable: false, w: 1, h: 1, season: null },
    { key: 'fire_pit', name: 'Fire pit', price: 600, level: 17, walkable: false, w: 1, h: 1, season: null },
    { key: 'potting_bench', name: 'Potting bench', price: 520, level: 19, walkable: false, w: 2, h: 1, season: null },
    { key: 'bird_table', name: 'Bird table', price: 380, level: 21, walkable: false, w: 1, h: 1, season: null },
    { key: 'string_lights', name: 'String-light poles', price: 600, level: 23, walkable: false, w: 2, h: 1, season: null },
    { key: 'sundial_planter', name: 'Sundial planter', price: 520, level: 26, walkable: false, w: 1, h: 1, season: null },
    { key: 'porch_swing', name: 'Porch swing', price: 850, level: 29, walkable: false, w: 2, h: 1, season: null },
    { key: 'heron_statue', name: 'Heron statue', price: 650, level: 32, walkable: false, w: 1, h: 1, season: null },
    { key: 'hammock_stand', name: 'Hammock stand', price: 900, level: 35, walkable: false, w: 2, h: 1, season: null },
    { key: 'armillary', name: 'Armillary sphere', price: 900, level: 38, walkable: false, w: 1, h: 1, season: null },
    { key: 'pergola', name: 'Pergola', price: 1200, level: 40, walkable: true, w: 2, h: 2, season: null },
    { key: 'fountain', name: 'Fountain', price: 1400, level: 45, walkable: false, w: 2, h: 2, season: null },
    { key: 'gazebo', name: 'Gazebo', price: 1900, level: 50, walkable: false, w: 3, h: 3, season: null },
    { key: 'blossom_planter', name: 'Blossom planter', price: 200, level: 1, walkable: false, w: 1, h: 1, season: 'spring' },
    { key: 'birdhouse', name: 'Birdhouse', price: 240, level: 1, walkable: false, w: 1, h: 1, season: 'spring' },
    { key: 'bulb_basket', name: 'Basket of bulbs', price: 160, level: 1, walkable: false, w: 1, h: 1, season: 'spring' },
    { key: 'deck_chair', name: 'Deck chair', price: 260, level: 1, walkable: false, w: 1, h: 1, season: 'summer' },
    { key: 'hammock', name: 'Hammock', price: 380, level: 1, walkable: false, w: 2, h: 1, season: 'summer' },
    { key: 'citrus_crate', name: 'Citrus crate', price: 220, level: 1, walkable: false, w: 1, h: 1, season: 'summer' },
    { key: 'pumpkin_stack', name: 'Pumpkin stack', price: 250, level: 1, walkable: false, w: 1, h: 1, season: 'autumn' },
    { key: 'leaf_pile', name: 'Leaf pile', price: 200, level: 1, walkable: true, w: 1, h: 1, season: 'autumn' },
    { key: 'wheelbarrow', name: 'Harvest wheelbarrow', price: 310, level: 1, walkable: false, w: 1, h: 1, season: 'autumn' },
    { key: 'frosted_evergreen', name: 'Frosted evergreen', price: 320, level: 1, walkable: false, w: 1, h: 1, season: 'winter' },
    { key: 'brazier', name: 'Brazier', price: 420, level: 1, walkable: false, w: 1, h: 1, season: 'winter' },
    { key: 'woodpile', name: 'Woodpile', price: 260, level: 1, walkable: false, w: 1, h: 1, season: 'winter' },
  ],
  landmarks: [
    { key: 'harvest_cairn', name: 'Harvest cairn', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'first_fruits' },
    { key: 'herb_drying_frame', name: 'Herb drying frame', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'herb_shelf' },
    { key: 'skep_plinth', name: 'Bee skep plinth', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'pollinator_patch' },
    { key: 'perch_post', name: 'Perch post', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'bird_table' },
    { key: 'keepers_lamp', name: "Keeper's lamp stone", price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'winter_keeper' },
    { key: 'milestone', name: "Settler's milestone", price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'settled_in' },
    { key: 'meadow_stile', name: 'Meadow stile', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'wild_acre' },
    { key: 'seed_chest', name: 'Seed chest', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'seed_keeper' },
    { key: 'trial_board', name: 'Trial board', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, project: 'tested_first' },
    ...['Pavilion footings', 'Pavilion frame', 'Roofed pavilion', 'Garden pavilion'].map((name, i) => ({
      key: `pavilion_${i + 1}`,
      name,
      price: 0,
      level: 0,
      walkable: false,
      w: 3,
      h: 3,
      season: null,
      project: 'garden_year',
    })),
  ],
  made: [
    { key: 'willow_obelisk', name: 'Woven obelisk', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, bundles: 2 },
    { key: 'bean_tepee', name: 'Bean tepee', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, bundles: 3 },
    { key: 'rustic_bench', name: 'Rustic bench', price: 0, level: 0, walkable: false, w: 2, h: 1, season: null, bundles: 4 },
    { key: 'beeswax_candles', name: 'Beeswax candles', price: 0, level: 0, walkable: false, w: 1, h: 1, season: null, bundles: 0 },
  ],
  wood: { lying: [], bundles: 0, gale_mph: 30 },
  decorations: [
    { id: 1, item_key: 'bench', x: 8, y: 16, turns: 0, lit: true },
    { id: 2, item_key: 'lantern', x: null, y: null, turns: 0, lit: true },
  ],
  beds: [],
  home_level: 0,
  animals: { cat: 1 },
  home: [
    { key: 'window_boxes', name: 'Window boxes and shutters', level: 4, price: 250 },
    { key: 'porch', name: 'Covered porch', level: 8, price: 600 },
    { key: 'chimney', name: 'Stone chimney and hearth', level: 13, price: 1000 },
    { key: 'loft', name: 'Loft with a dormer window', level: 19, price: 1200 },
  ],
  land: demoLand,
  landscape: [],
  landscaping: [
    { key: 'gravel', name: 'Gravel', layer: 'ground', price: 2 },
    { key: 'mulch', name: 'Bark mulch', layer: 'ground', price: 2 },
    { key: 'flagstone', name: 'Flagstone', layer: 'ground', price: 4 },
    { key: 'brick', name: 'Brick', layer: 'ground', price: 4 },
    { key: 'flower_border', name: 'Flower border', layer: 'ground', price: 6 },
    { key: 'gravel_path', name: 'Gravel path', layer: 'path', price: 3 },
    { key: 'stone_path', name: 'Stone path', layer: 'path', price: 5 },
    { key: 'edging', name: 'Stone edging', layer: 'edge', price: 2 },
    { key: 'hedge', name: 'Hedge', layer: 'edge', price: 8 },
    { key: 'box_shrub', name: 'Box ball', layer: 'plant', price: 15 },
    { key: 'flowering_shrub', name: 'Bigleaf hydrangea', layer: 'plant', price: 20 },
    { key: 'conifer', name: 'Slim conifer', layer: 'plant', price: 25 },
    { key: 'ornamental_tree', name: 'Ornamental tree', layer: 'plant', price: 40 },
  ],
  pieces: [
    { key: 'plant_stand', name: 'Plant stand', price: 35, level: 1, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'side_table', name: 'Side table', price: 45, level: 1, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'landscape', name: 'Framed landscape', price: 55, level: 2, spot: 'wall', w: 1, h: 1, made: false },
    { key: 'braided_rug', name: 'Braided rug', price: 70, level: 2, spot: 'rug', w: 2, h: 2, made: false },
    { key: 'armchair', name: 'Reading armchair', price: 90, level: 2, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'floor_lamp', name: 'Floor lamp', price: 110, level: 3, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'dining_chair', name: 'Dining chair', price: 80, level: 4, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'linen_curtains', name: 'Linen curtains', price: 100, level: 4, spot: 'window', w: 1, h: 1, made: false },
    { key: 'bookshelf', name: 'Bookshelf', price: 160, level: 5, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'coffee_table', name: 'Coffee table', price: 120, level: 6, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'dining_table', name: 'Dining table', price: 180, level: 7, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'round_mirror', name: 'Round mirror', price: 120, level: 8, spot: 'wall', w: 1, h: 1, made: false },
    { key: 'sofa', name: 'Sofa', price: 240, level: 9, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'kitchen_dresser', name: 'Kitchen dresser', price: 220, level: 11, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'striped_runner', name: 'Striped runner', price: 120, level: 12, spot: 'rug', w: 2, h: 1, made: false },
    { key: 'wall_clock', name: 'Wall clock', price: 120, level: 13, spot: 'wall', w: 1, h: 1, made: false },
    { key: 'blanket_chest', name: 'Blanket chest', price: 140, level: 14, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'butcher_block', name: 'Butcher block', price: 160, level: 15, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'kitchen_stool', name: 'Kitchen stool', price: 75, level: 15, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'pantry_shelf', name: 'Pantry shelves', price: 150, level: 15, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'wall_shelf', name: 'Wall shelf', price: 120, level: 17, spot: 'wall', w: 1, h: 1, made: false },
    { key: 'writing_desk', name: 'Writing desk', price: 200, level: 18, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'velvet_curtains', name: 'Velvet curtains', price: 180, level: 20, spot: 'window', w: 1, h: 1, made: false },
    { key: 'wool_rug', name: 'Wool rug', price: 220, level: 22, spot: 'rug', w: 3, h: 2, made: false },
    { key: 'wood_stove', name: 'Enamel stove', price: 340, level: 24, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'botanical_prints', name: 'Botanical prints', price: 140, level: 26, spot: 'wall', w: 1, h: 1, made: false },
    { key: 'tall_clock', name: 'Tall clock', price: 280, level: 28, spot: 'floor', w: 1, h: 1, made: false },
    { key: 'daybed', name: 'Daybed', price: 300, level: 30, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'upright_piano', name: 'Upright piano', price: 380, level: 34, spot: 'floor', w: 2, h: 1, made: false },
    { key: 'quilted_bed', name: 'Quilted bed', price: 420, level: 38, spot: 'floor', w: 2, h: 2, made: false },
    { key: 'pressed_frame', name: 'Pressed-flower frame', price: 0, level: 0, spot: 'wall', w: 1, h: 1, made: true },
  ],
  furniture: [
    { id: 1, item_key: 'armchair', interior: 'cottage', x: 2, y: 3, turns: 1 },
    { id: 2, item_key: 'braided_rug', interior: 'cottage', x: 2, y: 2, turns: 0 },
    { id: 3, item_key: 'landscape', interior: 'cottage', x: 0, y: 4, turns: 3 },
    { id: 4, item_key: 'sofa', interior: null, x: null, y: null, turns: 0 },
  ],
  greenhouse: demoGreenhouse,
  rooting: [],
  door_wreath: false,
  hung_bunches: 0,
}

// A farm with the greenhouse built beside the shed, as build_layout draws it, holding `trays`.
export const withGreenhouse = (farm: FarmOut, trays: Greenhouse['trays']): FarmOut => ({
  ...farm,
  layout: {
    ...farm.layout,
    rows: farm.layout.rows.map((row, y) =>
      y >= 2 && y <= 4 ? `${row.slice(0, 15)}GGGG${row.slice(19)}` : y === 5 ? `${row.slice(0, 17)}p${row.slice(18)}` : row,
    ),
    greenhouse: { x: 15, y: 2, w: 4, h: 3, door: [17, 5] },
  },
  greenhouse: { ...farm.greenhouse, trays },
})

// Every bench full, every cell sown, at every stage.
export const fullTrays: Greenhouse['trays'] = Array.from({ length: 8 }, (_, slot) => ({
  id: 500 + slot,
  slot,
  sowings: (['sown', 'sprouted', 'sprouted', 'ready'] as const).map((phase, k) =>
    sowing(600 + slot * 4 + k, 'Tomato', 'fruiting', k * 6, 6, { phase, growth: phase === 'ready' ? 1 : k * 0.4 }),
  ),
}))

// The demo farm with the greenhouse built, its trays sown at every stage.
export const demoGreenhouseFarm = withGreenhouse(demoFarm, [
  {
    id: 301,
    slot: 0,
    sowings: [
      sowing(401, 'Tomato', 'fruiting', 0, 6, { sown_on: '2026-01-15', sprouts_on: '2026-01-24', ready_on: '2026-02-27' }),
      sowing(402, 'Basil', 'leafy_herb', 6, 6, { phase: 'sprouted', growth: 0.3, sprouted_on: '2026-01-08', ready_on: '2026-02-10' }),
      sowing(403, 'Marigold', 'flowering', 12, 4, { sown_on: '2026-01-12' }),
    ],
  },
  {
    id: 302,
    slot: 5,
    sowings: [sowing(404, 'Lettuce', 'leafy_herb', 0, 12, { phase: 'ready', growth: 1, sprouted_on: '2025-12-20', ready_on: '2026-01-14' })],
  },
])

const sowingRow = (row: Pick<SowingRow, 'key' | 'name' | 'scientific_name' | 'germinate_days' | 'sources'> & Partial<SowingRow>): SowingRow => ({
  growing: true,
  sow_indoors: null,
  transplant: null,
  direct_from: '2026-04-19',
  direct_until: null,
  short: false,
  transplant_days: null,
  crop_days: null,
  crop: null,
  ...row,
})

// The 2026 season from a settled 2025 with frosts on Apr 18 and Oct 27, as the backend counts it from the catalogue.
export const demoSowingCalendar: SowingCalendar = {
  season: 2026,
  spring: { state: 'dated', measured: '2025-04-18', on: '2026-04-18' },
  autumn: { state: 'dated', measured: '2025-10-27', on: '2026-10-27' },
  rows: [
    sowingRow({
      key: 'basil', name: 'Basil', scientific_name: 'Ocimum basilicum', germinate_days: [5, 10], transplant_days: [42, 42],
      crop_days: [60, 80], crop: 'harvest', sow_indoors: '2026-03-08', transplant: '2026-04-19', direct_until: '2026-08-18',
      sources: ['https://www.johnnyseeds.com/herbs/basil/genovese-basil/genovese-basil-seed-911.html'],
    }),
    sowingRow({
      key: 'okra', name: 'Okra', scientific_name: 'Abelmoschus esculentus', germinate_days: [4, 14], crop_days: [50, 75],
      crop: 'harvest', direct_until: '2026-08-25', sources: ['https://hgic.clemson.edu/factsheet/okra/'],
    }),
    sowingRow({
      key: 'tomato', name: 'Tomato', scientific_name: 'Solanum lycopersicum', germinate_days: [5, 12], transplant_days: [30, 56],
      crop_days: [82, 146], crop: 'harvest', sow_indoors: '2026-03-07', transplant: '2026-04-19', direct_until: '2026-07-05',
      sources: ['https://hgic.clemson.edu/factsheet/tomato/', 'https://extension.umd.edu/resource/growing-tomatoes-home-garden'],
    }),
  ],
}

// The demo garden with all its land bought, as build_layout draws it.
export const demoLandFarm: FarmOut = {
  ...demoFarm,
  layout: {
    ...demoFarm.layout,
    width: 52,
    height: 40,
    rows: [
      'tttttttttttttttttttttttttttttttttttttttttttttttttttt',
      'tttttttttttttttttttttttttttttttttttttttttttttttttttt',
      'ttgCCCCCggHHHggggggggggggSSSSSggggggggggggggggggggtt',
      'ttgCCCCCggHHHggggggggggggSSSSSggggggggggggggggggggtt',
      'ttgCCCCCggHHHggggggggggggSSSSSggggggggggggggggggggtt',
      'ttgggpgggggpgggggggggggggggpggggggggggggggggggggggtt',
      'ttppppppppppppppppppppppppppggggggggggggggggggggggtt',
      'ttgfffffpffffggffffpfffgggggggggggggggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggggggggggggggtt',
      'ttgfyyyyyyyyfggfyyyyyyfgggggggggggggggggggggggggggtt',
      'ttgfyyyyyyyyfggffffffffgggggggggggggggggggggggggggtt',
      'ttgffffffffffgggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttgggggggoggggggggggggggggggggggggggggggggggggggggtt',
      'ttggggggggggggggggggggggggggggggggggggggggggggggggtt',
      'ttgggogggggggggggggggggggggggggggggggggggggbbbbbbbbb',
      'ttgggggggggggggggggggggggggggggggggggggggggbggggggtt',
      'ttgggggggggogggggggggggggggggggggggggggggggkggggggtt',
      'ttgggggggggggggggggggggggggggggggggggggggggbggggggtt',
      'ttgggggggggggggggggggggggggggggggggggggggggbggggggtt',
      'tttttttttttttttttttttttttttttttttttttttttttbtttttttt',
      'tttttttttttttttttttttttttttttttttttttttttttbtttttttt',
    ],
  },
  land: demoLand.map((land) => ({ ...land, owned: true, gap: null, stake: null })),
}

const herbLook = { leaf: 'oval', flower_shape: 'spike', density: 0.8, leaf_size: 0.8, ...fruitless } as const

export const demoCatalogue: CataloguePlant[] = [
  {
    key: 'tulsi',
    name: 'Tulsi',
    scientific_name: 'Ocimum tenuiflorum',
    category: 'leafy_herb',
    light: 'full_sun',
    model: 'tulsi',
    form: 'bushy_herb',
    look: { ...herbLook, leaf_color: '#4a7f3a', height_in: 24, spread_in: 18, flower_color: '#b48ac9' },
  },
  {
    key: 'mint',
    name: 'Mint',
    scientific_name: 'Mentha spicata',
    category: 'leafy_herb',
    light: 'part_sun',
    model: 'mint',
    form: 'bushy_herb',
    look: { ...herbLook, leaf_color: '#4f9a3a', height_in: 12, spread_in: 18, flower_color: '#e0c8e8' },
  },
]

export const demoOnline: OnlinePlant[] = [
  { common_name: 'Curry Leaf', scientific_name: 'Bergera koenigii', rank: 'species', inat_id: 1579705 },
  { common_name: null, scientific_name: 'Clausena excavata', rank: 'species', inat_id: 345598 },
]

export const demoBuy: BuyOut = { coins: 90, decoration: { id: 3, item_key: 'fence', x: null, y: null, turns: 0, lit: true } }

export const demoOutlook: Outlook = {
  week: [{ kind: 'cold', text: 'Lows of about 55 to 64°F every day ahead: Marble queen pothos may want shelter.' }],
  days: [
    { day: '2026-06-16', temp_min_f: 61, temp_max_f: 86, precip_in: 0, wind_gust_mph: 12, sky: 'clear', notes: [] },
    {
      day: '2026-06-17',
      temp_min_f: 64,
      temp_max_f: 97,
      precip_in: 0,
      wind_gust_mph: 36,
      sky: 'partly_cloudy',
      notes: [
        { kind: 'heat', text: 'High of about 97°F: Lettuce may want shade.' },
        { kind: 'wind', text: 'Gusts of about 36 mph: Tomato and basil may want shelter.' },
      ],
    },
    {
      day: '2026-06-18',
      temp_min_f: 58,
      temp_max_f: 74,
      precip_in: 0.5,
      wind_gust_mph: 18,
      sky: 'rain',
      notes: [{ kind: 'rain', text: 'About 0.5 in of rain: pots the rain reaches can likely skip a watering.' }],
    },
    { day: '2026-06-19', temp_min_f: 55, temp_max_f: 72, precip_in: 0, wind_gust_mph: 9, sky: 'cloudy', notes: [] },
    { day: '2026-06-20', temp_min_f: 57, temp_max_f: 78, precip_in: 0, wind_gust_mph: 8, sky: null, notes: [] },
    { day: '2026-06-21', temp_min_f: 60, temp_max_f: 81, precip_in: 0, wind_gust_mph: 10, sky: 'clear', notes: [] },
  ],
  cold: [],
}

export const demoWeatherNow: WeatherNow = {
  condition: 'partly_cloudy',
  temperature_f: 71.6,
  cloud_cover: 40,
  precipitation_in: 0,
  wind_mph: 8.1,
  wind_direction_deg: 200,
  is_day: true,
  observed_at: '2026-06-15T18:00:00Z',
  dry_days: 3,
  yesterday_wind_deg: 190,
}

export const demoPostcards: Postcard[] = [
  { id: 1, season: 'summer', year: 2026, kind: 'manual', caption: null, created_at: '2026-07-04T17:00:00Z', photo_url: '/media/a.webp' },
  { id: 2, season: 'autumn', year: 2026, kind: 'season', caption: null, created_at: '2026-09-01T15:00:00Z', photo_url: '/media/b.webp' },
]

const harvested = (profile: ProfileSummary, id: number, name: string, stage: Stage) => ({ ...profile, id, name, variety: null, stage })

type Named = { id: number; name: string }

export const albumPhoto = (id: number, day: string, plant: Named | null, pot: Named | null = null) => ({
  id,
  url: `/media/${String(id).repeat(32).slice(0, 32)}.jpg`,
  thumb_url: `/media/${String(id).repeat(32).slice(0, 32)}.jpg?thumb=1`,
  day,
  plant,
  pot,
  area: { id: 1, name: 'Front yard' },
  batch: null,
})

// Photos across two months: the Tomato still grows, the Sweet basil was cleared, and one pot photo names no plant.
export const demoPhotos: PhotosPage = {
  photos: [
    albumPhoto(14, '2026-06-12', { id: 2, name: 'Tomato' }),
    albumPhoto(12, '2026-06-03', null),
    albumPhoto(9, '2026-05-30', { id: 2, name: 'Tomato' }),
    albumPhoto(7, '2026-05-02', { id: 9, name: 'Sweet basil' }),
  ],
  next_offset: null,
  plants: [
    { id: 9, name: 'Sweet basil' },
    { id: 2, name: 'Tomato' },
  ],
  pots: [],
  areas: [{ id: 1, name: 'Front yard' }],
}

export const demoFirsts: Firsts = {
  year: 2026,
  first_frost: '2026-11-02',
  first_snow: null,
  last_first_frost: '2025-10-27',
  first_flower: { name: 'basil', on: '2026-05-20' },
  first_harvest: { name: 'tomato', on: '2026-07-04' },
  bloom: { name: 'rosemary', on: '2027-06-01', around: 'June 2027' },
  due: [],
}

// Last year's whole book and this year's so far, which has kept only a sowing and a visitor.
export const demoYearBooks: Record<number, YearBook> = {
  2025: {
    year: 2025,
    so_far: false,
    firsts: {
      sown: { name: 'tomato', on: '2025-03-28' },
      flower: { name: 'basil', on: '2025-05-20' },
      harvest: { name: 'tomato', on: '2025-07-04' },
      last_spring_frost: '2025-04-12',
      first_autumn_frost: '2025-10-27',
      first_snow: '2025-12-03',
    },
    harvest: {
      plants: 4,
      harvests: 23,
      picked: 41,
      crops: [
        { name: 'tomato', harvests: 12, picked: 41 },
        { name: 'basil', harvests: 8, picked: null },
        { name: 'radish', harvests: 3, picked: null },
      ],
    },
    weather: {
      days: 365,
      rain_in: 38.42,
      frost_nights: 61,
      hottest: { on: '2025-07-21', value: 97.2 },
      coldest: { on: '2025-01-22', value: 4.6 },
      wettest: { on: '2025-09-10', value: 2.31 },
    },
    projects: [{ key: 'first_fruits', name: 'First Fruits', on: '2025-08-02' }],
    visitors: [
      { kind: 'american_robin', on: '2025-04-03' },
      { kind: 'monarch', on: '2025-07-19' },
    ],
  },
  2026: {
    year: 2026,
    so_far: true,
    firsts: {
      sown: { name: 'pepper', on: '2026-02-20' },
      flower: null,
      harvest: null,
      last_spring_frost: null,
      first_autumn_frost: null,
      first_snow: null,
    },
    harvest: null,
    weather: null,
    projects: [],
    visitors: [{ kind: 'blue_jay', on: '2026-01-03' }],
  },
}

const noTiming = { on: null, days: null, books: null, months: null, against: null }

// The demo garden's last season, with a finding of each kind that needs no year before it.
export const demoLessons: SeasonLessons = {
  season: 'autumn',
  start: '2025-09-01',
  lessons: [
    {
      kind: 'places',
      finding: 'Pots in the Sunny balcony needed water twice as often as those in the Shady ledge in autumn.',
      numbers: [
        'Sunny balcony: usually every 2 days, from 14 gaps between waterings',
        'Shady ledge: usually every 4 days, from 9 gaps between waterings',
      ],
      source: null,
    },
    {
      kind: 'timing',
      finding: 'Your Tomato flowered 48 days from sowing in autumn, earlier than the 56 days the books give.',
      numbers: ['Sown Jul 20', 'Flowered Sep 6'],
      source: 'https://extension.example.edu/tomato',
    },
    {
      kind: 'looked',
      finding: 'Of the 4 problems you looked closer at in autumn, 3 looked better by the check-back.',
      numbers: ['3 looked better', '1 looked same', '0 looked worse', 'Most often seen: yellow leaves'],
      source: null,
    },
  ],
}

// A tomato sown in the greenhouse and set against the catalogue, a bought basil with only its own record, and a
// radish since harvested whole.
export const demoPlantCards: PlantCards = {
  plants: [
    {
      plant: harvested(basil, 1, 'Basil', 'growing'),
      place: 'Front yard',
      removed: null,
      sown_on: null,
      day: null,
      flowers: noTiming,
      harvest: { ...noTiming, on: '2026-04-28', books: [60, 80] },
      watering: [
        { start: '2026-07-01', waterings: 14, every_days: 2 },
        { start: '2026-06-01', waterings: 2, every_days: null },
      ],
      harvests: 4,
      picked: null,
      frosts_sheltered: 0,
      sources: ['https://www.johnnyseeds.com/herbs/basil/'],
    },
    {
      plant: harvested(tomato, 2, 'Tomato', 'blooming'),
      place: 'Front yard',
      removed: null,
      sown_on: '2026-03-01',
      day: 140,
      flowers: { on: '2026-04-20', days: 50, books: [56, 56], months: null, against: 'earlier' },
      harvest: { on: null, days: null, books: [82, 146], months: null, against: null },
      watering: [{ start: '2026-07-01', waterings: 20, every_days: 1.5 }],
      harvests: 0,
      picked: null,
      frosts_sheltered: 2,
      sources: ['https://hgic.clemson.edu/factsheet/tomato/', 'https://extension.umd.edu/resource/growing-tomatoes-home-garden'],
    },
    {
      plant: harvested(basil, 90, 'Radish', 'growing'),
      place: 'Vegetable bed',
      removed: { on: '2026-05-12', how: 'harvested' },
      sown_on: '2026-02-14',
      day: null,
      flowers: noTiming,
      harvest: { on: '2026-04-30', days: 75, books: [30, 70], months: null, against: 'later' },
      watering: [],
      harvests: 2,
      picked: null,
      frosts_sheltered: 0,
      sources: ['https://eagriorg.github.io/eagri50/HORT281/pdf/lec28.pdf'],
    },
  ],
}

const project = (key: string, name: string, steps: [string, number, number][], fields: Partial<Project> = {}): Project => ({
  key,
  name,
  blurb: `${name}, a demo project.`,
  season: null,
  purse: 200,
  steps: steps.map(([label, have, need]) => ({ label, have, need })),
  complete: steps.every(([, have, need]) => have === need),
  claimed: false,
  claimed_on: null,
  in_season: true,
  ...fields,
})

// One project of each state: in progress, ready to claim, claimed, and seasonal between its seasons.
export const demoGardenYear: GardenYear = {
  stage: 1,
  seasons: [
    { season: 'spring', kept_on: null },
    { season: 'summer', kept_on: null },
    { season: 'autumn', kept_on: '2026-10-12' },
    { season: 'winter', kept_on: null },
  ],
}

export const demoProjects: Project[] = [
  project('bird_table', 'Bird Table', [['Birds met', 3, 5]], { purse: 250 }),
  project('herb_shelf', 'Herb Shelf', [['Herbs picked', 3, 3]]),
  project('settled_in', 'Settled In', [['Pieces set out', 6, 6]], { purse: 150, claimed: true, claimed_on: '2026-04-02' }),
  project('winter_keeper', 'Winter Keeper', [['Frost nights sheltered', 0, 5]], { season: 'winter', purse: 400, in_season: false }),
]

export const demoClaim: ClaimOut = {
  coins_earned: 200,
  coins: 320,
  xp_earned: 200,
  xp: 320,
  level: 3,
  level_xp: 20,
  next_level_xp: 180,
  leveled_up: true,
  unlocked: [],
  message: 'Herb Shelf done. +200 coins.',
  project: { ...demoProjects[1], claimed: true, claimed_on: '2026-04-20' },
}

// A year and a half of measured days: a settled 2025 frost year and a 2026 still running.
export const demoRestoration: Restoration = {
  region: {
    key: 'great_plains',
    name: 'Great Plains',
    sow: [4, 5],
    summary: 'Seed native prairie plants in April and early May, when a long wet spell is most likely.',
    source: 'https://bookstore.ksre.ksu.edu/download/establishing-and-managing-native-prairie-plants-in-small-areas_MF3233',
  },
  natives: [
    {
      symbol: 'DAPU5',
      name: 'Purple prairie clover',
      latin: 'Dalea purpurea',
      bloom: [6, 7, 8, 9],
      colours: ['purple'],
      source: 'https://www.wildflower.org/plants/result.php?id_plant=DAPU5',
      form: 'blazingstar',
    },
    {
      symbol: 'RACO3',
      name: 'Mexican hat',
      latin: 'Ratibida columnifera',
      bloom: [5, 6, 7, 8, 9, 10],
      colours: ['orange', 'yellow', 'brown'],
      source: 'https://www.wildflower.org/plants/result.php?id_plant=RACO3',
      form: 'blanket',
    },
  ],
  pond_edge: [
    {
      symbol: 'LOCA2',
      name: 'Cardinal flower',
      latin: 'Lobelia cardinalis',
      bloom: [5, 6, 7, 8, 9, 10],
      colours: ['red'],
      source: 'https://www.wildflower.org/plants/result.php?id_plant=LOCA2',
      form: 'cardinal',
    },
    {
      symbol: 'SALA2',
      name: 'Broadleaf arrowhead',
      latin: 'Sagittaria latifolia',
      bloom: [7, 8, 9],
      colours: ['white'],
      source: 'https://www.wildflower.org/plants/result.php?id_plant=SALA2',
      form: 'arrowhead',
    },
  ],
  shrubs: [
    {
      symbol: 'COFL2',
      name: 'Flowering dogwood',
      latin: 'Cornus florida',
      bloom: [2, 3, 4, 5, 6],
      colours: ['white', 'pink'],
      fruit: [8, 9, 10],
      fruit_colour: 'red',
      autumn: 'red',
      evergreen: false,
      sources: ['https://www.wildflower.org/plants/result.php?id_plant=COFL2', 'https://plants.ces.ncsu.edu/plants/cornus-florida/'],
      form: 'dogwood',
    },
    {
      symbol: 'SANIC4',
      name: 'American black elderberry',
      latin: 'Sambucus nigra ssp. canadensis',
      bloom: [5, 6],
      colours: ['white'],
      fruit: [8, 9],
      fruit_colour: 'purple',
      autumn: 'yellow',
      evergreen: false,
      sources: ['https://www.wildflower.org/plants/result.php?id_plant=SANIC4', 'https://plants.ces.ncsu.edu/plants/sambucus-canadensis/'],
      form: 'elder',
    },
  ],
  sow_now: false,
  plots: [],
}

export const demoAlmanac: Almanac = {
  measured_days: 420,
  since: '2025-02-10',
  enough: true,
  frosts: [
    {
      year: 2026,
      last_spring: { on: '2026-04-09', state: 'settled' },
      first_autumn: { on: null, state: 'so_far' },
      frost_free_days: null,
    },
    {
      year: 2025,
      last_spring: { on: '2025-04-18', state: 'settled' },
      first_autumn: { on: '2025-10-27', state: 'settled' },
      frost_free_days: 191,
    },
  ],
  months: [
    { start: '2026-04-01', days: 5, of: 30, rain_in: 0.42, high_f: 61.4, low_f: 40.2 },
    { start: '2026-03-01', days: 31, of: 31, rain_in: 3.18, high_f: 55.6, low_f: 34.9 },
  ],
  hottest: { start: '2025-07-08', end: '2025-07-14', high_f: 94.3, low_f: 72 },
  coldest: { start: '2025-12-29', end: '2026-01-04', high_f: 30, low_f: 14.6 },
  seasons: [
    { season: 'spring', start: '2026-03-01', days: 36, rain_in: 3.6, frost_nights: 4, hot_days: 0, watered: 18, sheltered: 2 },
    { season: 'winter', start: '2025-12-01', days: 90, rain_in: 8.04, frost_nights: 51, hot_days: 0, watered: 0, sheltered: 1 },
  ],
}

// Two years of harvests: a bed of radishes harvested whole and a pot of basil cleared the next year, among plants
// still growing.
export const demoHarvests: Harvests = {
  years: [
    {
      year: 2026,
      plants: 3,
      harvests: 7,
      picked: 4,
      first: { name: 'Basil', day: '2026-04-28' },
      seasons: [
        {
          season: 'summer',
          start: '2026-06-01',
          plants: [
            { plant: harvested(tomato, 2, 'Tomato', 'blooming'), place: 'Front yard', removed: null, count: 1, picked: 4, first_on: '2026-06-12', last_on: '2026-06-12' },
          ],
        },
        {
          season: 'spring',
          start: '2026-03-01',
          plants: [
            { plant: harvested(basil, 1, 'Basil', 'growing'), place: 'Front yard', removed: null, count: 4, picked: null, first_on: '2026-04-28', last_on: '2026-05-30' },
            { plant: harvested(basil, 90, 'Radish', 'growing'), place: 'Vegetable bed', removed: { on: '2026-05-12', how: 'harvested' }, count: 2, picked: null, first_on: '2026-04-30', last_on: '2026-05-12' },
          ],
        },
      ],
    },
    {
      year: 2025,
      plants: 1,
      harvests: 3,
      picked: null,
      first: { name: 'Sweet basil', day: '2025-09-20' },
      seasons: [
        {
          season: 'autumn',
          start: '2025-09-01',
          plants: [
            { plant: harvested(basil, 91, 'Sweet basil', 'growing'), place: 'Balcony', removed: { on: '2026-01-08', how: 'cleared' }, count: 3, picked: null, first_on: '2025-09-20', last_on: '2025-10-12' },
          ],
        },
      ],
    },
  ],
}

const page = (key: string, name: string, kind: RecipeBook['methods'][number]['kind'], vessel: RecipeBook['methods'][number]['vessel'], produce: string, takes: string[], amount: number) => ({
  key, name, kind, vessel, produce, takes, amount, source: { title: `Home preserving: ${name}`, url: `https://example.org/${key}` }, batches: 0, first_made: null, made: [],
})

export const demoRecipeBook: RecipeBook = {
  methods: [
    {
      ...page('dried-herbs', 'Dried herbs', 'dry', 'bunch', 'Rosemary, basil or mint', ['rosemary', 'basil', 'mint'], 1),
      batches: 2,
      first_made: '2026-06-03',
      made: [
        { id: 4, produce: 'Rosemary', made_on: '2026-06-03', made_real_on: '2026-06-04', photo_url: '/media/4444444444444444444444444444444a.jpg' },
        { id: 6, produce: 'Basil', made_on: '2026-06-10', made_real_on: null, photo_url: null },
      ],
    },
    page('pesto', 'Frozen pesto', 'freeze', 'jar', 'Basil', ['basil'], 2),
    page('tomato-sauce', 'Tomato sauce', 'preserve', 'bottle', 'Tomatoes', ['tomato'], 15),
  ],
}

export const demoLarder: Larder = {
  shelves: [
    {
      category: 'fruiting',
      lines: [
        { plant_key: 'tomato', name: 'Tomato', unit: 'fruit', count: 4, first_picked: '2026-06-12', last_picked: '2026-06-12', plant: harvested(tomato, 2, 'Tomato', 'blooming') },
      ],
    },
    {
      category: 'leafy_herb',
      lines: [
        { plant_key: 'basil', name: 'Basil', unit: 'bunches', count: 7, first_picked: '2025-09-20', last_picked: '2026-05-30', plant: harvested(basil, 1, 'Basil', 'growing') },
        { plant_key: 'radish', name: 'Radish', unit: 'roots', count: 2, first_picked: '2026-04-30', last_picked: '2026-05-12', plant: harvested(basil, 90, 'Radish', 'growing') },
      ],
    },
  ],  honey: [],
}

// The workshop with the tomato pot in flower, a bunch of it in the basket, one pressing under way and one pressed.
const flowering = { ...tomato, deciduous: false }
export const demoCandles: Candles = {
  jars: 12,
  wax_oz: 2.88,
  candle_oz: 2,
  wax_per_pound: 0.015,
  candles: [],
  source: 'https://extension.usu.edu/beekeeping/research/processing-and-using-beeswax',
}

export const demoWorkshop: Workshop = {
  sources: [{ kind: 'pot', id: 2, name: 'Tomato', plot_key: null, plant: flowering, gathered: false }],
  basket: [{ id: 3, name: 'Tomato', gathered_on: '2026-06-14', plant: flowering }],
  pressings: [
    { id: 1, bunch: { id: 1, name: 'Wildflowers', gathered_on: '2026-05-20', plant: null }, started_on: '2026-05-20', ready_on: '2026-06-03', days_left: 0, ready: true },
    { id: 2, bunch: { id: 2, name: 'Tomato', gathered_on: '2026-06-06', plant: flowering }, started_on: '2026-06-06', ready_on: '2026-06-20', days_left: 9, ready: false },
  ],
  frames: [
    {
      id: 1,
      furniture_id: 5,
      made_on: '2026-06-10',
      flowers: [
        { id: 4, name: 'Tomato', gathered_on: '2026-05-12', plant: flowering },
        { id: 5, name: 'Wildflowers', gathered_on: '2026-05-13', plant: null },
      ],
    },
  ],
  press_days: 14,
  source: 'https://www.rhs.org.uk/education-learning/school-gardening/resources/gardening-club/pressing-flowers-and-leaves',
}

// The drying rack with one bunch drying, two dry, and last autumn's wreath.
const dryBunch = (id: number, name: string) => ({ id, name, gathered_on: '2026-05-01', plant: null })
export const demoRack: Rack = {
  dries: [],
  dryings: [
    { id: 1, bunch: dryBunch(4, 'Lavender'), hung_on: '2026-06-10', ready_on: '2026-07-01', days_left: 16, ready: false },
    { id: 2, bunch: dryBunch(5, 'Statice'), hung_on: '2026-05-01', ready_on: '2026-05-22', days_left: 0, ready: true },
    { id: 3, bunch: dryBunch(6, 'Yarrow'), hung_on: '2026-05-01', ready_on: '2026-05-22', days_left: 0, ready: true },
  ],
  pieces: [{ id: 1, kind: 'wreath', season: '2025-autumn', made_on: '2025-10-12', flowers: ['Strawflower', 'Statice', 'Wildflowers'] }],
  wreath: null,
  season: '2026-summer',
  dry_days: 21,
  source: 'https://extension.missouri.edu/publications/g6540',
}

export const demoWrapUp: WrapUp = {
  day: '2026-06-15',
  show: false,
  answered: 3,
  coins_earned: 25,
  xp_earned: 25,
  grew: [{ plant_id: 1, name: 'Basil', stage: 'blooming' }],
  picked: [],
  tomorrow: 'Tomorrow: dry, 75°F high and 50°F low.',
}

const [demoArea] = demoGarden.areas
const [demoPot] = demoArea.pots
const [demoPlant] = demoPot.plants
const [placed, stored] = demoFarm.decorations
const [placedPiece, , , storedPiece] = demoFarm.furniture
const noContent = () => new HttpResponse(null, { status: 204 })
const idOf = ({ id }: { id?: string | readonly string[] }) => Number(id)

// As the backend's gate does, the default answers refuse an API request the game's own client did not make. A thing
// asked for by id comes back under that id, and one placed comes back where the request put it, so a test sees what
// the client sent.
export const handlers = [
  http.all('/api/*', ({ request }) =>
    request.headers.get('X-Garden-Request') === '1'
      ? undefined
      : HttpResponse.json({ detail: 'Requests must come from the game.' }, { status: 403 }),
  ),
  http.get('*/models/visitors/:file', () => new HttpResponse(null, { status: 404 })),
  http.get(/\/models\/plants\//, () => new HttpResponse(null, { status: 404 })),
  http.get('/api/garden', () => HttpResponse.json(demoGarden)),
  http.post('/api/garden', () => HttpResponse.json(demoGarden, { status: 201 })),
  http.patch('/api/garden', () => HttpResponse.json(demoGarden)),
  http.get('/api/geocode', () => HttpResponse.json(demoPlaces)),
  http.post('/api/areas', () => HttpResponse.json(demoArea, { status: 201 })),
  http.patch('/api/areas/:id', ({ params }) => HttpResponse.json({ ...demoArea, id: idOf(params) } satisfies Area)),
  http.delete('/api/areas/:id', noContent),
  http.post('/api/areas/:id/pots', () => HttpResponse.json(demoPot, { status: 201 })),
  http.patch('/api/pots/:id', ({ params }) => HttpResponse.json({ ...demoPot, id: idOf(params) } satisfies Pot)),
  http.delete('/api/pots/:id', noContent),
  http.post('/api/pots/:id/area', ({ params }) => HttpResponse.json({ ...demoPot, id: idOf(params) } satisfies Pot)),
  http.post('/api/farm/plant', () => HttpResponse.json(demoPot, { status: 201 })),
  http.post('/api/pots/:id/plants', () => HttpResponse.json(demoPlant, { status: 201 })),
  http.post('/api/areas/:id/plantings', () => HttpResponse.json([demoPot], { status: 201 })),
  http.get('/api/catalogue', () => HttpResponse.json(demoCatalogue)),
  http.get('/api/plant-search', () => HttpResponse.json(demoOnline)),
  http.patch('/api/plants/:id', ({ params }) =>
    HttpResponse.json({ ...demoPlant, id: idOf(params), milestone: null } satisfies PlantChanged),
  ),
  http.post('/api/plants/:id/picked', () =>
    HttpResponse.json({ log_id: 30, harvests: 4, picked: 4, milestone: null, finished: false, message: 'Tomato: 4 picked.' } satisfies PickedOut),
  ),
  http.delete('/api/plants/:id', noContent),
  http.patch('/api/care-profiles/:id', ({ params }) => HttpResponse.json({ ...demoProfile, id: idOf(params) } satisfies CareProfile)),
  http.get('/api/today', () => HttpResponse.json(demoToday)),
  http.post('/api/pots/:id/water', () => HttpResponse.json(demoAction)),
  http.post('/api/quests/:id/complete', () => HttpResponse.json(demoAction)),
  http.post('/api/answers/undo', () =>
    HttpResponse.json({ log_ids: [demoAction.log_id], message: 'Undone. The quest is open again.' } satisfies UndoOut),
  ),
  http.get('/api/plants/:id/journal', () => HttpResponse.json(demoJournal)),
  http.get('/api/propagations', () => HttpResponse.json([])),
  http.get('/api/seed-tin', () => HttpResponse.json([])),
  http.post('/api/plants/:id/journal/seen', noContent),
  http.post('/api/plants/:id/symptoms', () => HttpResponse.json(demoThread)),
  http.get('/api/pots/:id/history', () => HttpResponse.json(demoHistory)),
  http.patch('/api/picked/:id', noContent),
  http.get('/api/farm', () => HttpResponse.json(demoFarm)),
  http.get('/api/farm/animals', () => HttpResponse.json(demoAnimals)),
  http.get('/api/almanac/sowing', () => HttpResponse.json(demoSowingCalendar)),
  http.get('/api/wrap-up', () => HttpResponse.json(demoWrapUp)),
  http.post('/api/wrap-up/seen', noContent),
  http.post('/api/season/seen', noContent),
  http.post('/api/firsts/seen', noContent),
  http.get('/api/postcards', () => HttpResponse.json(demoPostcards)),
  http.get('/api/harvests', () => HttpResponse.json(demoHarvests)),
  http.get('/api/kitchen/larder', () => HttpResponse.json(demoLarder)),
  http.get('/api/workshop', () => HttpResponse.json(demoWorkshop)),
  http.post('/api/workshop/gather', () => HttpResponse.json(demoWorkshop.basket[0], { status: 201 })),
  http.get('/api/workshop/candles', () => HttpResponse.json(demoCandles)),
  http.post('/api/workshop/candles', () =>
    HttpResponse.json({ id: 1, poured_on: '2026-06-10', ready_on: '2026-06-11', ready: false, decoration_id: null } satisfies Candle, { status: 201 }),
  ),
  http.post('/api/workshop/candles/:id/set-out', ({ params }) =>
    HttpResponse.json({ id: idOf(params), poured_on: '2026-06-10', ready_on: '2026-06-11', ready: true, decoration_id: 9 } satisfies Candle),
  ),
  http.post('/api/workshop/press', () => HttpResponse.json(demoWorkshop.pressings[1], { status: 201 })),
  http.get('/api/workshop/rack', () => HttpResponse.json(demoRack)),
  http.post('/api/workshop/rack/hang', () => HttpResponse.json(demoRack.dryings[0], { status: 201 })),
  http.post('/api/workshop/rack/make', () => HttpResponse.json(demoRack.pieces[0], { status: 201 })),
  http.post('/api/workshop/frames', () => HttpResponse.json(demoWorkshop.frames[0], { status: 201 })),
  http.get('/api/kitchen/book', () => HttpResponse.json(demoRecipeBook)),
  http.post('/api/kitchen/batches/:id/real', ({ params }) =>
    HttpResponse.json({ id: Number(params.id), produce: 'Basil', made_on: '2026-06-10', made_real_on: '2026-06-12', photo_url: null }, { status: 201 }),
  ),
  http.post('/api/kitchen/batches', () => HttpResponse.json({ id: 1, method: 'pesto', plant_key: 'basil', made_on: '2026-07-01' }, { status: 201 })),
  // Nothing waits to be claimed by default, so the album opens on the level; a test that wants a ready project serves
  // demoProjects whole.
  http.get('/api/projects', () => HttpResponse.json(demoProjects.filter(({ complete, claimed }) => !complete || claimed))),
  http.post('/api/projects/:key/claim', () => HttpResponse.json(demoClaim)),
  http.get('/api/projects/year', () => HttpResponse.json(demoGardenYear)),
  http.get('/api/almanac', () => HttpResponse.json(demoAlmanac)),
  http.get('/api/restoration', () => HttpResponse.json(demoRestoration)),
  http.get('/api/firsts', () => HttpResponse.json(demoFirsts)),
  http.get('/api/trials/records', () => HttpResponse.json([])),
  http.get('/api/year-book', () => HttpResponse.json({ years: [2026, 2025] })),
  http.get('/api/year-book/:year', ({ params }) => HttpResponse.json(demoYearBooks[Number(params.year)])),
  http.get('/api/on-this-day', () => HttpResponse.json({ memories: [] })),
  http.get('/api/year-on-year/:year', ({ params }) =>
    HttpResponse.json({ year: Number(params.year), to_date: null, lines: [] }),
  ),
  http.get('/api/kitchen/pantry', () => HttpResponse.json([])),
  http.get('/api/almanac/plants', () => HttpResponse.json(demoPlantCards)),
  http.get('/api/almanac/lessons', () => HttpResponse.json(demoLessons)),
  http.get('/api/photos', () => HttpResponse.json(demoPhotos)),
  http.post('/api/postcards', () => HttpResponse.json(demoPostcards[0], { status: 201 })),
  http.post('/api/farm/buy', () => HttpResponse.json(demoBuy)),
  http.post('/api/farm/home/upgrade', () => HttpResponse.json({ coins: 90, home_level: 1 } satisfies UpgradeHomeOut)),
  http.post('/api/farm/land/:key', ({ params }) => HttpResponse.json({ coins: 100, key: String(params.key) } satisfies LandBought)),
  http.post('/api/farm/landscape', () => HttpResponse.json({ coins: 90, spent: 10 } satisfies Landscaped)),
  http.post<{ id: string }, Pick<Decoration, 'x' | 'y' | 'turns'>>('/api/farm/decorations/:id/place', async ({ params, request }) => {
    const { x, y, turns } = await request.json()
    return HttpResponse.json({ ...placed, id: idOf(params), x, y, turns } satisfies Decoration)
  }),
  http.patch<{ id: string }, Pick<Decoration, 'lit'>>('/api/farm/decorations/:id', async ({ params, request }) => {
    const { lit } = await request.json()
    return HttpResponse.json({ ...placed, id: idOf(params), lit } satisfies Decoration)
  }),
  http.post('/api/farm/decorations/:id/store', ({ params }) =>
    HttpResponse.json({ ...stored, id: idOf(params), x: null, y: null } satisfies Decoration),
  ),
  http.post('/api/farm/furniture/buy', () => HttpResponse.json({ coins: 20, furniture: storedPiece } satisfies BuyPieceOut)),
  http.post<{ id: string }, Pick<Furniture, 'interior' | 'x' | 'y' | 'turns'>>('/api/farm/furniture/:id/place', async ({ params, request }) => {
    const { interior, x, y, turns } = await request.json()
    return HttpResponse.json({ ...placedPiece, id: idOf(params), interior, x, y, turns } satisfies Furniture)
  }),
  http.post('/api/farm/furniture/:id/store', ({ params }) =>
    HttpResponse.json({ ...storedPiece, id: idOf(params), interior: null, x: null, y: null } satisfies Furniture),
  ),
  http.get('/api/farm/sightings', () => HttpResponse.json([] satisfies Sighting[])),
  http.get('/api/farm/broods', () => HttpResponse.json([] satisfies Brood[])),
  http.get('/api/farm/counts', () => HttpResponse.json(noCounts)),
  http.post('/api/farm/counts', () => HttpResponse.json({ id: 1, counted_on: '2026-01-15', seconds: 0, tally: {} } satisfies VisitorCount)),
  http.put<{ id: string }, Pick<VisitorCount, 'tally'>>('/api/farm/counts/:id', async ({ params, request }) =>
    HttpResponse.json({ id: idOf(params), counted_on: '2026-01-15', seconds: 60, ...(await request.json()) } satisfies VisitorCount),
  ),
  http.get('/api/farm/sketches', () => HttpResponse.json([] satisfies Sketch[])),
  http.post<never, Pick<Sketch, 'visitor_key' | 'act'>>('/api/farm/sketches', async ({ request }) =>
    HttpResponse.json({ ...(await request.json()), seen_at: '2026-01-15T18:00:00Z', temp_f: 41.5, precip_in: 0.3 } satisfies Sketch, { status: 201 }),
  ),
  http.post('/api/farm/sightings/:kind', ({ params }) =>
    HttpResponse.json({ ...unseen, kind: String(params.kind), first_seen_at: '2026-01-15T18:00:00Z' } satisfies Sighting),
  ),
  http.get('/api/weather/now', () => HttpResponse.json(demoWeatherNow)),
  http.get('/api/outlook', () => HttpResponse.json(demoOutlook)),
  http.get('/api/pairing', () => HttpResponse.json({ access: 'local', on_laptop: true } satisfies Asking)),
  http.post('/api/pairing', () => HttpResponse.json({ access: 'paired' } satisfies AccessOut, { status: 201 })),
  http.post('/api/pairing/codes', () => HttpResponse.json(demoCode, { status: 201 })),
  http.get('/api/pairing/codes/:id', () => HttpResponse.json({ expires_in: 300, code_works: true } satisfies CodeLeft)),
  http.get('/api/pairing/phone', () => HttpResponse.json(demoPhoneSetup)),
  http.get('/api/pairing/devices', () => HttpResponse.json(demoDevices)),
  http.delete('/api/pairing/devices/:id', noContent),
  http.get('/api/pairing/browsers', () => HttpResponse.json(demoBrowsers)),
  http.delete('/api/pairing/browsers/:id', noContent),
  http.get('/api/push', () => HttpResponse.json(demoPush)),
  http.put('/api/push/subscription', noContent),
  http.delete('/api/push/subscription', noContent),
  http.get('/api/timezone', () => HttpResponse.json({ timezone: 'America/Chicago' })),
  http.get('/api/town', () => HttpResponse.json(null)),
]

export const server = setupServer(...handlers)
