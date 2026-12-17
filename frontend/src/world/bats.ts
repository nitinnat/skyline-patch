export type BatKey = 'big_brown_bat' | 'eastern_red_bat'

interface Rule<T> {
  value: T
  source: string
}

interface BatRules {
  // Minutes after sunset it starts to hunt.
  from: Rule<number>
  // The first and last days of its year here, as [month, day].
  season: Rule<{ from: [number, number]; to: [number, number] }>
  // The restoration regions it lives in, or null for all of them.
  range: Rule<string[] | null>
  flight: Rule<'low' | 'high'>
  // The coldest air it hunts in, in °F.
  warm?: Rule<number>
  // Minutes after sunset its hunting is busiest, when more of it are out.
  busiest?: Rule<number>
}

// The farm's two bats and when they hunt over it. Each rule carries where it comes from; anything no source gave is
// not a rule here: no source gives the red bat a temperature it will not fly below, so it has none.
export const BAT: Record<BatKey, BatRules> = {
  big_brown_bat: {
    // In good weather it begins foraging 20 minutes after sunset (Animal Diversity Web).
    from: { value: 20, source: 'https://animaldiversity.org/accounts/Eptesicus_fuscus/' },
    // It flies in brief warm spells even in winter (Missouri Department of Conservation), so warmth, not the month,
    // keeps it in.
    season: { value: { from: [1, 1], to: [12, 31] }, source: 'https://mdc.mo.gov/discover-nature/field-guide/big-brown-bat' },
    // From southern Canada through temperate North America (Animal Diversity Web): every region of the map.
    range: { value: null, source: 'https://animaldiversity.org/accounts/Eptesicus_fuscus/' },
    // It flies along watercourses and over cropland (Missouri Department of Conservation): low over the pond and the
    // open grass.
    flight: { value: 'low', source: 'https://mdc.mo.gov/discover-nature/field-guide/big-brown-bat' },
    // It does not feed in heavy rain or when the air dips below 10 °C (Animal Diversity Web).
    warm: { value: 50, source: 'https://animaldiversity.org/accounts/Eptesicus_fuscus/' },
    // Feeding is most intense within the first two hours after sunset but may go on at any time of night (Texas Parks
    // and Wildlife).
    busiest: { value: 120, source: 'https://tpwd.texas.gov/huntwild/wild/species/bigbrown/' },
  },
  eastern_red_bat: {
    // It starts its foraging flight 1 to 2 hours after sunset (SUNY ESF; Missouri Department of Conservation).
    from: { value: 60, source: 'https://www.esf.edu/aec/adks/mammals/red_bat.php' },
    // Migratory, arriving in the north in mid-April and leaving in late October (Animal Diversity Web).
    season: { value: { from: [4, 15], to: [10, 31] }, source: 'https://animaldiversity.org/accounts/Lasiurus_borealis/' },
    // East of the Rocky Mountains (Texas Parks and Wildlife), which takes in these regions of the restoration map and
    // none west of them.
    range: { value: ['northeast', 'southeast', 'midwest', 'great_plains'], source: 'https://tpwd.texas.gov/huntwild/wild/species/eastred' },
    // It flies fairly high, erratic courses and now and then descends in a spiral towards the ground (Missouri
    // Department of Conservation).
    flight: { value: 'high', source: 'https://mdc.mo.gov/discover-nature/field-guide/eastern-red-bat' },
  },
}

export const BAT_KEYS = Object.keys(BAT) as BatKey[]

const MINUTE = 60000
const dayOfYear = ([month, day]: [number, number]) => month * 100 + day

export interface BatOut {
  key: BatKey
  count: number
}

// The bats hunting over the farm now, `sunset` being the garden's last sunset while it is still night: none by day or
// in rain, and none before a bat's hour after sunset, outside its season or range, or, for one with a sourced warmth, in
// a colder hour or with no temperature known. More come in a bat's busiest hours than after them.
export function batsOut(now: Date, sunset: Date | null, temperatureF: number | null, rainNow: boolean, region: string | null): BatOut[] {
  if (!sunset || rainNow) return []
  const after = (now.getTime() - sunset.getTime()) / MINUTE
  const today = dayOfYear([now.getMonth() + 1, now.getDate()])
  return BAT_KEYS.flatMap((key) => {
    const { from, season, range, warm, busiest } = BAT[key]
    if (after < from.value) return []
    if (today < dayOfYear(season.value.from) || today > dayOfYear(season.value.to)) return []
    if (range.value && (!region || !range.value.includes(region))) return []
    if (warm && (temperatureF === null || temperatureF < warm.value)) return []
    return [{ key, count: busiest && after <= busiest.value ? 2 : 1 }]
  })
}
