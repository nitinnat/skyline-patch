import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import type { FarmOut } from '../api/types'
import { TICK_MS } from '../components/CoinCounter'
import { play } from '../components/sound'

export type Spot = { x: number; y: number }

// The answer beat: paid coins wait for the hero's visit to land at their pot, fly from it to the counter, and the
// counter and the level ring hold the old values until they arrive.
export type Beat =
  | { id: number; potId: number; phase: 'waiting'; from: Spot | null }
  | { id: number; potId: number; phase: 'flying' | 'settling'; from: Spot }

export type BeatAction =
  | { type: 'paid'; id: number; potId: number; from: Spot | null }
  | { type: 'landed'; potId: number; at: Spot | null }
  | { type: 'released' }
  | { type: 'arrived' | 'done'; id: number }

const fly = (beat: Beat, at: Spot | null): Beat[] => {
  const from = at ?? beat.from
  return from ? [{ ...beat, phase: 'flying', from }] : []
}

export const holding = (beats: Beat[]) => beats.some(({ phase }) => phase !== 'settling')

export function beatReducer(beats: Beat[], action: BeatAction): Beat[] {
  switch (action.type) {
    case 'paid':
      return [...beats, { id: action.id, potId: action.potId, phase: 'waiting', from: action.from }]
    case 'landed': {
      const at = beats.findIndex(({ potId, phase }) => potId === action.potId && phase === 'waiting')
      return at < 0 ? beats : beats.flatMap((beat, index) => (index === at ? fly(beat, action.at) : [beat]))
    }
    case 'released':
      return beats.flatMap((beat) => (beat.phase === 'waiting' ? fly(beat, null) : [beat]))
    case 'arrived':
      return beats.map((beat) => (beat.id === action.id && beat.phase === 'flying' ? { ...beat, phase: 'settling' } : beat))
    case 'done':
      return beats.filter(({ id }) => id !== action.id)
  }
}

// The farm as the header shows it: coins tick up once the last flight arrives, and the ring fills as they finish.
export function useAnswerBeat(farm: FarmOut) {
  const [beats, dispatch] = useReducer(beatReducer, [])
  const [held, setHeld] = useState<FarmOut | null>(null)
  const holds = holding(beats)
  const latest = useRef({ farm, holds })
  useEffect(() => {
    latest.current = { farm, holds }
  })
  useEffect(() => {
    if (holds || !held) return
    const timer = setTimeout(() => setHeld(null), TICK_MS)
    return () => clearTimeout(timer)
  }, [holds, held])
  return {
    beats,
    coins: holds && held ? held.coins : farm.coins,
    progress: held ?? farm,
    paid: useCallback((beat: { id: number; potId: number; from: Spot | null }) => {
      setHeld((current) => (current && latest.current.holds ? current : latest.current.farm))
      dispatch({ type: 'paid', ...beat })
    }, []),
    landed: useCallback((potId: number, at: Spot | null) => dispatch({ type: 'landed', potId, at }), []),
    released: useCallback(() => dispatch({ type: 'released' }), []),
    arrived: useCallback((id: number) => {
      play('coins')
      dispatch({ type: 'arrived', id })
    }, []),
    done: useCallback((id: number) => dispatch({ type: 'done', id }), []),
  }
}
