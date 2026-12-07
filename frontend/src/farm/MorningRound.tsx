import { useCallback, useEffect, useReducer, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Quest } from '../api/types'
import { useEased } from '../components/CoinCounter'
import { CoinIcon, LeafIcon, SunIcon } from '../components/icons'
import { buzz, play } from '../components/sound'
import { Button } from '../components/ui'
import { type CareEvents, QuestCard, questAnswers, useCare } from '../garden/care'
import { bridge } from './bridge'
import type { Moment } from './rewards'
import { ahead, type Round, roundReducer } from './round'

// Runs the round against the scene: each walk asks it for the nearest pot left, its arrival asks that pot's quests,
// and the view it held comes back once the round ends, finished or left.
export function useRound(quests: Quest[] | undefined, blocked: boolean, add: (moment: Moment) => void) {
  const [round, dispatch] = useReducer(roundReducer, { phase: 'off' })
  const active = round.phase === 'walking' || round.phase === 'asking'
  const toward = round.phase === 'walking' ? round.toward : null
  useEffect(() => {
    if (quests) dispatch({ type: 'sync', quests })
  }, [quests])
  useEffect(() => bridge.on('round-at', (potId) => dispatch({ type: 'arrived', potId })), [])
  useEffect(() => {
    if (toward) bridge.emit('round-to', toward)
  }, [toward])
  useEffect(() => {
    if (active) return () => bridge.emit('round-end', null)
  }, [active])
  useEffect(() => {
    if (blocked) dispatch({ type: 'leave' })
  }, [blocked])
  useEffect(() => {
    if (round.phase !== 'finished') return
    add({ kind: 'round', looked: round.looked, of: round.of, coins: round.coins })
    dispatch({ type: 'closed' })
  }, [round, add])
  const start = useCallback(() => {
    play('open')
    buzz(10)
    dispatch({ type: 'start', quests: quests ?? [] })
  }, [quests])
  return {
    round,
    active,
    start: blocked || active ? undefined : start,
    skip: useCallback(() => {
      play('tap')
      dispatch({ type: 'skip' })
    }, []),
    leave: useCallback(() => {
      play('close')
      dispatch({ type: 'leave' })
      add({ kind: 'toast', id: performance.now(), message: 'Round ended. The rest wait in Today.', coins: 0 })
    }, [add]),
  }
}

function RoundQuest({ quest, events }: { quest: Quest; events: CareEvents }) {
  const care = useCare(quest.pot_id, events)
  return (
    <QuestCard
      mark={quest.kind}
      title={quest.title}
      reason={quest.reason}
      reward={quest.reward_coins}
      answers={questAnswers(quest)}
      pending={care.isPending || care.isSuccess}
      onAnswer={(answer, from) => care.mutate({ answer, note: null, from, kind: quest.kind })}
      error={care.error?.message}
      compact
    />
  )
}

export function RoundCard({
  round,
  events,
  onSkip,
  onLeave,
}: {
  round: Round & { phase: 'walking' | 'asking' }
  events: CareEvents
  onSkip: () => void
  onLeave: () => void
}) {
  const total = round.quests.length
  const settled = round.done.length + round.skipped.length
  const here = round.phase === 'asking' ? ahead(round).find(({ pot_id }) => pot_id === round.potId) : undefined
  return (
    <section
      aria-label="Morning round"
      className="glass pointer-events-auto grid w-full max-w-md gap-2.5 rounded-panel p-3 animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-none"
    >
      <div className="flex items-center gap-2 pl-1">
        <div className="grid flex-1 gap-1.5">
          <p className="flex items-baseline justify-between text-sm font-extrabold">
            Morning round
            <span className="tabular text-ink-soft">{`${Math.min(settled + 1, total)} of ${total}`}</span>
          </p>
          <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-ink/[0.07]">
            <div
              className="h-full origin-left rounded-full bg-linear-to-r from-leaf to-[#6fb35a] transition-transform duration-700 ease-(--ease-out)"
              style={{ transform: `scaleX(${settled / total})` }}
            />
          </div>
        </div>
        <Button look="ghost" size="sm" onClick={onLeave}>
          End round
        </Button>
      </div>
      <div
        key={here?.id ?? 'walking'}
        aria-live="polite"
        className="grid min-h-[7.5rem] content-center gap-1 transition-[opacity,translate] duration-250 ease-(--ease-out) starting:translate-y-1.5 starting:opacity-0 motion-reduce:starting:translate-y-0"
      >
        {here ? (
          <>
            <RoundQuest quest={here} events={events} />
            <Button look="ghost" size="sm" className="justify-self-center" onClick={onSkip}>
              Not now, next plant
            </Button>
          </>
        ) : (
          <p className="flex items-center justify-center gap-2.5 font-bold text-ink-soft">
            <LeafIcon size={22} className="animate-breathe motion-reduce:animate-none" />
            On to the next plant
          </p>
        )}
      </div>
    </section>
  )
}

const HOLD_MS = 3400
const LEAVE_MS = 200

// The round's finish: the farm warms with light for a breath while the tally rises over it, then both let go.
export function RoundFinish({
  looked,
  of,
  coins,
  onDone,
}: {
  looked: number
  of: number
  coins: number
  onDone: () => void
}) {
  const [leaving, setLeaving] = useState(false)
  const [target, setTarget] = useState(0)
  const shown = Math.round(useEased(target, 700))
  useEffect(() => {
    const count = setTimeout(() => setTarget(coins), 280)
    const hold = setTimeout(() => setLeaving(true), HOLD_MS)
    return () => {
      clearTimeout(count)
      clearTimeout(hold)
    }
  }, [coins])
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(onDone, LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving, onDone])
  return createPortal(
    <div className="pointer-events-none fixed inset-0 z-40">
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_55%,rgb(255_238_186/0.7),rgb(255_222_140/0.32)_50%,transparent_80%)] mix-blend-screen animate-[brighten_1900ms_var(--ease-out)_both]"
      />
      <div className="absolute inset-x-4 top-[calc(var(--hud-bottom,6rem)+1.75rem)] flex justify-center">
        <button
          type="button"
          role="status"
          onClick={() => setLeaving(true)}
          className={
            'glass pressable pointer-events-auto flex items-center gap-3.5 rounded-panel bg-paper/94! py-3.5 pr-6 pl-3.5 text-left ' +
            'transition-[opacity,transform] duration-500 ease-(--ease-spring) starting:translate-y-3 starting:scale-[0.96] ' +
            'starting:opacity-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100 ' +
            (leaving ? 'scale-[0.98] opacity-0 duration-200 ease-(--ease-out)' : '')
          }
        >
          <span className="relative grid size-13 shrink-0 animate-pop place-items-center rounded-full bg-coin-soft ring-4 ring-coin/15 [animation-delay:140ms] motion-reduce:animate-none">
            <SunIcon size={34} />
            <span aria-hidden className="absolute inset-0">
              {[0, 1, 2, 3, 4].map((k) => (
                <span
                  key={k}
                  className="absolute size-1.5 rounded-full bg-coin animate-[sparkle_1400ms_var(--ease-out)_both] motion-reduce:hidden"
                  style={{
                    left: `${[8, 78, 44, 92, 0][k]}%`,
                    top: `${[18, 8, 88, 60, 66][k]}%`,
                    animationDelay: `${[260, 300, 360, 410, 470][k]}ms`,
                  }}
                />
              ))}
            </span>
          </span>
          <span className="grid gap-0.5">
            <span className="font-display text-[1.375rem] leading-tight font-semibold">
              {looked === of ? `All ${of} looked after` : `${looked} looked after`}
            </span>
            {coins > 0 && (
              <span className="tabular flex items-center gap-1 font-extrabold text-[#7a5408]">
                <CoinIcon size={18} />
                {`+${shown} coins`}
              </span>
            )}
          </span>
        </button>
      </div>
    </div>,
    document.body,
  )
}
