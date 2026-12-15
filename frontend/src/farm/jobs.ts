import { useState } from 'react'
import type { Limit, Quest } from '../api/types'
import type { Grouped } from '../garden/care'

// What Today counts: the cards it shows. Pots that want the same job are one job, open until each is answered, unless
// he chose to do them one by one; every other quest is a job of its own.
export interface Job {
  group?: Grouped
  quests: Quest[]
}

const LEAST: Record<Grouped, number> = { protect: 2, water: 3 }
const GROUPED: Grouped[] = ['protect', 'water']

export const isOpen = ({ quests }: Job) => quests.some(({ status }) => status === 'open')
export const isDone = ({ quests }: Job) => quests.every(({ status }) => status === 'done')

export function todayJobs(quests: Quest[], folded: Grouped[]): Job[] {
  const shown = quests.filter(({ status }) => status !== 'expired')
  const groups = GROUPED.filter(
    (kind) => !folded.includes(kind) && shown.filter((quest) => quest.kind === kind).length >= LEAST[kind],
  )
  return [
    ...groups.map((group) => ({ group, quests: shown.filter(({ kind }) => kind === group) })),
    ...shown.filter(({ kind }) => !groups.some((group) => group === kind)).map((quest) => ({ quests: [quest] })),
  ]
}

export interface Cause {
  cause: Limit | null
  forecast: string | null
  quests: Quest[]
}

// A job's pots by why they want it, each pot once and each cause in the order its first pot was asked for.
export function byCause(quests: Quest[]): Cause[] {
  const pots = quests.filter((quest, index) => quests.findIndex(({ pot_id }) => pot_id === quest.pot_id) === index)
  return [...new Set(pots.map(({ cause }) => cause))].map((cause) => {
    const shared = pots.filter((quest) => quest.cause === cause)
    return { cause, forecast: shared[0].forecast, quests: shared }
  })
}

// Folding lasts the garden day, so tomorrow's pots are offered as one job again.
export function useFolded(day: string | undefined) {
  const [folded, setFolded] = useState<{ day?: string; kinds: Grouped[] }>({ kinds: [] })
  const kinds = folded.day === day ? folded.kinds : []
  return { folded: kinds, fold: (kind: Grouped) => setFolded({ day, kinds: [...kinds, kind] }) }
}
