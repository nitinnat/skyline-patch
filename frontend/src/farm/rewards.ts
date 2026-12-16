import { useCallback, useEffect, useReducer } from 'react'
import type { DueFirst, Land, Stage, WrapUp } from '../api/types'
import { sfx } from '../audio'
import { buzz, play } from '../components/sound'
import type { Season } from '../world/season'
import { bridge } from './bridge'
import type { Undoable } from '../garden/care'
import type { DueMilestone } from './milestones'

// What a toast's Undo takes back: answered care, or anything else the page knows how to undo.
export type TakeBack = Undoable | (() => void)

// The farm's reward moments, one at a time. The head of the queue is on screen, except a quest visit, which plays in
// the world and so runs alongside a toast; everything ranked after a visit waits for the hero to finish.
export type Moment =
  | { kind: 'toast'; id: number; message: string; coins: number; failed?: boolean; undo?: TakeBack }
  | { kind: 'visit' }
  | { kind: 'home'; level: number; name: string }
  | { kind: 'season'; season: Season }
  | { kind: 'grow'; potId: number; plantId: number; name: string; stage: Stage }
  | ({ kind: 'milestone' } & DueMilestone)
  | { kind: 'first'; first: DueFirst }
  | { kind: 'visitor'; slot: number; name: string }
  | { kind: 'level'; level: number; unlocked: string[] }
  | { kind: 'land'; land: Land }
  | { kind: 'round'; looked: number; done: number; of: number; coins: number }
  | { kind: 'wrap'; wrap: WrapUp }

export type RewardAction = { type: 'add'; moment: Moment } | { type: 'next' } | { type: 'visited' }

const RANK: Record<Moment['kind'], number> = {
  toast: 0,
  visit: 1,
  season: 2,
  home: 3,
  grow: 4,
  milestone: 4,
  first: 4,
  visitor: 5,
  level: 6,
  land: 6,
  round: 7,
  wrap: 8,
}

// A level-up and a round's finish wait for the coins in flight to reach the counter.
const AFTER_COINS: Moment['kind'][] = ['level', 'round']

export function showing(queue: Moment[], busy = false) {
  const [head] = queue
  return head?.kind === 'visit' || (busy && head && AFTER_COINS.includes(head.kind)) ? undefined : head
}

export const cutShort = (queue: Moment[], busy: boolean) =>
  !busy && queue[0]?.kind === 'toast' && queue[1]?.kind === 'round'

export function rewardsReducer(queue: Moment[], action: RewardAction): Moment[] {
  if (action.type === 'next') return showing(queue) ? queue.slice(1) : queue
  if (action.type === 'visited') {
    const at = queue.findIndex(({ kind }) => kind === 'visit')
    return at < 0 ? queue : queue.filter((_, index) => index !== at)
  }
  const { moment } = action
  const same = queue.findIndex(({ kind }) => kind === moment.kind)
  if (moment.kind === 'visit' && same >= 0) return queue
  if (moment.kind === 'toast' && same >= 0) return queue.map((queued, index) => (index === same ? moment : queued))
  const from = showing(queue) ? 1 : 0
  const at = queue.findIndex(({ kind }, index) => index >= from && RANK[kind] > RANK[moment.kind])
  return at < 0 ? [...queue, moment] : [...queue.slice(0, at), moment, ...queue.slice(at)]
}

// A first of the year rings in the phrase of the season it belongs to.
const FIRST_SEASON: Record<DueFirst['kind'], Season> = { frost: 'winter', snow: 'winter', flower: 'spring', harvest: 'summer' }

// What a moment does as it comes on screen, beyond drawing itself.
const CUES: Partial<Record<Moment['kind'], (moment: Moment) => void>> = {
  home: (moment) => {
    if (moment.kind !== 'home') return
    play('hammer')
    bridge.emit('show-upgrade', moment.level)
  },
  grow: (moment) => {
    if (moment.kind !== 'grow') return
    play('grow')
    bridge.emit('show-growth', { potId: moment.potId, plantId: moment.plantId })
  },
  milestone: (moment) => {
    if (moment.kind !== 'milestone') return
    play('levelup')
    buzz([12, 50, 18])
    bridge.emit('show-milestone', { potId: moment.potId, plantId: moment.plantId, milestone: moment.milestone })
  },
  first: (moment) => {
    if (moment.kind !== 'first') return
    sfx.play('season', { season: FIRST_SEASON[moment.first.kind] })
    buzz([12, 50, 18])
    bridge.emit('show-first', moment.first.kind)
  },
  visitor: (moment) => {
    if (moment.kind !== 'visitor') return
    play('meet')
    bridge.emit('show-visitor', moment.slot)
  },
  level: () => {
    play('levelup')
    buzz([14, 70, 22])
    bridge.emit('celebrate', null)
  },
  land: () => {
    play('levelup')
    buzz([14, 70, 22])
  },
  round: (moment) => {
    if (moment.kind !== 'round' || !moment.looked) return
    play('wrapup')
    buzz([10, 60, 16])
    bridge.emit('celebrate', null)
  },
  wrap: () => play('wrapup'),
  season: (moment) => {
    if (moment.kind !== 'season') return
    sfx.play('season', { season: moment.season })
    bridge.emit('season-tour', null)
  },
}

export function useRewards(busy: boolean) {
  const [queue, dispatch] = useReducer(rewardsReducer, [])
  const current = showing(queue, busy)
  const cut = cutShort(queue, busy)
  useEffect(() => {
    if (current) CUES[current.kind]?.(current)
  }, [current])
  useEffect(() => {
    if (cut) dispatch({ type: 'next' })
  }, [cut])
  return {
    queue,
    current,
    add: useCallback((moment: Moment) => dispatch({ type: 'add', moment }), []),
    next: useCallback(() => dispatch({ type: 'next' }), []),
    visited: useCallback(() => dispatch({ type: 'visited' }), []),
  }
}
