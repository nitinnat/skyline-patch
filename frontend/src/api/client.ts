import type {
  AccessOut,
  ActionOut,
  Almanac,
  Hive,
  Bunch,
  Candle,
  Candles,
  GatherKind,
  Pressing,
  PressedFrame,
  Workshop,
  DriedKind,
  DriedPiece,
  Drying,
  Rack,
  Animals,
  Coop,
  MothSheet,
  EggsCollected,
  HoneyCollected,
  AnswerAllOut,
  Area,
  AreaCreate,
  AreaPatch,
  Asking,
  Batch,
  Brood,
  CodeLeft,
  BuyOut,
  BuyPieceOut,
  CareProfile,
  CataloguePlant,
  ClaimOut,
  CompleteIn,
  CountsBySeason,
  Crop,
  FarmBed,
  Decoration,
  FarmOut,
  FedOut,
  DueFirst,
  Firsts,
  Furniture,
  Garden,
  GardenCreate,
  GardenPatch,
  GardenYear,
  Harvests,
  HistoryEntry,
  Journal,
  LandBought,
  LandFuture,
  Landscaped,
  LandscapeTile,
  Larder,
  MadeBatch,
  MadeOut,
  Memory,
  YearOnYear,
  OnlinePlant,
  PantryJar,
  Opened,
  PairedDevice,
  PairingCode,
  PhoneSetup,
  PhotoFilter,
  PhotosPage,
  PickedOut,
  PlotFuture,
  PickIn,
  Place,
  Plant,
  PlantCards,
  PlantChanged,
  PlantCreate,
  PlanItem,
  PlanItemIn,
  Plans,
  PlantingIn,
  PlantOutIn,
  PlantingItem,
  PlantPatch,
  Pot,
  PotCreate,
  PotPatch,
  PotSize,
  Postcard,
  PotPhotoOut,
  ProfilePatch,
  Project,
  PropagationLog,
  PropagationMethod,
  PushOut,
  RecipeBook,
  Restoration,
  SeasonLessons,
  SeedPacket,
  Sighting,
  Sketch,
  SowIn,
  SowingCalendar,
  Symptom,
  SymptomOut,
  Tally,
  TodayOut,
  Town,
  TrialPlantingIn,
  TrialRecord,
  UndoOut,
  UpgradeHomeOut,
  VisitorCount,
  WaterIn,
  YearBook,
  Outlook,
  WeatherNow,
  WrapUp,
  WoodGathered,
} from './types'
import type { InteriorKey } from '../interior/plan'
import type { SketchAct } from '../world/sketches'
import { oncePerWish } from './buyRequests'
import { KEY_HEADER, keepLaptopKey, keepReadPass, laptopKey } from './laptop'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly detail: string,
  ) {
    super(detail)
    this.name = 'ApiError'
  }
}

async function errorDetail(response: Response): Promise<string> {
  const body: { detail?: string | { msg: string }[] } | null = await response.json().catch(() => null)
  const detail = body?.detail
  return (
    (typeof detail === 'string' ? detail : Array.isArray(detail) ? detail.map(({ msg }) => msg).join(' ') : '') ||
    response.statusText ||
    `Something went wrong (${response.status}).`
  )
}

// The backend refuses API requests without this header: another site cannot add it to a request it makes, and a
// link or form cannot add it at all. A browser opened with bin/open-game also sends the laptop's key.
async function request(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers)
  headers.set('X-Garden-Request', '1')
  const key = laptopKey()
  if (key) headers.set(KEY_HEADER, key)
  const response = await fetch(`/api${path}`, { ...init, headers }).catch(() => {
    throw new ApiError(0, 'Could not reach the garden. Check your connection.')
  })
  if (!response.ok) throw new ApiError(response.status, await errorDetail(response))
  return response
}

const json = async <T>(path: string, init?: RequestInit): Promise<T> => (await request(path, init)).json()

const jsonBody = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
})

const send = <T>(method: string, path: string, body: unknown) => json<T>(path, jsonBody(method, body))

const remove = async (path: string) => {
  await request(path, { method: 'DELETE' })
}

const upload = (path: string, file: File) => {
  const body = new FormData()
  body.append('file', file)
  return json<PotPhotoOut>(path, { method: 'POST', body })
}

export const api = {
  getGarden: () => json<Garden>('/garden'),
  createGarden: (body: GardenCreate) => send<Garden>('POST', '/garden', body),
  updateGarden: (body: GardenPatch) => send<Garden>('PATCH', '/garden', body),
  geocode: (q: string) => json<Place[]>(`/geocode?${new URLSearchParams({ q })}`),
  timezoneAt: (lat: number, lon: number) =>
    json<{ timezone: string }>(`/timezone?${new URLSearchParams({ lat: String(lat), lon: String(lon) })}`),
  townAt: (lat: number, lon: number) =>
    json<Town | null>(`/town?${new URLSearchParams({ lat: String(lat), lon: String(lon) })}`),
  weatherNow: () => json<WeatherNow>('/weather/now'),
  outlook: () => json<Outlook>('/outlook'),
  createArea: (body: AreaCreate) => send<Area>('POST', '/areas', body),
  updateArea: (id: number, body: AreaPatch) => send<Area>('PATCH', `/areas/${id}`, body),
  deleteArea: (id: number) => remove(`/areas/${id}`),
  createPot: (areaId: number, body: PotCreate) => send<Pot>('POST', `/areas/${areaId}/pots`, body),
  updatePot: (id: number, body: PotPatch) => send<Pot>('PATCH', `/pots/${id}`, body),
  deletePot: (id: number) => remove(`/pots/${id}`),
  plantAt: (body: { x: number; y: number; size: PotSize; plant: PlantCreate }) => send<Pot>('POST', '/farm/plant', body),
  movePotTo: (id: number, areaId: number) => send<Pot>('POST', `/pots/${id}/area`, { area_id: areaId }),
  addPlant: (potId: number, body: PlantCreate) => send<Plant>('POST', `/pots/${potId}/plants`, body),
  plantMany: (areaId: number, items: PlantingItem[]) => send<Pot[]>('POST', `/areas/${areaId}/plantings`, { items }),
  searchCatalogue: (q: string, sowing?: { limit: number }) =>
    json<CataloguePlant[]>(`/catalogue?${new URLSearchParams({ q, ...(sowing && { seeds: 'true', limit: String(sowing.limit) }) })}`),
  searchOnline: (q: string) => json<OnlinePlant[]>(`/plant-search?${new URLSearchParams({ q })}`),
  updatePlant: (id: number, body: PlantPatch) => send<PlantChanged>('PATCH', `/plants/${id}`, body),
  removePlant: (id: number, reason: 'died' | 'removed') => remove(`/plants/${id}?reason=${reason}`),
  updateProfile: (id: number, body: ProfilePatch) => send<CareProfile>('PATCH', `/care-profiles/${id}`, body),
  getToday: () => json<TodayOut>('/today'),
  waterPot: (potId: number, body: WaterIn) => send<ActionOut>('POST', `/pots/${potId}/water`, body),
  completeQuest: (questId: number, body: CompleteIn) => send<ActionOut>('POST', `/quests/${questId}/complete`, body),
  shelterAll: () => json<AnswerAllOut>('/quests/protect/answer-all', { method: 'POST' }),
  waterAll: (questIds: number[], on?: string) =>
    send<AnswerAllOut>('POST', '/quests/water/answer-all', { quest_ids: questIds, on }),
  undoAnswers: (logIds: number[]) => send<UndoOut>('POST', '/answers/undo', { log_ids: logIds }),
  feedPot: (potId: number, on?: string) => send<FedOut>('POST', `/pots/${potId}/fed`, { on }),
  propagate: (plantId: number, method: PropagationMethod, on?: string) =>
    send<FedOut>('POST', `/plants/${plantId}/propagated`, { method, on }),
  getPropagations: () => json<PropagationLog[]>('/propagations'),
  getSeedTin: () => json<SeedPacket[]>('/seed-tin'),
  addPotNote: (potId: number, note: string) => send<{ log_id: number }>('POST', `/pots/${potId}/note`, { note }),
  addPotPhoto: (potId: number, file: File) => upload(`/pots/${potId}/photo`, file),
  addPlantPhoto: (plantId: number, file: File) => upload(`/plants/${plantId}/photo`, file),
  getJournal: (plantId: number) => json<Journal>(`/plants/${plantId}/journal`),
  lookCloser: (plantId: number, symptom: Symptom) =>
    send<SymptomOut>('POST', `/plants/${plantId}/symptoms`, { symptom }),
  pickPlant: (plantId: number, body: PickIn) => send<PickedOut>('POST', `/plants/${plantId}/picked`, body),
  setPickedCount: async (logId: number, count: number | null) => {
    await request(`/picked/${logId}`, jsonBody('PATCH', { count }))
  },
  markJournalSeen: (plantId: number) => request(`/plants/${plantId}/journal/seen`, { method: 'POST' }),
  getHistory: (potId: number, limit?: number) =>
    json<HistoryEntry[]>(`/pots/${potId}/history${limit ? `?limit=${limit}` : ''}`),
  getWrapUp: () => json<WrapUp>('/wrap-up'),
  markWrapUpSeen: () => request('/wrap-up/seen', { method: 'POST' }),
  markSeasonSeen: (season: string) => request('/season/seen', jsonBody('POST', { season })),
  getHarvests: () => json<Harvests>('/harvests'),
  getLarder: () => json<Larder>('/kitchen/larder'),
  getRecipeBook: () => json<RecipeBook>('/kitchen/book'),
  makeBatch: (method: string, plantKey: string) => send<Batch>('POST', '/kitchen/batches', { method, plant_key: plantKey }),
  makeReal: (batchId: number, file?: File) => {
    const body = new FormData()
    if (file) body.append('file', file)
    return json<MadeBatch>(`/kitchen/batches/${batchId}/real`, { method: 'POST', body })
  },
  getProjects: () => json<Project[]>('/projects'),
  getGardenYear: () => json<GardenYear>('/projects/year'),
  claimProject: (key: string) => json<ClaimOut>(`/projects/${key}/claim`, { method: 'POST' }),
  getAlmanac: () => json<Almanac>('/almanac'),
  getFirsts: () => json<Firsts>('/firsts'),
  getYearBooks: () => json<{ years: number[] }>('/year-book'),
  getYearBook: (year: number) => json<YearBook>(`/year-book/${year}`),
  markFirstSeen: ({ kind, year }: DueFirst) => request('/firsts/seen', jsonBody('POST', { kind, year })),
  getOnThisDay: () => json<{ memories: Memory[] }>('/on-this-day'),
  getYearOnYear: (year: number) => json<YearOnYear>(`/year-on-year/${year}`),
  getPantry: () => json<PantryJar[]>('/kitchen/pantry'),
  getHive: () => json<Hive>('/farm/hive'),
  collectHoney: () => json<HoneyCollected>('/farm/hive/collect', { method: 'POST' }),
  getWorkshop: () => json<Workshop>('/workshop'),
  gather: (source_kind: GatherKind, source_id: number) =>
    json<Bunch>('/workshop/gather', jsonBody('POST', { source_kind, source_id })),
  press: (bunch_id: number) => json<Pressing>('/workshop/press', jsonBody('POST', { bunch_id })),
  getCandles: () => json<Candles>('/workshop/candles'),
  pourCandle: () => json<Candle>('/workshop/candles', { method: 'POST' }),
  setOutCandle: (id: number) => json<Candle>(`/workshop/candles/${id}/set-out`, { method: 'POST' }),
  getRack: () => json<Rack>('/workshop/rack'),
  hang: (bunch_id: number) => json<Drying>('/workshop/rack/hang', jsonBody('POST', { bunch_id })),
  makeDried: (kind: DriedKind, drying_ids: number[]) =>
    json<DriedPiece>('/workshop/rack/make', jsonBody('POST', { kind, drying_ids })),
  frame: (pressing_ids: number[]) => json<PressedFrame>('/workshop/frames', jsonBody('POST', { pressing_ids })),
  getCoop: () => json<Coop>('/farm/henhouse'),
  getMothSheet: () => json<MothSheet>('/farm/moth-sheet'),
  collectEggs: () => json<EggsCollected>('/farm/henhouse/collect', { method: 'POST' }),
  getPlantCards: () => json<PlantCards>('/almanac/plants'),
  getLessons: () => json<SeasonLessons>('/almanac/lessons'),
  getPhotos: (filter: PhotoFilter, offset: number) =>
    json<PhotosPage>(`/photos?${new URLSearchParams(Object.entries({ ...filter, offset }).map(([key, value]) => [key, String(value)]))}`),
  getPostcards: () => json<Postcard[]>('/postcards'),
  addPostcard: (image: Blob, card: Pick<Postcard, 'season' | 'year' | 'kind'> & { caption?: string }) => {
    const body = new FormData()
    body.append('file', image, `postcard.${image.type.split('/')[1]}`)
    for (const [field, value] of Object.entries(card)) if (value !== undefined) body.append(field, String(value))
    return json<Postcard>('/postcards', { method: 'POST', body })
  },
  getFarm: () => json<FarmOut>('/farm'),
  buyItem: oncePerWish((item_key, request_id) => send<BuyOut>('POST', '/farm/buy', { item_key, request_id })),
  getAnimals: () => json<Animals>('/farm/animals'),
  adopt: oncePerWish((species, request_id) => send<Animals>('POST', '/farm/animals/adopt', { species, request_id })),
  upgradeHome: (key: string) => send<UpgradeHomeOut>('POST', '/farm/home/upgrade', { key }),
  buyLand: (key: string) => json<LandBought>(`/farm/land/${key}`, { method: 'POST' }),
  getRestoration: () => json<Restoration>('/restoration'),
  chooseFuture: (key: string, future: LandFuture | null) => send<PlotFuture>('PUT', `/restoration/${key}`, { future }),
  sowMeadow: (key: string) => json<PlotFuture>(`/restoration/${key}/sow`, { method: 'POST' }),
  layTrail: (key: string, tiles: [number, number][]) => send<PlotFuture>('PUT', `/restoration/${key}/trail`, { tiles }),
  placeDecoration: (id: number, x: number, y: number, turns: number) =>
    send<Decoration>('POST', `/farm/decorations/${id}/place`, { x, y, turns }),
  landscape: (kind: string | null, spots: Pick<LandscapeTile, 'x' | 'y' | 'layer'>[]) =>
    send<Landscaped>('POST', '/farm/landscape', { kind, spots }),
  switchLamp: (id: number, lit: boolean) => send<Decoration>('PATCH', `/farm/decorations/${id}`, { lit }),
  storeDecoration: (id: number) => json<Decoration>(`/farm/decorations/${id}/store`, { method: 'POST' }),
  gatherWood: () => json<WoodGathered>('/farm/wood/gather', { method: 'POST' }),
  makeFromWood: oncePerWish((key, request_id) => send<MadeOut>('POST', '/farm/wood/make', { key, request_id })),
  bedCrops: () => json<Crop[]>('/beds/crops'),
  plantBed: (id: number, body: PlantingIn) => send<FarmBed>('POST', `/beds/${id}/plantings`, body),
  plans: () => json<Plans>('/plans'),
  planItem: (season: string, body: PlanItemIn) => send<PlanItem>('POST', `/plans/${season}/items`, body),
  unplanItem: (id: number) => remove(`/plans/items/${id}`),
  trialPlants: (q: string) => json<Crop[]>(`/trials/plants?${new URLSearchParams({ q })}`),
  startTrials: async (id: number) => {
    await request(`/trials/${id}`, { method: 'PUT' })
  },
  endTrials: (id: number) => remove(`/trials/${id}`),
  sowTrial: async (id: number, body: TrialPlantingIn) => {
    await request(`/trials/${id}/plantings`, jsonBody('POST', body))
  },
  clearTrial: (id: number, trialId: number) => remove(`/trials/${id}/plantings/${trialId}`),
  endTrial: async (id: number, trialId: number) => {
    await request(`/trials/${id}/plantings/${trialId}/end`, { method: 'POST' })
  },
  trialRecords: () => json<TrialRecord[]>('/trials/records'),
  buyPiece: oncePerWish((item_key, request_id) =>
    send<BuyPieceOut>('POST', '/farm/furniture/buy', { item_key, request_id }),
  ),
  placePiece: (id: number, spot: { interior: InteriorKey; x: number; y: number; turns: number }) =>
    send<Furniture>('POST', `/farm/furniture/${id}/place`, spot),
  storePiece: (id: number) => json<Furniture>(`/farm/furniture/${id}/store`, { method: 'POST' }),
  buildGreenhouse: () => json<{ coins: number }>('/greenhouse/build', { method: 'POST' }),
  addTray: () => json<{ id: number; slot: number }>('/greenhouse/trays', { method: 'POST' }),
  sow: (trayId: number, body: SowIn) =>
    send<{ plant_id: number; first_cell: number }>('POST', `/greenhouse/trays/${trayId}/sowings`, body),
  getSowingCalendar: (plan: string | null) =>
    json<SowingCalendar>(`/almanac/sowing${plan ? `?${new URLSearchParams({ plan })}` : ''}`),
  markSprouted: (plantId: number) => request(`/greenhouse/sowings/${plantId}/sprouted`, { method: 'POST' }),
  potUp: (plantId: number, potId: number) =>
    send<{ plant_id: number; pot_id: number }>('POST', `/greenhouse/sowings/${plantId}/pot-up`, { pot_id: potId }),
  plantOut: (plantId: number, body: PlantOutIn) =>
    send<{ plant_id: number; planted: number; left: number }>('POST', `/greenhouse/sowings/${plantId}/plant-out`, body),
  getSightings: () => json<Sighting[]>('/farm/sightings'),
  recordSighting: (kind: string) => json<Sighting>(`/farm/sightings/${kind}`, { method: 'POST' }),
  seenForReal: ({ kind, seenOn, photo }: { kind: string; seenOn: string; photo?: File }) => {
    const body = new FormData()
    body.append('seen_on', seenOn)
    if (photo) body.append('file', photo)
    return json<Sighting>(`/farm/sightings/${kind}/real`, { method: 'POST', body })
  },
  getCounts: () => json<CountsBySeason>('/farm/counts'),
  startCount: () => json<VisitorCount>('/farm/counts', { method: 'POST' }),
  keepCount: (id: number, tally: Tally) => send<VisitorCount>('PUT', `/farm/counts/${id}`, { tally }),
  getSketches: () => json<Sketch[]>('/farm/sketches'),
  keepSketch: (body: { visitor_key: string; act: SketchAct }) => send<Sketch>('POST', '/farm/sketches', body),
  getBroods: () => json<Brood[]>('/farm/broods'),
  layBrood: (kind: string, plantId: number) => send<Brood[]>('POST', '/farm/broods', { kind, plant_id: plantId }),
  getAccess: async () => {
    const asking = await json<Asking>('/pairing')
    keepReadPass(asking.read_pass)
    return asking
  },
  openOnLaptop: async (token: string) => {
    const opened = await send<Opened>('POST', '/pairing/laptop', { token })
    if (opened.key) keepLaptopKey(opened.key)
    return opened
  },
  pair: (secret: { code: string } | { token: string }) => send<AccessOut>('POST', '/pairing', secret),
  newPairingCode: () => json<PairingCode>('/pairing/codes', { method: 'POST' }),
  getCodeLeft: (challenge: number) => json<CodeLeft>(`/pairing/codes/${challenge}`),
  getPhoneSetup: () => json<PhoneSetup>('/pairing/phone'),
  getPairedDevices: () => json<PairedDevice[]>('/pairing/devices'),
  removePairedDevice: (id: number) => remove(`/pairing/devices/${id}`),
  getLaptopBrowsers: () => json<PairedDevice[]>('/pairing/browsers'),
  removeLaptopBrowser: (id: number) => remove(`/pairing/browsers/${id}`),
  getPush: () => json<PushOut>('/push'),
  subscribePush: (subscription: PushSubscriptionJSON) => request('/push/subscription', jsonBody('PUT', subscription)),
  unsubscribePush: (endpoint: string) => request('/push/subscription', jsonBody('DELETE', { endpoint })),
}
