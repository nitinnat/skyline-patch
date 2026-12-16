import type { Phase } from '../world/sun'

// The snowy tree cricket's chirps a minute at a temperature in °F, from Dolbear's rule T = 50 + (N - 40) / 4 (A. E.
// Dolbear, "The cricket as a thermometer", The American Naturalist 31, 1897; https://en.wikipedia.org/wiki/Dolbear%27s_law).
export const dolbear = (fahrenheit: number) => 4 * (fahrenheit - 50) + 40

interface Singer {
  months: number[]
  // The coolest night it still sings on, in °F.
  coolest: number
}

// Adults from mid-July to mid-November (https://en.wikipedia.org/wiki/Oecanthus_fultoni), played only where Dolbear's
// rule holds, about 5 to 30 °C (41 to 86 °F, https://en.wikipedia.org/wiki/Dolbear%27s_law).
const SNOWY_TREE_CRICKET: Singer & { warmest: number } = { months: [7, 8, 9, 10, 11], coolest: 41, warmest: 86 }

// Sings from July to October (Singing Insects of North America, https://orthsoc.org/sina/141a.htm) and falters below
// a mean of 17.8 °C, about 64 °F ("Nightly and seasonal patterns of calling in common true katydids", Journal of
// Orthoptera Research 18, 2009, https://doi.org/10.1665/034.018.0108).
const COMMON_TRUE_KATYDID: Singer = { months: [7, 8, 9, 10], coolest: 64 }

export type Owl = 'great_horned_owl' | 'eastern_screech_owl'

// The great horned owl's hoots roll across the woods on mid-winter nights
// (https://www.audubon.org/field-guide/bird/great-horned-owl), so it calls twice as often from December to February.
const OWLS: { key: Owl; often: (month: number) => number }[] = [
  { key: 'great_horned_owl', often: (month) => ([12, 1, 2].includes(month) ? 2 : 1) },
  { key: 'eastern_screech_owl', often: () => 1 },
]

export interface Chorus {
  // The snowy tree crickets' chirps a minute, 0 when they are silent.
  snowy: number
  katydids: boolean
  owls: { key: Owl; often: number }[]
}

// Who sings after dark this month at this hour's temperature. Owls call on the dry nights they are out on the farm,
// the same nights `welcome` lets them come.
export function chorus(phase: Phase, month: number, fahrenheit: number | null, dry: boolean): Chorus {
  const warmth = Math.round(fahrenheit ?? -Infinity)
  const sings = ({ months, coolest }: Singer) => phase !== 'day' && months.includes(month) && warmth >= coolest
  return {
    snowy: sings(SNOWY_TREE_CRICKET) ? dolbear(Math.min(warmth, SNOWY_TREE_CRICKET.warmest)) : 0,
    katydids: sings(COMMON_TRUE_KATYDID),
    owls: phase === 'night' && dry ? OWLS.map(({ key, often }) => ({ key, often: often(month) })) : [],
  }
}
