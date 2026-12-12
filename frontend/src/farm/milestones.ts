import type { Celebrated } from '../api/types'
import { bridge } from './bridge'

export interface DueMilestone {
  potId: number
  plantId: number
  name: string
  milestone: Celebrated
}

// Milestones the server named as he logged them, each waiting for its plant to come into view on the farm. A first
// flower comes in with the plant's new stage; a first fruit or harvest changes nothing the farm draws, so it asks to be
// shown.
const due = new Map<number, DueMilestone>()

export const milestones = {
  logged(moment: DueMilestone) {
    due.set(moment.plantId, moment)
    if (moment.milestone !== 'first_flower') bridge.emit('offer-plant', { potId: moment.potId, plantId: moment.plantId })
  },
  waiting: (plantId: number) => due.has(plantId),
  take(plantId: number) {
    const found = due.get(plantId)
    due.delete(plantId)
    return found
  },
}

const WORDS: Record<Celebrated, string> = {
  first_flower: 'first flower',
  first_fruit: 'first fruit',
  first_harvest: 'first harvest',
}

export const milestoneLine = ({ name, milestone }: Pick<DueMilestone, 'name' | 'milestone'>) => `${name}'s ${WORDS[milestone]}`
