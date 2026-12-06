import type { Quest } from '../api/types'

// The morning round walks him pot to pot through the quests open when it began, and asks each pot's quests at its
// side. Answering anywhere, skipping or a quest going away settles it; leaving is free and leaves the rest in Today.
type Course = { quests: Quest[]; done: number[]; skipped: number[] }

export type Round =
  | { phase: 'off' }
  | (Course & { phase: 'walking'; toward: number[] })
  | (Course & { phase: 'asking'; potId: number })
  | { phase: 'finished'; looked: number; of: number; coins: number }

export type RoundAction =
  | { type: 'start'; quests: Quest[] }
  | { type: 'arrived'; potId: number }
  | { type: 'sync'; quests: Quest[] }
  | { type: 'skip' }
  | { type: 'leave' | 'closed' }

const OFF: Round = { phase: 'off' }

export const ahead = ({ quests, done, skipped }: Course) =>
  quests.filter(({ id }) => !done.includes(id) && !skipped.includes(id))

const potsOf = (quests: Quest[]) => [...new Set(quests.map(({ pot_id }) => pot_id))]

// Where a course goes next: on at this pot while it has quests left, else to the pots still ahead, else the finish.
function onward(course: Course, potId: number | null): Round {
  const left = ahead(course)
  if (potId !== null && left.some(({ pot_id }) => pot_id === potId)) return { ...course, phase: 'asking', potId }
  if (left.length) return { ...course, phase: 'walking', toward: potsOf(left) }
  const paid = course.quests.filter(({ id }) => course.done.includes(id))
  return paid.length
    ? { phase: 'finished', looked: paid.length, of: course.quests.length, coins: paid.reduce((sum, q) => sum + q.reward_coins, 0) }
    : OFF
}

function settle(round: Round & Course, today: Quest[]): Round {
  const status = (id: number) => today.find((quest) => quest.id === id)?.status
  const left = ahead(round)
  const done = left.filter(({ id }) => status(id) === 'done').map(({ id }) => id)
  const gone = left.filter(({ id }) => status(id) !== 'done' && status(id) !== 'open').map(({ id }) => id)
  if (!done.length && !gone.length) return round
  const course = { quests: round.quests, done: [...round.done, ...done], skipped: [...round.skipped, ...gone] }
  if (round.phase === 'asking') return onward(course, round.potId)
  return ahead(course).length ? { ...round, ...course } : onward(course, null)
}

export function roundReducer(round: Round, action: RoundAction): Round {
  switch (action.type) {
    case 'start': {
      const quests = action.quests.filter(({ status }) => status === 'open')
      return round.phase === 'off' && quests.length ? onward({ quests, done: [], skipped: [] }, null) : round
    }
    case 'arrived':
      return round.phase === 'walking' ? onward(round, action.potId) : round
    case 'sync':
      return round.phase === 'walking' || round.phase === 'asking' ? settle(round, action.quests) : round
    case 'skip': {
      if (round.phase !== 'asking') return round
      const here = ahead(round).filter(({ pot_id }) => pot_id === round.potId).map(({ id }) => id)
      return onward({ quests: round.quests, done: round.done, skipped: [...round.skipped, ...here] }, null)
    }
    case 'leave':
      return round.phase === 'finished' ? round : OFF
    case 'closed':
      return round.phase === 'finished' ? OFF : round
  }
}
