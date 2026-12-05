import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { Garden } from '../api/types'
import { gardenDay, type Season } from '../world/season'
import { bridge } from './bridge'
import { seasonName } from './postcard'
import { seasonKey, turnFor } from './seasonTurn'

const TITLE_MS = 1600
const HINT_MS = 900
const LINGER_MS = 1400
const LEAVE_MS = 450

// Once the farm is showing, decides whether this visit turns the season: the first visit only records it, a new one
// hands the moment to the reward queue. Either way the server remembers the season at once, so it never plays twice.
export function useSeasonTurn(garden: Garden, season: Season, ready: boolean, play: (season: Season) => void) {
  const client = useQueryClient()
  const decided = useRef(false)
  const { mutate } = useMutation({
    mutationFn: api.markSeasonSeen,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.garden }),
  })
  const { season_seen: seen, timezone } = garden
  useEffect(() => {
    if (!ready || decided.current) return
    decided.current = true
    const key = seasonKey(gardenDay(timezone, new Date()), season)
    const turn = turnFor(seen, key)
    if (turn === 'none') return
    mutate(key)
    if (turn === 'play') play(season)
  }, [ready, seen, timezone, season, mutate, play])
}

type Phase = 'touring' | 'ending' | 'leaving'

// What the page draws over the season's pan: a title card, a summer haze, and a hint that any tap or key skips it.
// The pan itself plays in the scene; when it ends (or is skipped) the scene hands over the postcard.
export function SeasonTurnMoment({
  season,
  gardenName,
  onPostcard,
  onDone,
}: {
  season: Season
  gardenName: string
  onPostcard: (shot: HTMLCanvasElement) => void
  onDone: () => void
}) {
  const [phase, setPhase] = useState<Phase>('touring')
  const [titled, setTitled] = useState(false)
  const skipped = useRef(false)
  const ended = useRef(false)
  const latest = useRef({ onPostcard, onDone })
  useEffect(() => {
    latest.current = { onPostcard, onDone }
  })
  useEffect(() => {
    const timer = setTimeout(() => setTitled(true), TITLE_MS)
    const skip = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (ended.current) return setPhase('leaving')
      if (skipped.current) return
      skipped.current = true
      setTitled(true)
      bridge.emit('skip-tour', null)
    }
    window.addEventListener('keydown', skip, { capture: true })
    window.addEventListener('pointerdown', skip, { capture: true })
    const off = bridge.on('tour-ended', (shot) => {
      ended.current = true
      latest.current.onPostcard(shot)
      setPhase('ending')
    })
    return () => {
      clearTimeout(timer)
      window.removeEventListener('keydown', skip, { capture: true })
      window.removeEventListener('pointerdown', skip, { capture: true })
      off()
    }
  }, [])
  useEffect(() => {
    if (phase === 'touring') return
    if (phase === 'ending') {
      const timer = setTimeout(() => setPhase('leaving'), skipped.current ? 0 : LINGER_MS)
      return () => clearTimeout(timer)
    }
    const timer = setTimeout(() => latest.current.onDone(), LEAVE_MS)
    return () => clearTimeout(timer)
  }, [phase])

  const leaving = phase === 'leaving'
  return createPortal(
    <div
      role="dialog"
      aria-modal
      aria-label={`${seasonName(season)} has come`}
      className={
        'fixed inset-0 z-50 cursor-pointer select-none transition-opacity duration-[450ms] ease-(--ease-out) ' +
        (leaving ? 'opacity-0' : '')
      }
    >
      {season === 'summer' && (
        <div
          aria-hidden
          className="absolute inset-0 animate-[haze_9s_ease-in-out_both] bg-[radial-gradient(ellipse_at_50%_30%,rgb(255_214_140/0.32),rgb(255_180_90/0.1)_55%,transparent_80%)] mix-blend-soft-light"
        />
      )}
      <div
        aria-hidden
        className="absolute inset-x-0 top-0 h-[16dvh] bg-linear-to-b from-[#1d1511]/35 to-transparent transition-opacity duration-700"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[22dvh] bg-linear-to-t from-[#1d1511]/40 to-transparent transition-opacity duration-700"
      />
      <div className="absolute inset-x-6 top-[calc(var(--spacing-safe-t)+14dvh)] grid justify-items-center text-center text-cream">
        {titled && (
          <>
            <p className="text-[0.75rem] font-extrabold tracking-[0.22em] uppercase opacity-90 [text-shadow:0_1px_8px_rgb(29_21_17/0.5)] transition-[opacity,transform] duration-700 ease-(--ease-out) starting:translate-y-1 starting:opacity-0">
              The season turns
            </p>
            <h2 className="mt-2 max-w-[22ch] font-display text-[clamp(1.875rem,6vw,3rem)] leading-[1.08] font-semibold text-balance [text-shadow:0_2px_18px_rgb(29_21_17/0.45)] transition-[opacity,transform,filter] delay-150 duration-[900ms] ease-(--ease-out) starting:translate-y-2 starting:opacity-0 starting:blur-[6px] motion-reduce:starting:translate-y-0 motion-reduce:starting:blur-none">
              {`${seasonName(season)} has come to ${gardenName}`}
            </h2>
          </>
        )}
      </div>
      <p
        style={{ animationDelay: `${HINT_MS}ms` }}
        className={
          'absolute inset-x-0 bottom-[calc(var(--spacing-safe-b)+1.75rem)] text-center text-sm font-bold text-cream/85 ' +
          'animate-[fade-in_600ms_ease_both] [text-shadow:0_1px_6px_rgb(29_21_17/0.5)] transition-opacity duration-200 ' +
          (phase === 'touring' ? '' : 'opacity-0')
        }
      >
        Tap to skip
      </p>
    </div>,
    document.body,
  )
}
