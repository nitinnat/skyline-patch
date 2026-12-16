import { http, HttpResponse } from 'msw'
import { afterEach, expect, test, vi } from 'vitest'
import {
  demoAction,
  demoBuy,
  demoCatalogue,
  demoFarm,
  demoGarden,
  demoHistory,
  demoOnline,
  demoPhoto,
  demoPlaces,
  demoProfile,
  demoToday,
  server,
} from '../test/handlers'
import { api, ApiError } from './client'
import type { AreaCreate, GardenCreate, PlantCreate, PlantingItem, PotCreate, WaterIn } from './types'

const [area] = demoGarden.areas
const [pot] = area.pots
const [plant] = pot.plants
const [placed, stored] = demoFarm.decorations
const photo = new File(['pixels'], 'leaf.jpg', { type: 'image/jpeg' })
const newGarden: GardenCreate = {
  name: 'Demo garden',
  latitude: 40.0,
  longitude: -100.0,
  timezone: 'America/Chicago',
  place_name: 'Demo Town',
}
const newArea: AreaCreate = { name: 'Porch', width_ft: 5, depth_ft: 3, sun: 'SW', rain_reaches: false }
const newPot: PotCreate = { x: 1, y: 2, size: 'M' }
const newPlant: PlantCreate = { name: 'Mint', variety: null, stage: 'seedling' }
const byKey: PlantCreate = { catalogue_key: 'tulsi', stage: 'growing' }
const online: PlantCreate = {
  scientific_name: 'Bergera koenigii',
  common_name: 'Curry Leaf',
  inat_id: 1579705,
  stage: 'growing',
}
const several: PlantingItem[] = [{ catalogue_key: 'mint', stage: 'seedling', size: 'S', count: 3 }]
const wetSoil: WaterIn = { answer: 'soil_wet', note: 'Damp' }

afterEach(() => vi.restoreAllMocks())

test.each<[string, string, string, () => Promise<unknown>, unknown, unknown]>([
  ['getGarden', 'GET', '/api/garden', () => api.getGarden(), undefined, demoGarden],
  ['createGarden', 'POST', '/api/garden', () => api.createGarden(newGarden), newGarden, demoGarden],
  [
    'updateGarden',
    'PATCH',
    '/api/garden',
    () => api.updateGarden({ outfit: 'weekend', beard: false }),
    { outfit: 'weekend', beard: false },
    demoGarden,
  ],
  ['geocode', 'GET', '/api/geocode?q=Demo+Town+%26+co', () => api.geocode('Demo Town & co'), undefined, demoPlaces],
  ['townAt', 'GET', '/api/town?lat=40.02&lon=-100.04', () => api.townAt(40.02, -100.04), undefined, null],
  ['createArea', 'POST', '/api/areas', () => api.createArea(newArea), newArea, area],
  ['updateArea', 'PATCH', '/api/areas/1', () => api.updateArea(1, { name: 'Porch' }), { name: 'Porch' }, area],
  ['deleteArea', 'DELETE', '/api/areas/1', () => api.deleteArea(1), undefined, undefined],
  ['createPot', 'POST', '/api/areas/1/pots', () => api.createPot(1, newPot), newPot, pot],
  ['updatePot', 'PATCH', '/api/pots/2', () => api.updatePot(2, { sheltered: true }), { sheltered: true }, { ...pot, id: 2 }],
  ['deletePot', 'DELETE', '/api/pots/2', () => api.deletePot(2), undefined, undefined],
  ['addPlant', 'POST', '/api/pots/2/plants', () => api.addPlant(2, newPlant), newPlant, plant],
  ['addPlant', 'POST', '/api/pots/2/plants', () => api.addPlant(2, byKey), byKey, plant],
  ['addPlant', 'POST', '/api/pots/2/plants', () => api.addPlant(2, online), online, plant],
  ['plantMany', 'POST', '/api/areas/1/plantings', () => api.plantMany(1, several), { items: several }, [pot]],
  [
    'searchCatalogue',
    'GET',
    '/api/catalogue?q=holy+basil',
    () => api.searchCatalogue('holy basil'),
    undefined,
    demoCatalogue,
  ],
  [
    'searchOnline',
    'GET',
    '/api/plant-search?q=curry+leaf',
    () => api.searchOnline('curry leaf'),
    undefined,
    demoOnline,
  ],
  [
    'updatePlant',
    'PATCH',
    '/api/plants/3',
    () => api.updatePlant(3, { stage: 'dormant' }),
    { stage: 'dormant' },
    { ...plant, id: 3, milestone: null },
  ],
  [
    'pickPlant',
    'POST',
    '/api/plants/2/picked',
    () => api.pickPlant(2, { lot: false, count: 6 }),
    { lot: false, count: 6 },
    { log_id: 30, harvests: 4, picked: 4, milestone: null, finished: false, message: 'Tomato: 4 picked.' },
  ],
  ['setPickedCount', 'PATCH', '/api/picked/30', () => api.setPickedCount(30, null), { count: null }, undefined],
  ['removePlant', 'DELETE', '/api/plants/3?reason=died', () => api.removePlant(3, 'died'), undefined, undefined],
  [
    'updateProfile',
    'PATCH',
    '/api/care-profiles/1',
    () => api.updateProfile(1, { min_temp_f: 45 }),
    { min_temp_f: 45 },
    demoProfile,
  ],
  ['getToday', 'GET', '/api/today', () => api.getToday(), undefined, demoToday],
  ['waterPot', 'POST', '/api/pots/1/water', () => api.waterPot(1, wetSoil), wetSoil, demoAction],
  [
    'completeQuest',
    'POST',
    '/api/quests/3/complete',
    () => api.completeQuest(3, { answer: 'done' }),
    { answer: 'done' },
    demoAction,
  ],
  ['getHistory', 'GET', '/api/pots/2/history', () => api.getHistory(2), undefined, demoHistory],
  ['getHistory', 'GET', '/api/pots/2/history?limit=10', () => api.getHistory(2, 10), undefined, demoHistory],
  ['getFarm', 'GET', '/api/farm', () => api.getFarm(), undefined, demoFarm],
  ['buyItem', 'POST', '/api/farm/buy', () => api.buyItem('fence'), { item_key: 'fence', request_id: expect.any(String) }, demoBuy],
  [
    'placeDecoration',
    'POST',
    '/api/farm/decorations/1/place',
    () => api.placeDecoration(1, 8, 16, 1),
    { x: 8, y: 16, turns: 1 },
    { ...placed, x: 8, y: 16, turns: 1 },
  ],
  ['storeDecoration', 'POST', '/api/farm/decorations/2/store', () => api.storeDecoration(2), undefined, stored],
  ['switchLamp', 'PATCH', '/api/farm/decorations/1', () => api.switchLamp(1, false), { lit: false }, { ...placed, lit: false }],
])('%s sends %s %s', async (_name, method, url, call, body, result) => {
  const fetchSpy = vi.spyOn(globalThis, 'fetch')

  await expect(call()).resolves.toEqual(result)

  expect(fetchSpy).toHaveBeenCalledOnce()
  const [sentUrl, init] = fetchSpy.mock.calls[0]
  expect([init?.method ?? 'GET', sentUrl]).toEqual([method, url])
  expect(typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body).toEqual(body)
  expect(new Headers(init?.headers).get('Content-Type')).toBe(body === undefined ? null : 'application/json')
  expect(new Headers(init?.headers).get('X-Garden-Request')).toBe('1')
})

test('addPotPhoto posts the file as multipart form data under the name file', async () => {
  let contentType: string | null = null
  let sent: FormDataEntryValue | null = null
  server.use(
    http.post('/api/pots/7/photo', async ({ request }) => {
      contentType = request.headers.get('Content-Type')
      sent = (await request.formData()).get('file')
      return HttpResponse.json({ log_id: 3, ...demoPhoto }, { status: 201 })
    }),
  )

  await expect(api.addPotPhoto(7, photo)).resolves.toEqual({ log_id: 3, ...demoPhoto })

  expect(contentType).toMatch(/^multipart\/form-data; boundary=/)
  expect(sent).toMatchObject({ type: 'image/jpeg', size: photo.size })
})

test('a string detail becomes the error detail', async () => {
  server.use(http.get('/api/garden', () => HttpResponse.json({ detail: 'No garden yet.' }, { status: 404 })))

  const error = await api.getGarden().catch((caught: unknown) => caught)

  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status: 404, detail: 'No garden yet.', message: 'No garden yet.' })
})

test('a list detail is joined into one message', async () => {
  const detail = [
    { loc: ['body', 'name'], msg: 'Field required', type: 'missing' },
    { loc: ['body', 'width_ft'], msg: 'Input should be less than or equal to 60', type: 'less_than_equal' },
  ]
  server.use(http.post('/api/areas', () => HttpResponse.json({ detail }, { status: 422 })))

  const error = await api.createArea(newArea).catch((caught: unknown) => caught)

  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status: 422, detail: 'Field required Input should be less than or equal to 60' })
})

test('a body that is not JSON gives the status text', async () => {
  server.use(
    http.get('/api/today', () => new HttpResponse('<h1>Bad Gateway</h1>', { status: 502, statusText: 'Bad Gateway' })),
  )

  const error = await api.getToday().catch((caught: unknown) => caught)

  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status: 502, detail: 'Bad Gateway' })
})

test.each([
  ['a body that is not JSON', '<h1>Bad Gateway</h1>'],
  ['an empty list detail', '{"detail": []}'],
  ['a body with no detail', '{}'],
])('%s with no status text still gives a message', async (_, body) => {
  const fetched = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(body, { status: 502 }))

  const error = await api.getToday().catch((caught: unknown) => caught)
  fetched.mockRestore()

  expect(error).toMatchObject({ status: 502, detail: 'Something went wrong (502).' })
})

test('a request that never reaches the server has status 0', async () => {
  server.use(http.get('/api/farm', () => HttpResponse.error()))

  const error = await api.getFarm().catch((caught: unknown) => caught)

  expect(error).toBeInstanceOf(ApiError)
  expect(error).toMatchObject({ status: 0, detail: 'Could not reach the garden. Check your connection.' })
})
