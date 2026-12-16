import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api } from '../api/client'
import { keys, useLessons } from '../api/queries'
import type { Garden, SeasonLessons } from '../api/types'
import { JournalIcon, PostcardIcon } from '../components/icons'
import { useModalFocus } from '../components/modalFocus'
import { Button } from '../components/ui'
import { actionFor } from '../controls'
import { count } from '../labels'
import { gardenDay, previewSeason, type Season } from '../world/season'
import { bridge } from './bridge'
import { postcardTitle, seasonName } from './postcard'
import { seasonKey, turnFor } from './seasonChange'
import { SEASON_NAMES } from './seasonal'

const TITLE_MS = 1600
const HINT_MS = 900
const LEAVE_MS = 450
const TOUR_WAIT_MS = 12000
const SKIP_WAIT_MS = 1500

type TurnPhase = 'waiting' | 'marking' | 'due' | 'settled'

// Once the farm is showing, decides whether this visit turns the season: the first visit only records it, a new one
// hands the moment to the reward queue. A new season plays only once the server has remembered it, so it never plays
// twice; when the device's day and the server's fall in different seasons the server refuses, and the turn waits for
// the visit where they agree. The pan waits for the farm to be free of sheets and rounds, and until it is handed over
// the turn is pending, so the day's other moments can wait behind it. A previewed season is not the garden's, so it
// neither plays nor is remembered.
export function useSeasonTurn(
  garden: Garden,
  season: Season,
  ready: boolean,
  busy: boolean,
  play: (season: Season) => void,
) {
  const client = useQueryClient()
  const [phase, setPhase] = useState<TurnPhase>('waiting')
  const { mutate } = useMutation({
    mutationFn: api.markSeasonSeen,
    // Not returned, so the turn waits for the mark alone and not the refetch after it.
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: keys.garden })
    },
    onError: (error, key) => console.error(`[season] ${key} was not marked seen`, error),
  })
  const { season_seen: seen, timezone } = garden
  useEffect(() => {
    if (!ready || phase !== 'waiting') return
    const key = seasonKey(gardenDay(timezone, new Date()), season)
    const turn = previewSeason() ? 'none' : turnFor(seen, key)
    setPhase(turn === 'play' ? 'marking' : 'settled')
    if (turn === 'none') return
    mutate(key, { onSuccess: () => turn === 'play' && setPhase('due'), onError: () => setPhase('settled') })
  }, [ready, phase, seen, timezone, season, mutate])
  useEffect(() => {
    if (phase !== 'due' || !ready || busy) return
    setPhase('settled')
    play(season)
  }, [phase, ready, busy, season, play])
  return phase === 'marking' || phase === 'due'
}

type Phase =
  | { kind: 'touring' }
  | { kind: 'revealing'; shot: HTMLCanvasElement }
  | { kind: 'leaving'; shot: HTMLCanvasElement | null; to: Page | null }

type Page = 'postcards' | 'almanac'

const leave = (to: Page | null) => (phase: Phase): Phase =>
  phase.kind === 'revealing' ? { kind: 'leaving', shot: phase.shot, to } : phase

// What the page draws over the season's pan: a title card, a summer haze, and a hint that a tap skips it, as do
// Escape, Enter, Space and the Close key. The pan itself plays in the scene; when it ends (or is skipped) the scene
// hands over the postcard, which flips in with the keyboard on its album button and stays until a tap or one of those
// keys carries on. The scene may never answer (rebuilt, lost or gone), so the pan counts as skipped once it has run
// long past its length. A skip the scene leaves unanswered, or a pan that ends with no picture, closes the moment
// without a postcard.
export function SeasonTurnMoment({
  season,
  year,
  gardenName,
  onPostcard,
  onAlbum,
  onDone,
}: {
  season: Season
  year: number
  gardenName: string
  onPostcard: (shot: HTMLCanvasElement) => void
  onAlbum: (page: Page) => void
  onDone: () => void
}) {
  const lessons = useLessons().data
  const [phase, setPhase] = useState<Phase>({ kind: 'touring' })
  const [titled, setTitled] = useState(false)
  const [skipped, setSkipped] = useState(false)
  const asked = useRef(false)
  const album = useRef<HTMLButtonElement>(null)
  const choices = useRef<HTMLDivElement>(null)
  const latest = useRef({ onPostcard, onAlbum, onDone })
  useEffect(() => {
    latest.current = { onPostcard, onAlbum, onDone }
  })
  const touring = phase.kind === 'touring'
  const skip = useCallback(() => {
    if (asked.current) return
    asked.current = true
    setSkipped(true)
    setTitled(true)
    bridge.emit('skip-tour', null)
  }, [])
  useEffect(() => {
    const timer = setTimeout(() => setTitled(true), TITLE_MS)
    return () => clearTimeout(timer)
  }, [])
  useEffect(() => {
    if (!touring) return
    const off = bridge.on('tour-ended', (shot) => {
      off()
      if (!shot) return setPhase({ kind: 'leaving', shot: null, to: null })
      latest.current.onPostcard(shot)
      setPhase({ kind: 'revealing', shot })
    })
    const timer = skipped
      ? setTimeout(() => setPhase({ kind: 'leaving', shot: null, to: null }), SKIP_WAIT_MS)
      : setTimeout(skip, TOUR_WAIT_MS)
    return () => {
      off()
      clearTimeout(timer)
    }
  }, [touring, skipped, skip])
  useEffect(() => {
    if (phase.kind === 'leaving') {
      const timer = setTimeout(() => {
        if (phase.to) latest.current.onAlbum(phase.to)
        latest.current.onDone()
      }, LEAVE_MS)
      return () => clearTimeout(timer)
    }
    const revealing = phase.kind === 'revealing'
    if (revealing) album.current?.focus()
    const onChoice = (event: Event) => revealing && event.target instanceof Node && choices.current?.contains(event.target)
    const carryOn = (event: Event) => {
      event.preventDefault()
      event.stopImmediatePropagation()
      if (revealing) return setPhase(leave(null))
      skip()
    }
    const tap = (event: PointerEvent) => {
      if (!onChoice(event)) carryOn(event)
    }
    // Every other key, and any key with a modifier, is the browser's or the screen reader's. Enter and Space on the
    // album and lessons buttons press them.
    const key = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const presses = event.key === 'Enter' || event.key === ' '
      if (event.key === 'Escape' || actionFor(event) === 'back' || (presses && !onChoice(event))) carryOn(event)
    }
    window.addEventListener('keydown', key, { capture: true })
    window.addEventListener('pointerdown', tap, { capture: true })
    return () => {
      window.removeEventListener('keydown', key, { capture: true })
      window.removeEventListener('pointerdown', tap, { capture: true })
    }
  }, [phase, skip])
  const dialog = useRef<HTMLDivElement>(null)
  useModalFocus(dialog)

  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal
      tabIndex={-1}
      aria-label={`${seasonName(season)} has come`}
      className={
        'fixed inset-0 z-50 cursor-pointer outline-none select-none transition-opacity duration-[450ms] ease-(--ease-out) ' +
        (phase.kind === 'leaving' ? 'opacity-0' : '')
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
        className="absolute inset-x-0 top-0 h-[14dvh] bg-linear-to-b from-[#1d1511]/30 to-transparent"
      />
      <div
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[42dvh] bg-linear-to-t from-[#1d1511]/55 via-[#1d1511]/22 to-transparent"
      />
      <div
        className={
          'absolute inset-x-6 bottom-[calc(var(--spacing-safe-b)+5.5rem)] grid justify-items-center text-center text-cream ' +
          'transition-opacity duration-300 ease-(--ease-out) ' +
          (touring ? '' : 'opacity-0')
        }
      >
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
          (touring ? '' : 'opacity-0')
        }
      >
        Tap to skip
      </p>
      {!touring && phase.shot && (
        <Reveal
          shot={phase.shot}
          title={postcardTitle(season, year)}
          album={album}
          choices={choices}
          lessons={lessons}
          onOpen={(page) => setPhase(leave(page))}
        />
      )}
    </div>,
    document.body,
  )
}

// The season's postcard turned over onto the dimmed farm like a card laid on a table, then the way to the album.
function Reveal({
  shot,
  title,
  album,
  choices,
  lessons,
  onOpen,
}: {
  shot: HTMLCanvasElement
  title: string
  album: RefObject<HTMLButtonElement | null>
  choices: RefObject<HTMLDivElement | null>
  lessons: SeasonLessons | undefined
  onOpen: (page: Page) => void
}) {
  return (
    <div className="absolute inset-0 grid place-content-center justify-items-center gap-5 bg-[#1d1511]/50 p-6 animate-[fade-in_300ms_var(--ease-out)_both]">
      <figure
        style={{ rotate: '-1.2deg' }}
        className="w-[min(88vw,36rem,calc((100dvh-15rem)*1.4))] rounded-[0.3rem] bg-[#fffbf3] p-[2%] pb-0 shadow-[0_2px_4px_rgb(0_0_0/0.2),0_30px_80px_rgb(0_0_0/0.45)] animate-[postcard-flip_800ms_var(--ease-out)_both] motion-reduce:animate-[fade-in_300ms_var(--ease-out)_both]"
      >
        <div
          role="img"
          aria-label={`The farm, ${title}`}
          ref={(holder) => holder?.replaceChildren(Object.assign(shot, { className: 'block size-full' }))}
          className="aspect-[3/2] w-full ring-1 ring-[#4a3425]/15"
        />
        <figcaption className="py-[2.2%] text-left font-display text-[clamp(0.8rem,2.6vw,1.05rem)] font-semibold text-[#6b5a4e]">
          {title}
        </figcaption>
      </figure>
      <div className="grid justify-items-center gap-3 text-center text-cream animate-[fade-in_400ms_var(--ease-out)_600ms_both]">
        <p className="text-sm font-bold text-cream/80">Kept in your album</p>
        <div ref={choices} className="flex flex-wrap justify-center gap-2">
          <Button ref={album} look="primary" onClick={() => onOpen('postcards')}>
            <PostcardIcon size={18} />
            See the album
          </Button>
          {lessons && lessons.lessons.length > 0 && (
            <Button look="quiet" onClick={() => onOpen('almanac')}>
              <JournalIcon size={18} />
              {`${count(lessons.lessons.length, 'lesson')} from ${SEASON_NAMES[lessons.season].toLowerCase()}`}
            </Button>
          )}
        </div>
        <p className="text-xs font-bold text-cream/65">Tap anywhere to carry on</p>
      </div>
    </div>
  )
}
