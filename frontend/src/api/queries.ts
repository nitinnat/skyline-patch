import { type DefaultOptions, type QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { api, ApiError } from './client'
import type { PhotoFilter } from './types'

export const keys = {
  garden: ['garden'],
  today: ['today'],
  outlook: ['outlook'],
  farm: ['farm'],
  sightings: ['sightings'],
  sketches: ['sketches'],
  broods: ['broods'],
  counts: ['counts'],
  wrapUp: ['wrap-up'],
  postcards: ['postcards'],
  harvests: ['harvests'],
  larder: ['larder'],
  recipeBook: ['recipe-book'],
  projects: ['projects'],
  gardenYear: ['projects', 'year'],
  almanac: ['almanac'],
  hive: ['hive'],
  workshop: ['workshop'],
  candles: ['workshop', 'candles'],
  rack: ['workshop', 'rack'],
  coop: ['coop'],
  animals: ['animals'],
  mothSheet: ['moth-sheet'],
  restoration: ['restoration'],
  firsts: ['firsts'],
  yearBooks: ['year-book'],
  yearBook: (year: number) => ['year-book', year],
  onThisDay: (day: string) => ['on-this-day', day],
  yearOnYear: (year: number, day: string) => ['year-on-year', year, day],
  pantry: ['pantry'],
  plantCards: ['almanac', 'plants'],
  lessons: ['almanac', 'lessons'],
  photos: (filter: PhotoFilter) => ['photos', filter],
  history: (potId: number) => ['history', potId],
  journal: (plantId: number) => ['journal', plantId],
  propagations: ['propagations'],
  seedTin: ['seed-tin'],
  plans: ['plans'],
}

export const retry = (failures: number, error: Error) =>
  failures < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500)

// The default network mode parks a request made while the browser says it is offline and sends it later,
// so a tap in the garden could be logged hours afterwards. Always send at once and fail visibly instead.
export const defaultOptions: DefaultOptions = {
  queries: { retry, networkMode: 'always' },
  mutations: { networkMode: 'always' },
}

export const invalidateCoinsAndQuests = (client: QueryClient) =>
  Promise.all([keys.today, keys.outlook, keys.farm, keys.wrapUp, keys.projects].map((queryKey) => client.invalidateQueries({ queryKey })))

export const invalidateGarden = (client: QueryClient) =>
  Promise.all([client.invalidateQueries({ queryKey: keys.garden }), invalidateCoinsAndQuests(client)])

export const invalidateHistory = (client: QueryClient, potId: number) =>
  client.invalidateQueries({ queryKey: keys.history(potId) })

const gardenIfAny = () =>
  api.getGarden().catch((error: unknown) => {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  })

export const useGarden = () => useQuery({ queryKey: keys.garden, queryFn: gardenIfAny })
export const useToday = () => useQuery({ queryKey: keys.today, queryFn: api.getToday })
export const useFarm = () => useQuery({ queryKey: keys.farm, queryFn: api.getFarm })
export const usePostcards = () => useQuery({ queryKey: keys.postcards, queryFn: api.getPostcards })
export const useHarvests = () => useQuery({ queryKey: keys.harvests, queryFn: api.getHarvests })
export const useLarder = () => useQuery({ queryKey: keys.larder, queryFn: api.getLarder })
export const useRecipeBook = () => useQuery({ queryKey: keys.recipeBook, queryFn: api.getRecipeBook })
export const useProjects = () => useQuery({ queryKey: keys.projects, queryFn: api.getProjects })
export const useGardenYear = () => useQuery({ queryKey: keys.gardenYear, queryFn: api.getGardenYear })
export const useAlmanac = () => useQuery({ queryKey: keys.almanac, queryFn: api.getAlmanac })
export const useRestoration = () => useQuery({ queryKey: keys.restoration, queryFn: api.getRestoration })
export const useFirsts = () => useQuery({ queryKey: keys.firsts, queryFn: api.getFirsts })
export const useHive = () => useQuery({ queryKey: keys.hive, queryFn: api.getHive })
export const useWorkshop = () => useQuery({ queryKey: keys.workshop, queryFn: api.getWorkshop })
export const useCandles = () => useQuery({ queryKey: keys.candles, queryFn: api.getCandles })
export const useRack = () => useQuery({ queryKey: keys.rack, queryFn: api.getRack })
export const useAnimals = () => useQuery({ queryKey: keys.animals, queryFn: api.getAnimals })
export const useCoop = () => useQuery({ queryKey: keys.coop, queryFn: api.getCoop })
export const useMothSheet = (out: boolean) => useQuery({ queryKey: keys.mothSheet, queryFn: api.getMothSheet, enabled: out })
export const useYearBooks = () => useQuery({ queryKey: keys.yearBooks, queryFn: api.getYearBooks })
export const useYearBook = (year: number) =>
  useQuery({ queryKey: keys.yearBook(year), queryFn: () => api.getYearBook(year) })
export const useOnThisDay = (day: string) => useQuery({ queryKey: keys.onThisDay(day), queryFn: api.getOnThisDay })
// `day` refetches a year under way each new day; a past year's lines never change.
export const useYearOnYear = (year: number, day: string, enabled = true) =>
  useQuery({ queryKey: keys.yearOnYear(year, day), queryFn: () => api.getYearOnYear(year), enabled })
export const usePantry = () => useQuery({ queryKey: keys.pantry, queryFn: api.getPantry })
export const usePlantCards = () => useQuery({ queryKey: keys.plantCards, queryFn: api.getPlantCards })
export const useLessons = () => useQuery({ queryKey: keys.lessons, queryFn: api.getLessons })
export const usePhotos = (filter: PhotoFilter) =>
  useInfiniteQuery({
    queryKey: keys.photos(filter),
    queryFn: ({ pageParam }) => api.getPhotos(filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: (page) => page.next_offset ?? undefined,
  })
export const useSightings = () => useQuery({ queryKey: keys.sightings, queryFn: api.getSightings })
export const useCounts = () => useQuery({ queryKey: keys.counts, queryFn: api.getCounts })
export const useSketches = () => useQuery({ queryKey: keys.sketches, queryFn: api.getSketches })
export const useBroods = () => useQuery({ queryKey: keys.broods, queryFn: api.getBroods })
export const useJournal = (plantId: number) =>
  useQuery({ queryKey: keys.journal(plantId), queryFn: () => api.getJournal(plantId) })
export const usePropagations = () => useQuery({ queryKey: keys.propagations, queryFn: api.getPropagations })
export const useSeedTin = () => useQuery({ queryKey: keys.seedTin, queryFn: api.getSeedTin })
export const useWrapUp = (enabled: boolean) => useQuery({ queryKey: keys.wrapUp, queryFn: api.getWrapUp, enabled })
