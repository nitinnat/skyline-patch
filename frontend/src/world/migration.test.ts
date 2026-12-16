import { expect, test } from 'vitest'
import { bandAt, inWave, MIGRANTS, migrates, nextWave, WAVES, wavesOn, within } from './migration'

const LATITUDE = { south: 30, middle: 38, north: 44 } as const
const SOUTH_WIND = 180
const NORTH_WIND = 0
const WEST_WIND = 270

const midpoint = (from: string, to: string) => {
  const ms = (md: string) => Date.UTC(2001, Number(md.slice(0, 2)) - 1, Number(md.slice(3)))
  const end = ms(to) < ms(from) ? ms(to) + 365 * 86_400_000 : ms(to)
  return new Date((ms(from) + end) / 2).toISOString().slice(5, 10)
}

test('every wave names a known migrant and band, a valid window, what its sources say, and the sources', () => {
  for (const wave of WAVES) {
    expect(MIGRANTS).toContain(wave.migrant)
    expect(Object.keys(LATITUDE)).toContain(wave.band)
    for (const md of [wave.from, wave.to]) expect(Number.isNaN(Date.parse(`2001-${md}`)), md).toBe(false)
    expect(wave.says.length).toBeGreaterThan(20)
    expect(wave.sources.length).toBeGreaterThan(0)
    for (const source of wave.sources) expect(source).toMatch(/^https:\/\/[^\s]+$/)
  }
  expect(new Set(WAVES.map(({ migrant, band, passage }) => `${migrant} ${band} ${passage}`)).size).toBe(WAVES.length)
})

test('every migrant has a sourced wave', () => {
  for (const migrant of MIGRANTS) expect(WAVES.some((wave) => wave.migrant === migrant), migrant).toBe(true)
})

test('latitude falls into bands only within the lower 48 states', () => {
  expect(bandAt(30)).toBe('south')
  expect(bandAt(36)).toBe('middle')
  expect(bandAt(40.9)).toBe('middle')
  expect(bandAt(41)).toBe('north')
  expect(bandAt(49.4)).toBe('north')
  expect(bandAt(55)).toBeNull()
  expect(bandAt(20)).toBeNull()
  expect(bandAt(-38)).toBeNull()
})

test.each(WAVES.map((wave) => [`${wave.migrant} ${wave.band} ${wave.passage}`, wave] as const))(
  '%s passes over its band in its window and not the day either side',
  (_, { migrant, band, from, to }) => {
    const latitude = LATITUDE[band]
    const before = new Date(Date.parse(`2027-${from}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
    const after = new Date(Date.parse(`2027-${to}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
    expect(inWave(migrant, latitude, `2027-${from}`, null)).toBeGreaterThan(0)
    expect(inWave(migrant, latitude, `2027-${to}`, null)).toBeGreaterThan(0)
    expect(inWave(migrant, latitude, `2027-${midpoint(from, to)}`, null)).toBeCloseTo(1, 1)
    expect(inWave(migrant, latitude, before, null)).toBe(0)
    expect(inWave(migrant, latitude, after, null)).toBe(0)
  },
)

test('a band without a sourced wave for a migrant has none', () => {
  expect(inWave('canada_goose', LATITUDE.south, '2027-11-01', null)).toBe(0)
  expect(inWave('cedar_waxwing', LATITUDE.middle, '2027-05-20', null)).toBe(0)
  expect(inWave('ruby_throated_hummingbird', 60, '2027-05-20', null)).toBe(0)
})

test('the wave moves north: hummingbirds reach the south before the middle and the middle before the north', () => {
  expect(inWave('ruby_throated_hummingbird', LATITUDE.south, '2027-03-10', null)).toBeGreaterThan(0)
  expect(inWave('ruby_throated_hummingbird', LATITUDE.middle, '2027-03-10', null)).toBe(0)
  expect(inWave('ruby_throated_hummingbird', LATITUDE.middle, '2027-04-20', null)).toBeGreaterThan(0)
  expect(inWave('ruby_throated_hummingbird', LATITUDE.north, '2027-04-20', null)).toBe(0)
  expect(inWave('ruby_throated_hummingbird', LATITUDE.north, '2027-05-20', null)).toBeGreaterThan(0)
})

test('a following wind raises the count, a headwind lowers it, a crosswind or unknown wind leaves it', () => {
  const spring = (wind: number | null) => inWave('yellow_rumped_warbler', LATITUDE.north, '2027-05-01', wind)
  expect(spring(SOUTH_WIND)).toBeCloseTo(spring(null) * 1.5)
  expect(spring(200)).toBeCloseTo(spring(null) * 1.5)
  expect(spring(NORTH_WIND)).toBeCloseTo(spring(null) * 0.5)
  expect(spring(350)).toBeCloseTo(spring(null) * 0.5)
  expect(spring(WEST_WIND)).toBe(spring(null))

  const autumn = (wind: number | null) => inWave('canada_goose', LATITUDE.north, '2027-10-25', wind)
  expect(autumn(NORTH_WIND)).toBeCloseTo(autumn(null) * 1.5)
  expect(autumn(360)).toBeCloseTo(autumn(null) * 1.5)
  expect(autumn(SOUTH_WIND)).toBeCloseTo(autumn(null) * 0.5)
  expect(autumn(WEST_WIND)).toBe(autumn(null))
})

test('a wind outside a wave adds nothing', () => {
  expect(inWave('canada_goose', LATITUDE.north, '2027-07-01', NORTH_WIND)).toBe(0)
})

test('the year wraps: the same day of any year gives the same answer, and windows may run over the new year', () => {
  for (const year of [2025, 2027, 2028]) {
    expect(inWave('canada_goose', LATITUDE.north, `${year}-12-05`, null)).toBe(
      inWave('canada_goose', LATITUDE.north, '2026-12-05', null),
    )
  }
  expect(inWave('canada_goose', LATITUDE.north, '2028-02-29', null)).toBeGreaterThan(0)
  expect(within('12-31', '12-01', '01-15')).toBe(true)
  expect(within('01-10', '12-01', '01-15')).toBe(true)
  expect(within('01-16', '12-01', '01-15')).toBe(false)
  expect(within('11-30', '12-01', '01-15')).toBe(false)
})

test('the next wave is the one now or ahead, never one already past', () => {
  expect(nextWave('ruby_throated_hummingbird', LATITUDE.north, '2027-05-10')).toMatchObject({
    wave: { passage: 'spring' },
    start: '2027-05-10',
  })
  expect(nextWave('ruby_throated_hummingbird', LATITUDE.north, '2027-06-10')).toMatchObject({
    wave: { passage: 'autumn' },
    start: '2027-08-20',
  })
  expect(nextWave('ruby_throated_hummingbird', LATITUDE.north, '2027-10-01')).toMatchObject({
    wave: { passage: 'spring' },
    start: '2028-05-01',
  })
  expect(nextWave('ruby_throated_hummingbird', LATITUDE.south, '2027-05-01')).toMatchObject({ start: '2028-03-01' })
  expect(nextWave('cedar_waxwing', LATITUDE.middle, '2027-05-01')).toBeNull()
})

test('the waves on a day name every migrant with its strength, and only the migrants migrate', () => {
  const waves = wavesOn(44, '2026-10-20', 0)
  expect(Object.keys(waves)).toEqual([...MIGRANTS])
  expect(waves.cedar_waxwing).toBe(inWave('cedar_waxwing', 44, '2026-10-20', 0))
  expect(waves.ruby_throated_hummingbird).toBe(0)
  expect(MIGRANTS.every(migrates)).toBe(true)
  expect(migrates('american_robin')).toBe(false)
})
