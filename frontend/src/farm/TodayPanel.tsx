import type { Limit, Quest, TodayOut, TodayPot } from '../api/types'
import { CheckIcon, ChevronIcon, LeafIcon, QuestsIcon, SunIcon } from '../components/icons'
import { Button, IconButton } from '../components/ui'
import {
  type CareEvents,
  CoinPill,
  type Grouped,
  MarkBadge,
  QuestCard,
  questAnswers,
  useAnswerAll,
  useCare,
} from '../garden/care'
import { EarlierDay } from '../garden/EarlierDay'
import { LookInPhoto } from '../garden/LookInPhoto'
import { count, plantNames } from '../labels'
import { comingUp } from './comingUp'
import { byCause, isDone, isOpen, todayJobs } from './jobs'
import { MouseNote } from './MouseNote'
import { OnThisDay } from './OnThisDay'

const enter = (index: number) => ({
  className: 'animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-none',
  style: { animationDelay: `${Math.min(index, 6) * 45 + (index > 2 ? 10 : 0)}ms` },
})

function OpenQuest({
  quest,
  pot,
  index,
  events,
  onOpen,
}: {
  quest: Quest
  pot: TodayPot | undefined
  index: number
  events: CareEvents
  onOpen: (potId: number) => void
}) {
  const care = useCare(quest.pot_id, events)
  const { className, style } = enter(index)
  return (
    <li className={className} style={style}>
      <QuestCard
        mark={quest.kind}
        title={quest.title}
        reason={quest.reason}
        reward={quest.reward_coins}
        paid={quest.paid}
        answers={questAnswers(quest)}
        pending={care.isPending}
        onAnswer={(answer, from) => care.mutate({ answer, note: null, from, kind: quest.kind })}
        openLabel={pot ? `Open ${plantNames(pot.plants) || 'pot'}` : undefined}
        onOpen={pot && (() => onOpen(pot.id))}
        error={care.error?.message}
        compact
      >
        <LookInPhoto quest={quest} />
      </QuestCard>
    </li>
  )
}

function chipLabel(plants: { name: string }[]) {
  const names = [...new Set(plants.map(({ name }) => name))]
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ') || 'Pot'
}

// Each bed's pot by the bed's name.
type Beds = Map<number, string>

// The pots and the beds a set of quests is for, each counted apart: a bed's plantings are one bed.
function covered(quests: Quest[], beds: Beds) {
  const ids = new Set(quests.map(({ pot_id }) => pot_id))
  const inBeds = [...ids].filter((id) => beds.has(id)).length
  return { pots: ids.size - inBeds, beds: inBeds }
}

const tally = ({ pots, beds }: ReturnType<typeof covered>) =>
  [pots && count(pots, 'pot'), beds && count(beds, 'bed')].filter(Boolean).join(' and ')

// "the bed", "both pots", "all 3 pots", or "2 pots and 1 bed".
function which(found: ReturnType<typeof covered>) {
  const n = found.pots + found.beds
  if (found.pots && found.beds) return tally(found)
  const noun = found.beds ? 'bed' : 'pot'
  return n === 1 ? `the ${noun}` : n === 2 ? `both ${noun}s` : `all ${count(n, noun)}`
}

interface Group {
  title: (covering: string, headline: string | null) => string
  note: string
  list: string
  done: string
}

const GROUPS: Record<Grouped, Group> = {
  protect: {
    title: (covering, headline) => (headline?.startsWith('Frost') ? `${headline}: shelter ${covering}` : `Shelter ${covering}`),
    note: 'Tap once when they are all sheltered.',
    list: 'Pots to shelter',
    done: 'Sheltered them all',
  },
  water: {
    title: (covering) => `Water ${covering}`,
    note: 'Tap once when they are all watered. Found one still wet? Open it from its chip.',
    list: 'Pots to water',
    done: 'Watered them all',
  },
}

const SHELTER: Record<Limit, string> = {
  cold: 'Cover them or bring them in.',
  heat: 'Give them shade.',
  wind: 'Move them out of the wind.',
}

// The one answer for several pots that want the same job: the same pay as answering each, and skipping it is fine. The
// pots it covers are listed in it, not again below, so it reads as one job. Soil still wet stays an answer of the pot.
function AnswerAll({
  kind,
  quests,
  beds,
  headline,
  events,
  potOf,
  onOpen,
  onFold,
}: {
  kind: Grouped
  quests: Quest[]
  beds: Beds
  headline: string | null
  events: CareEvents
  potOf: (id: number) => TodayPot | undefined
  onOpen: (potId: number) => void
  onFold: () => void
}) {
  const all = useAnswerAll(kind, events)
  const group = GROUPS[kind]
  // The frost headline names the job only when it names the night every pot's forecast does.
  const night = headline?.replace(/^Frost /, ' ')
  const frost = quests.every(({ cause, forecast }) => cause === 'cold' && night && forecast?.endsWith(night))
  const title = group.title(which(covered(quests, beds)), frost ? headline : null)
  const questIds = quests.map(({ id }) => id)
  return (
    <div
      role="group"
      aria-label={title}
      className="grid grid-cols-1 gap-3 rounded-card bg-cream p-3.5 shadow-card ring-1 ring-line animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-none"
    >
      <div className="flex items-start gap-3">
        <MarkBadge mark={kind} />
        <div className="grid min-w-0 flex-1 grid-cols-1 gap-0.5 pt-0.5">
          <p className="flex items-start justify-between gap-2 leading-snug font-extrabold">
            {title}
            <CoinPill coins={quests.reduce((sum, quest) => sum + quest.reward_coins, 0)} paid={quests.every(({ paid }) => paid)} />
          </p>
          {byCause(quests).map(({ cause, forecast, quests: pots }) => (
            <div key={cause ?? 'any'} className="grid gap-1.5 pt-1">
              <p className="text-sm leading-snug text-ink-soft">
                {forecast && <span className="font-bold text-ink">{forecast}. </span>}
                {cause ? SHELTER[cause] : group.note}
              </p>
              <ul aria-label={forecast ?? group.list} className="flex flex-wrap gap-1.5">
                {pots.map((quest) => {
                  const pot = potOf(quest.pot_id)
                  return (
                    <li key={quest.id} className="max-w-full min-w-0">
                      <button
                        type="button"
                        className="pressable flex min-h-10 max-w-full items-center rounded-full bg-ink/[0.05] px-3 text-sm font-bold [@media(hover:hover)]:hover:bg-ink/[0.09]"
                        onClick={() => onOpen(quest.pot_id)}
                      >
                        <span className="truncate">{beds.get(quest.pot_id) ?? (pot ? chipLabel(pot.plants) : quest.title)}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
          {all.error && (
            <p role="alert" className="text-sm leading-tight font-bold text-berry">
              {all.error.message}
            </p>
          )}
        </div>
      </div>
      <div className="grid gap-1.5">
        <Button
          look="primary"
          size="lg"
          disabled={all.isPending}
          onClick={(event) => all.mutate({ questIds, from: event.currentTarget })}
        >
          {group.done}
        </Button>
        {kind === 'water' && (
          <EarlierDay
            potIds={quests.map(({ pot_id }) => pot_id)}
            disabled={all.isPending}
            onPick={(on, from) => all.mutate({ questIds, from, on })}
          />
        )}
        <Button look="ghost" size="sm" disabled={all.isPending} onClick={onFold}>
          I'll do them one by one
        </Button>
      </div>
    </div>
  )
}

function Row({
  index,
  title,
  detail,
  done,
  pot,
  onOpen,
}: {
  index: number
  title: string
  detail?: string | null
  done?: number
  pot: TodayPot | undefined
  onOpen: (potId: number) => void
}) {
  const { className, style } = enter(index)
  return (
    <li className={className} style={style}>
      <button
        type="button"
        className="pressable flex min-h-14 w-full items-center gap-3 rounded-card px-2 py-2 text-left hover:bg-line"
        onClick={() => pot && onOpen(pot.id)}
      >
        {done === undefined ? (
          <MarkBadge mark="rest" size="sm" />
        ) : (
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-[0.8rem] bg-leaf-soft text-leaf-deep"
          >
            <CheckIcon size={20} />
          </span>
        )}
        <span className="grid min-w-0 flex-1">
          <span className={`font-bold ${done === undefined ? '' : 'text-ink-soft line-through decoration-ink/25'}`}>
            {title}
          </span>
          {detail && <span className="text-sm text-ink-soft">{detail}</span>}
        </span>
        {done !== undefined && <CoinPill coins={done} done />}
      </button>
    </li>
  )
}

function AllDone({ earned, ahead, onWrapUp }: { earned: number; ahead: string; onWrapUp?: () => void }) {
  return (
    <div className="relative grid justify-items-center gap-2 overflow-hidden rounded-card bg-linear-to-b from-coin-soft to-cream px-4 py-6 text-center ring-1 ring-coin/30 animate-[card-in_520ms_var(--ease-out)_both] motion-reduce:animate-none">
      <span aria-hidden className="pointer-events-none absolute inset-0">
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <span
            key={k}
            className="absolute size-2 rounded-full bg-coin animate-[sparkle_1600ms_var(--ease-out)_both] motion-reduce:hidden"
            style={{ left: `${12 + k * 15}%`, top: `${20 + ((k * 37) % 50)}%`, animationDelay: `${120 + k * 70}ms` }}
          />
        ))}
      </span>
      <SunIcon size={44} className="animate-pop motion-reduce:animate-none" />
      <p className="font-display text-xl font-semibold">All done for today</p>
      <p className="text-sm text-ink-soft">
        {earned ? `You earned ${count(earned, 'coin')}. ` : ''}The garden is happy. Enjoy the rest of the day.
      </p>
      <p className="text-sm text-ink-soft">{ahead}</p>
      {onWrapUp && (
        <Button look="ghost" size="sm" className="relative" onClick={onWrapUp}>
          <LeafIcon size={16} />
          Sum up the day
        </Button>
      )}
    </div>
  )
}

export function TodayPanel({
  today,
  folded,
  inSheet = false,
  onFold,
  onOpen,
  onCollapse,
  onRound,
  onWrapUp,
  ...events
}: CareEvents & {
  today: TodayOut
  folded: Grouped[]
  inSheet?: boolean
  onFold: (kind: Grouped) => void
  onOpen: (potId: number) => void
  onCollapse?: () => void
  onRound?: () => void
  onWrapUp?: () => void
}) {
  const jobs = todayJobs(today.quests, folded)
  const pots = today.areas.flatMap(({ pots }) => pots)
  const beds: Beds = new Map(
    today.areas.filter(({ kind }) => kind === 'bed').flatMap(({ name, pots }) => pots.map(({ id }): [number, string] => [id, name])),
  )
  const potOf = (id: number) => pots.find((pot) => pot.id === id)
  const open = today.quests.filter(({ status }) => status === 'open')
  const done = today.quests.filter(({ status }) => status === 'done')
  const groups = jobs.filter(isOpen).flatMap(({ group, quests }) => {
    const left = quests.filter(({ status }) => status === 'open')
    return group && left.length > 1 ? [{ kind: group, quests: left }] : []
  })
  const listed = open.filter((quest) => !groups.some(({ quests }) => quests.includes(quest)))
  const resting = pots.filter(({ rest_reason }) => rest_reason)
  const earned = done.reduce((sum, quest) => sum + quest.reward_coins, 0)
  const total = jobs.length
  const finished = jobs.filter(isDone).length
  return (
    <section aria-label="Today" className="grid grid-cols-1 content-start gap-2.5">
      <div
        className={
          'sticky z-20 grid gap-2.5 pb-1 ' +
          (inSheet
            ? '-top-px -mx-5 bg-paper px-5 pt-0.5'
            : '-top-4 -mx-4 -mt-4 rounded-t-panel bg-cream/95 px-4 pt-4 backdrop-blur-md')
        }
      >
        <div className="flex items-end justify-between gap-3 px-1">
          <div>
            {!inSheet && <h2 className="text-[1.375rem] leading-tight font-semibold">Today</h2>}
            <p className="text-sm font-semibold text-ink-soft">
              {!total ? 'Nothing asked of you' : finished ? `${finished} of ${total} done` : `${count(total, 'job')} today`}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {open.length > 0 && <CoinPill coins={open.reduce((sum, quest) => sum + quest.reward_coins, 0)} />}
            {onCollapse && (
              <IconButton label="Hide today's quests" look="ghost" className="-mr-1.5" onClick={onCollapse}>
                <ChevronIcon size={20} className="rotate-180" />
              </IconButton>
            )}
          </div>
        </div>
        {total > 0 && (
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-ink/[0.07]">
            <div
              className="h-full origin-left rounded-full bg-linear-to-r from-leaf to-[#6fb35a] transition-transform duration-700 ease-(--ease-out)"
              style={{ transform: `scaleX(${finished / total})` }}
            />
          </div>
        )}
      </div>
      <OnThisDay day={today.day} />
      <MouseNote />
      {onRound && open.length > 1 && (
        <Button
          look="primary"
          size="lg"
          className="w-full justify-between animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-none"
          onClick={onRound}
        >
          <span className="flex items-center gap-2.5">
            <QuestsIcon size={20} />
            Start my round
          </span>
          <span className="text-sm font-semibold text-white/80">{tally(covered(open, beds))}</span>
        </Button>
      )}
      {open.length === 0 && done.length > 0 && <AllDone earned={earned} ahead={comingUp(pots, beds, today.day)} onWrapUp={onWrapUp} />}
      {groups.map(({ kind, quests }) => (
        <AnswerAll
          key={kind}
          kind={kind}
          quests={quests}
          beds={beds}
          headline={today.headline}
          events={events}
          potOf={potOf}
          onOpen={onOpen}
          onFold={() => onFold(kind)}
        />
      ))}
      {total + resting.length ? (
        <ul aria-label="Today's quests" className="grid gap-2">
          {listed.map((quest, index) => (
            <OpenQuest
              key={quest.id}
              quest={quest}
              pot={potOf(quest.pot_id)}
              index={index}
              events={events}
              onOpen={onOpen}
            />
          ))}
          {resting.map((pot, index) => (
            <Row
              key={`rest-${pot.id}`}
              index={listed.length + index}
              title={`Let the ${pot.plants.map(({ name }) => name).join(' and ')} rest`}
              detail={pot.rest_reason}
              pot={pot}
              onOpen={onOpen}
            />
          ))}
          {done.map((quest, index) => (
            <Row
              key={quest.id}
              index={listed.length + resting.length + index}
              title={quest.title}
              done={quest.reward_coins}
              pot={potOf(quest.pot_id)}
              onOpen={onOpen}
            />
          ))}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-2 rounded-card bg-cream px-4 py-6 text-center ring-1 ring-line">
          <LeafIcon size={36} />
          <p className="font-bold">Nothing needs doing today.</p>
          <p className="text-sm text-ink-soft">Enjoy the garden.</p>
          <p className="text-sm text-ink-soft">{comingUp(pots, beds, today.day)}</p>
        </div>
      )}
    </section>
  )
}
