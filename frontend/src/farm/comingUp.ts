import type { TodayPot } from '../api/types'
import { plantNames } from '../labels'
import { dayName } from './DaysAhead'

const listed = new Intl.ListFormat('en', { type: 'conjunction' })

export const nextWaterDay = (day: string, today: string) => {
  const name = dayName(day, today)
  return name === 'Tomorrow' ? 'tomorrow' : name
}

// The next two days the rules expect to ask for water, each with the pots and beds they will ask it of. Never a job.
export function comingUp(pots: TodayPot[], beds: Map<number, string>, today: string) {
  const days = [...new Set(pots.flatMap(({ next_water_on }) => next_water_on ?? []))].sort().slice(0, 2)
  if (!days.length) return 'No watering expected in the days ahead.'
  const named = days.map((day) => {
    const names = pots.filter(({ next_water_on }) => next_water_on === day).map((pot) => beds.get(pot.id) ?? plantNames(pot.plants))
    const when = nextWaterDay(day, today)
    return `${listed.format(new Set(names))} ${when === 'tomorrow' ? when : `on ${when}`}`
  })
  return `Coming up: water the ${named.join(', the ')}.`
}
