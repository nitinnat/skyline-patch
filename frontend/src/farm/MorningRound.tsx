import { useCallback, useEffect, useReducer, useState } from 'react'
import { createPortal } from 'react-dom'
import { useGarden, useToday } from '../api/queries'
import type { Quest } from '../api/types'
import { useEased } from '../components/CoinCounter'
import { CoinIcon, LeafIcon, MARK_TINTS, MarkIcon, SunIcon } from '../components/icons'
import { useLiveBeat } from '../components/liveRegion'
import { buzz, play } from '../components/sound'
import { Button } from '../components/ui'
import { type CareEvents, type Grouped, QuestCard, questAnswers, useCare } from '../garden/care'
import { LookInPhoto } from '../garden/LookInPhoto'
import { count, plantNames } from '../labels'
import { bridge } from './bridge'
import { isDone, todayJobs } from './jobs'
import type { Moment } from './rewards'
import { ahead, asked, progress, type Round, roundName, roundReducer } from './round'

// Runs the round against the scene: each walk asks it for the nearest pot left, which it names back, its arrival asks
// that pot's quests, and the view it held comes back once the round ends, finished or left. Its finish counts the
// day's jobs as Today does.
export function useRound(
  quests: Quest[] | undefined,
  folded: Grouped[],
  blocked: boolean,
  add: (moment: Moment) => void,
) {
  const [round, dispatch] = useReducer(roundReducer, { phase: 'off' })
  const active = round.phase === 'walking' || round.phase === 'asking'
  const toward = round.phase === 'walking' ? round.toward : null
  useEffect(() => {
    if (quests) dispatch({ type: 'sync', quests })
  }, [quests])
  useEffect(() => bridge.on('round-at', (potId) => dispatch({ type: 'arrived', potId })), [])
  useEffect(() => bridge.on('round-next', (potId) => dispatch({ type: 'heading', potId })), [])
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
    const jobs = todayJobs(quests ?? [], folded)
    add({ kind: 'round', looked: round.looked, done: jobs.filter(isDone).length, of: jobs.length, coins: round.coins })
    dispatch({ type: 'closed' })
  }, [round, add, quests, folded])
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
    }, []),
  }
}

// A pot kept inside, which the round can only walk him to the door of, says where it is.
function useKept(potId: number | null) {
  const kind = useToday().data?.areas.find(({ pots }) => pots.some(({ id }) => id === potId))?.kind
  return kind === 'nursery' ? 'In the greenhouse' : kind === 'indoor' ? 'Indoors' : null
}

// Between stops: the plants he is walking to and what they will be asked, on one line.
function Heading({ round }: { round: Round & { phase: 'walking' } }) {
  const pot = useToday()
    .data?.areas.flatMap(({ pots }) => pots)
    .find(({ id }) => id === round.next)
  const kept = useKept(round.next)
  const there = ahead(round).filter(({ pot_id }) => pot_id === round.next)
  return (
    <div className="flex min-h-11 items-center gap-3 px-1">
      <LeafIcon size={22} className="shrink-0 animate-breathe motion-reduce:animate-none" />
      {pot ? (
        <>
          <p className="grid min-w-0 flex-1 leading-tight">
            <span className="text-sm font-semibold text-ink-soft">{kept ? `Next, ${kept.toLowerCase()}` : 'Next'}</span>
            <span className="truncate font-extrabold">{plantNames(pot.plants)}</span>
          </p>
          <span className="flex shrink-0 items-center gap-1">
            {[...new Set(there.map(({ kind }) => kind))].map((kind) => (
              <span key={kind} aria-hidden className={`grid size-7 place-items-center rounded-lg ${MARK_TINTS[kind]}`}>
                <MarkIcon mark={kind} size={18} />
              </span>
            ))}
            <span className="pl-1 text-sm font-semibold text-ink-soft">{count(there.length, 'quest')}</span>
          </span>
        </>
      ) : (
        <p className="font-bold text-ink-soft">On to the next plant</p>
      )}
    </div>
  )
}

function RoundQuest({ quest, events }: { quest: Quest; events: CareEvents }) {
  const care = useCare(quest.pot_id, events)
  return (
    <QuestCard
      mark={quest.kind}
      title={quest.title}
      reason={quest.reason}
      reward={quest.reward_coins}
      paid={quest.paid}
      answers={questAnswers(quest)}
      pending={care.isPending || care.isSuccess}
      onAnswer={(answer, from) => care.mutate({ answer, note: null, from, kind: quest.kind })}
      error={care.error?.message}
      compact
    >
      <LookInPhoto quest={quest} />
    </QuestCard>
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
  const { at, of } = progress(round)
  const kept = useKept(round.phase === 'asking' ? round.potId : null)
  const name = roundName(useGarden().data?.timezone)
  const quests = round.phase === 'asking' ? asked(round) : []
  const paired = quests.length > 1
  // On a wide screen a stop's quests sit side by side, so a tall card never leaves the farm only a sliver to frame
  // the plant in.
  return (
    <section
      aria-label={name}
      className={`glass pointer-events-auto grid w-full max-w-md gap-2.5 rounded-panel p-3 transition-[max-width] duration-300 ease-(--ease-out) animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-none ${paired ? 'lg:max-w-4xl' : ''}`}
    >
      <div className="flex items-center gap-2 pl-1">
        <div className="grid flex-1 gap-1.5">
          <p className="flex items-baseline justify-between text-sm font-extrabold">
            {name}
            <span className="tabular text-ink-soft">{`${at} of ${of}`}</span>
          </p>
          <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-ink/[0.07]">
            <div
              className="h-full origin-left rounded-full bg-linear-to-r from-leaf to-[#6fb35a] transition-transform duration-700 ease-(--ease-out)"
              style={{ transform: `scaleX(${(at - 1) / of})` }}
            />
          </div>
        </div>
        <Button look="ghost" size="sm" onClick={onLeave}>
          End round
        </Button>
      </div>
      <div aria-live="polite" className="grid">
        <div
          key={round.phase === 'asking' ? round.potId : `to-${round.next}`}
          className="grid gap-1.5 transition-[opacity,translate] duration-250 ease-(--ease-out) starting:translate-y-1.5 starting:opacity-0 motion-reduce:starting:translate-y-0"
        >
          {round.phase === 'asking' ? (
            <>
              {kept && (
                <p className="flex items-center gap-1.5 px-1 text-sm font-bold text-ink-soft">
                  <LeafIcon size={16} className="shrink-0" />
                  {kept}
                </p>
              )}
              <div className={`grid gap-1.5 ${paired ? 'lg:grid-cols-2' : ''}`}>
                {quests.map((quest) => (
                  <RoundQuest key={quest.id} quest={quest} events={events} />
                ))}
              </div>
              <Button look="ghost" size="sm" className="justify-self-center" onClick={onSkip}>
                Not now, next plant
              </Button>
            </>
          ) : (
            <Heading round={round} />
          )}
        </div>
      </div>
    </section>
  )
}

const HOLD_MS = 3400
const LEAVE_MS = 200

// The round's finish, however it ended: the farm warms with light for a breath while the tally rises over it, then
// both let go. A round that answered nothing ends on a quiet word instead.
export function RoundFinish({
  looked,
  done,
  of,
  coins,
  onDone,
}: {
  looked: number
  done: number
  of: number
  coins: number
  onDone: () => void
}) {
  const [leaving, setLeaving] = useState(false)
  const [target, setTarget] = useState(0)
  const shown = Math.round(useEased(target, 700))
  const none = looked === 0
  const there = useLiveBeat()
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
      {!none && (
        <div
          aria-hidden
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_55%,rgb(255_238_186/0.7),rgb(255_222_140/0.32)_50%,transparent_80%)] mix-blend-screen animate-[brighten_1900ms_var(--ease-out)_both]"
        />
      )}
      <div role="status" className="absolute inset-x-4 top-[calc(var(--hud-bottom,6rem)+1.75rem)] flex justify-center">
        {there && (
          <button
            type="button"
            onClick={() => setLeaving(true)}
            className={
              'glass pressable pointer-events-auto flex items-center gap-3.5 rounded-panel bg-paper/94! py-3.5 pr-6 pl-3.5 text-left ' +
              'transition-[opacity,transform] duration-500 ease-(--ease-spring) starting:translate-y-3 starting:scale-[0.96] ' +
              'starting:opacity-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100 ' +
              (leaving ? 'scale-[0.98] opacity-0 duration-200 ease-(--ease-out)' : '')
            }
          >
            <span
              className={
                'relative grid size-13 shrink-0 animate-pop place-items-center rounded-full ring-4 [animation-delay:140ms] motion-reduce:animate-none ' +
                (none ? 'bg-leaf-soft ring-leaf/15' : 'bg-coin-soft ring-coin/15')
              }
            >
              {none ? <LeafIcon size={30} /> : <SunIcon size={34} />}
              {!none && (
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
              )}
            </span>
            <span className="grid gap-0.5">
              <span className="font-display text-[1.375rem] leading-tight font-semibold">
                {none ? 'Round ended' : done === of ? `All ${of} done` : `${done} of ${of} done`}
              </span>
              {done < of && (
                <span className="text-sm font-semibold text-ink-soft">
                  {none ? 'Everything waits in Today. No rush.' : 'The rest wait in Today.'}
                </span>
              )}
              {coins > 0 && (
                <span className="tabular flex items-center gap-1 font-extrabold text-[#7a5408]">
                  <CoinIcon size={18} />
                  {`+${shown} coins`}
                </span>
              )}
            </span>
          </button>
        )}
      </div>
    </div>,
    document.body,
  )
}
