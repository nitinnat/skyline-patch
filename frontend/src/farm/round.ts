import type { Quest } from '../api/types'

// The morning round walks him pot to pot through the quests open when it began, and asks all of a pot's quests at its
// side. Answering anywhere, skipping or a quest going away settles it, and undoing an answer puts its quest back ahead.
// Every way out ends on a tally of the pots looked after; leaving is free and leaves the rest in Today.
type Course = { quests: Quest[]; done: number[]; skipped: number[] }

export type Round =
  | { phase: 'off' }
  | (Course & { phase: 'walking'; toward: number[]; next: number | null })
  | (Course & { phase: 'asking'; potId: number })
  | { phase: 'finished'; looked: number; of: number; coins: number }

export type RoundAction =
  | { type: 'start'; quests: Quest[] }
  | { type: 'heading' | 'arrived'; potId: number }
  | { type: 'sync'; quests: Quest[] }
  | { type: 'skip' }
  | { type: 'leave' | 'closed' }

const OFF: Round = { phase: 'off' }

export const ahead = ({ quests, done, skipped }: Course) =>
  quests.filter(({ id }) => !done.includes(id) && !skipped.includes(id))

const potsOf = (quests: Quest[]) => [...new Set(quests.map(({ pot_id }) => pot_id))]

const isOpen = ({ status }: Quest) => status === 'open'

export const asked = (round: Course & { potId: number }) => ahead(round).filter(({ pot_id }) => pot_id === round.potId)

// Which stop he is on or walking to, of every pot in the round.
export function progress(course: Course) {
  const of = potsOf(course.quests).length
  return { at: Math.min(of - potsOf(ahead(course)).length + 1, of), of }
}

function finish({ quests, done }: Course): Round {
  const paid = quests.filter(({ id }) => done.includes(id))
  const coins = paid.reduce((sum, quest) => sum + quest.reward_coins, 0)
  return { phase: 'finished', looked: potsOf(paid).length, of: potsOf(quests).length, coins }
}

// Where a course goes next: on at this pot while it has quests left, else to the pots still ahead, else the finish.
function onward(course: Course, potId: number | null): Round {
  const left = ahead(course)
  if (potId !== null && left.some(({ pot_id }) => pot_id === potId)) return { ...course, phase: 'asking', potId }
  return left.length ? { ...course, phase: 'walking', toward: potsOf(left), next: null } : finish(course)
}

function settle(round: Extract<Round, { phase: 'walking' | 'asking' }>, today: Quest[]): Round {
  const status = (id: number) => today.find((quest) => quest.id === id)?.status
  const left = ahead(round)
  const done = left.filter(({ id }) => status(id) === 'done').map(({ id }) => id)
  const gone = left.filter(({ id }) => status(id) !== 'done' && status(id) !== 'open').map(({ id }) => id)
  const back = round.done.filter((id) => status(id) === 'open')
  if (!done.length && !gone.length && !back.length) return round
  const kept = round.done.filter((id) => !back.includes(id))
  const course = { quests: round.quests, done: [...kept, ...done], skipped: [...round.skipped, ...gone] }
  if (round.phase === 'asking') return onward(course, round.potId)
  if (!ahead(course).length) return onward(course, null)
  const toward = potsOf(round.quests.filter(({ id, pot_id }) => back.includes(id) && !round.toward.includes(pot_id)))
  return { ...round, ...course, toward: toward.length ? [...round.toward, ...toward] : round.toward }
}

export function roundReducer(round: Round, action: RoundAction): Round {
  switch (action.type) {
    case 'start': {
      const quests = action.quests.filter(isOpen)
      return round.phase === 'off' && quests.length ? onward({ quests, done: [], skipped: [] }, null) : round
    }
    case 'heading':
      return round.phase === 'walking' ? { ...round, next: action.potId } : round
    case 'arrived':
      return round.phase === 'walking' ? onward(round, action.potId) : round
    case 'sync':
      return round.phase === 'walking' || round.phase === 'asking' ? settle(round, action.quests) : round
    case 'skip': {
      if (round.phase !== 'asking') return round
      const skipped = [...round.skipped, ...asked(round).map(({ id }) => id)]
      return onward({ quests: round.quests, done: round.done, skipped }, null)
    }
    case 'leave':
      return round.phase === 'walking' || round.phase === 'asking' ? finish(round) : round
    case 'closed':
      return round.phase === 'finished' ? OFF : round
  }
}

// The round is named for the part of the garden's day it is walked in.
export function roundName(timeZone: string | undefined, now = new Date()) {
  const hour = Number(new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(now))
  return hour >= 5 && hour < 12 ? 'Morning round' : hour >= 12 && hour < 18 ? 'Afternoon round' : 'Evening round'
}
