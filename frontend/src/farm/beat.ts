import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { FarmOut, LogAction } from '../api/types'
import { TICK_MS } from '../components/CoinCounter'
import { play } from '../components/sound'
import type { Answered } from './bridge'

export type Spot = { x: number; y: number }

// The answer beat: paid coins wait for the hero's visits to land at their pots, fly from the last one to the counter,
// and the counter and the level ring hold the old values until they arrive.
export type Beat =
  | { id: number; pots: number[]; care: LogAction; phase: 'waiting'; from: Spot | null }
  | { id: number; phase: 'flying' | 'settling'; from: Spot }

export type BeatAction =
  | { type: 'paid'; id: number; pots: number[]; care: LogAction; from: Spot | null }
  | { type: 'claimed'; id: number; from: Spot }
  | { type: 'landed'; potId: number; at: Spot | null }
  | { type: 'released' }
  | { type: 'arrived' | 'done'; id: number }
  | ({ type: 'withdrawn' } & Answered)

const fly = ({ id, from }: Beat, at: Spot | null): Beat[] => {
  const start = at ?? from
  return start ? [{ id, phase: 'flying', from: start }] : []
}

const land = (beat: Beat & { phase: 'waiting' }, potId: number, at: Spot | null): Beat[] => {
  const pots = beat.pots.filter((id) => id !== potId)
  return pots.length ? [{ ...beat, pots }] : fly(beat, at)
}

export const holding = (beats: Beat[]) => beats.some(({ phase }) => phase !== 'settling')

export function beatReducer(beats: Beat[], action: BeatAction): Beat[] {
  switch (action.type) {
    case 'paid':
      return [...beats, { id: action.id, pots: action.pots, care: action.care, phase: 'waiting', from: action.from }]
    case 'claimed':
      return [...beats, { id: action.id, phase: 'flying', from: action.from }]
    case 'landed': {
      const at = beats.findIndex((beat) => beat.phase === 'waiting' && beat.pots.includes(action.potId))
      return beats.flatMap((beat, index) =>
        index === at && beat.phase === 'waiting' ? land(beat, action.potId, action.at) : [beat],
      )
    }
    case 'released':
      return beats.flatMap((beat) => (beat.phase === 'waiting' ? fly(beat, null) : [beat]))
    case 'arrived':
      return beats.map((beat) => (beat.id === action.id && beat.phase === 'flying' ? { ...beat, phase: 'settling' } : beat))
    case 'done':
      return beats.filter(({ id }) => id !== action.id)
    case 'withdrawn':
      return beats.flatMap((beat): Beat[] => {
        if (beat.phase !== 'waiting' || beat.care !== action.care) return [beat]
        const pots = beat.pots.filter((id) => !action.potIds.includes(id))
        return pots.length ? [{ ...beat, pots }] : []
      })
  }
}

// The farm as the header shows it: coins tick up once the last flight arrives, and the ring fills as they finish. An
// undone answer's coins stay but are not celebrated: its waiting flight is dropped, and when no other answer's coins
// are still on their way the counter shows the balance at once, `settled` changing so it does not count up.
export function useAnswerBeat(farm: FarmOut) {
  const [beats, dispatch] = useReducer(beatReducer, [])
  const [held, setHeld] = useState<FarmOut | null>(null)
  const [settled, setSettled] = useState(0)
  const holds = holding(beats)
  const latest = useRef({ farm, holds, beats })
  const hold = useCallback(() => setHeld((current) => (current && latest.current.holds ? current : latest.current.farm)), [])
  useEffect(() => {
    latest.current = { farm, holds, beats }
  })
  useEffect(() => {
    if (holds || !held) return
    const timer = setTimeout(() => setHeld(null), TICK_MS)
    return () => clearTimeout(timer)
  }, [holds, held])
  return {
    beats,
    busy: beats.length > 0 || held !== null,
    coins: holds && held ? held.coins : farm.coins,
    progress: held ?? farm,
    settled,
    paid: useCallback(
      (beat: { id: number; pots: number[]; care: LogAction; from: Spot | null }) => {
        hold()
        dispatch({ type: 'paid', ...beat })
      },
      [hold],
    ),
    // A claim has no pot to visit, so its coins fly at once from where it was claimed.
    claimed: useCallback(
      (from: Spot) => {
        hold()
        dispatch({ type: 'claimed', id: performance.now(), from })
      },
      [hold],
    ),
    landed: useCallback((potId: number, at: Spot | null) => dispatch({ type: 'landed', potId, at }), []),
    released: useCallback(() => dispatch({ type: 'released' }), []),
    arrived: useCallback((id: number) => {
      play('coins')
      dispatch({ type: 'arrived', id })
    }, []),
    done: useCallback((id: number) => dispatch({ type: 'done', id }), []),
    withdraw: useCallback((undone: Answered) => {
      const action: BeatAction = { type: 'withdrawn', ...undone }
      dispatch(action)
      if (holding(beatReducer(latest.current.beats, action))) return
      setHeld(null)
      setSettled((n) => n + 1)
    }, []),
  }
}
