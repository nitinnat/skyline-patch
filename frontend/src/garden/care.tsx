import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests, invalidateHistory, keys, useJournal } from '../api/queries'
import type { ActionOut, AnswerAllOut, CareAction, CompleteIn, Journal, Paid, Quest, QuestKind, TodayPlant } from '../api/types'
import { CoinIcon, FruitIcon, MARK_TINTS, MarkIcon } from '../components/icons'
import { useSheetDip } from '../components/Sheet'
import { buzz, play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { bridge } from '../farm/bridge'
import { milestones } from '../farm/milestones'
import type { Mark } from '../labels'

export type Send = (note: string | null) => Promise<ActionOut>

export type LookCloserAsk = { plantId: number; again: boolean }

export interface Answer {
  label: string
  send: Send
  care: CareAction
  primary?: boolean
  closer?: LookCloserAsk
}

// The answers that say something is off ask what the plant shows next. The one dialog that asks is LookCloser, which
// takes the ask while it is mounted, so nothing outlives the page that showed it.
let showAsk: ((ask: LookCloserAsk) => void) | null = null

export const lookCloser = {
  open: (ask: LookCloserAsk) => showAsk?.(ask),
  host: (show: (ask: LookCloserAsk) => void) => {
    showAsk = show
    return () => {
      showAsk = null
    }
  },
}

export interface CareEvents {
  onToast: (message: string, coins?: number) => void
  onPaid: (potIds: number[], from: Element | null) => void
}

const SOUNDS: Partial<Record<QuestKind, 'water' | 'look' | 'shelter'>> = {
  water: 'water',
  look_in: 'look',
  protect: 'shelter',
  bring_out: 'shelter',
}

const QUEST_ANSWERS: Record<QuestKind, [CompleteIn['answer'], string, CareAction][]> = {
  water: [],
  protect: [['done', 'Sheltered it', 'sheltered']],
  bring_out: [['done', 'Brought it out', 'unsheltered']],
  look_in: [
    ['looks_good', 'Looks good', 'looked_ok'],
    ['something_off', "Something's off", 'looked_off'],
  ],
}

const CHECK_BACK_ANSWERS: [CompleteIn['answer'], string, CareAction][] = [
  ['better', 'Better', 'looked_better'],
  ['same', 'Same', 'looked_same'],
  ['worse', 'Worse', 'looked_worse'],
]
const LOOKS_CLOSER: CompleteIn['answer'][] = ['something_off', 'same', 'worse']

export const waterAnswers = (potId: number): Answer[] => [
  { label: 'Watered', primary: true, care: 'watered', send: (note) => api.waterPot(potId, { answer: 'watered', note }) },
  { label: 'Soil still wet', care: 'soil_wet', send: (note) => api.waterPot(potId, { answer: 'soil_wet', note }) },
]

export const questAnswers = (quest: Quest): Answer[] =>
  quest.kind === 'water'
    ? waterAnswers(quest.pot_id)
    : (quest.check_back ? CHECK_BACK_ANSWERS : QUEST_ANSWERS[quest.kind]).map(([answer, label, care], index) => ({
        label,
        care,
        primary: index === 0,
        send: (note) => api.completeQuest(quest.id, { answer, note }),
        closer: LOOKS_CLOSER.includes(answer) ? { plantId: quest.plant_id, again: quest.check_back } : undefined,
      }))

// The coins are owed before the farm hears of the answer, so a visit that lands at once still sends them.
function rewarded(
  { message, coins_earned, leveled_up, level, unlocked }: Paid,
  potIds: number[],
  from: Element | null,
  { onToast, onPaid }: CareEvents,
  dip: () => void,
  visit: () => void,
) {
  if (coins_earned) {
    onPaid(potIds, from)
    dip()
  }
  visit()
  onToast(message, coins_earned)
  if (leveled_up) bridge.emit('level-up', { level, unlocked })
}

function refused(client: QueryClient) {
  play('deny')
  client.invalidateQueries({ queryKey: keys.today })
}

export function useCare(potId: number, events: CareEvents, onLogged?: (logId: number) => void) {
  const client = useQueryClient()
  const dip = useSheetDip()
  return useMutation({
    mutationFn: ({ answer, note }: { answer: Answer; note: string | null; from: Element | null; kind: QuestKind }) =>
      answer.send(note),
    onMutate: ({ kind }) => {
      play(SOUNDS[kind] ?? 'tap')
      buzz(10)
    },
    onSuccess: (result, { answer, from, kind }) => {
      rewarded(result, [potId], from, events, dip, () =>
        bridge.emit('quest-answered', { potId, kind, care: answer.care }),
      )
      onLogged?.(result.log_id)
      if (answer.closer) lookCloser.open(answer.closer)
      return Promise.all([invalidateCoinsAndQuests(client), invalidateHistory(client, potId)])
    },
    onError: () => refused(client),
  })
}

// Every open Protect quest in one answer; each pot is still paid as its own quest.
export function useShelterAll(events: CareEvents) {
  const client = useQueryClient()
  const dip = useSheetDip()
  return useMutation<AnswerAllOut, Error, Element>({
    mutationFn: api.shelterAll,
    onMutate: () => {
      play('shelter')
      buzz(10)
    },
    onSuccess: (result, from) => {
      const potIds = result.answered.map(({ pot_id }) => pot_id)
      rewarded(result, potIds, from, events, dip, () =>
        bridge.emit('quests-answered', { potIds, kind: 'protect', care: 'sheltered' }),
      )
      return Promise.all([
        invalidateCoinsAndQuests(client),
        ...potIds.map((potId) => invalidateHistory(client, potId)),
      ])
    },
    onError: () => refused(client),
  })
}

// A harvest adds to the plant's count and pays nothing. The first is the plant's first fruit, which the farm celebrates
// in place of the toast.
export function usePick(potId: number, plant: TodayPlant, onToast: CareEvents['onToast']) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: () => api.pickPlant(plant.id),
    onMutate: () => {
      play('pick')
      buzz(10)
    },
    onSuccess: ({ picked, milestone, message }) => {
      client.setQueryData<Journal>(keys.journal(plant.id), (journal) =>
        journal && { ...journal, totals: { ...journal.totals, picked } },
      )
      if (milestone) milestones.logged({ potId, plantId: plant.id, name: plant.name, milestone })
      else onToast(message)
      return Promise.all([
        client.invalidateQueries({ queryKey: keys.journal(plant.id) }),
        client.invalidateQueries({ queryKey: keys.wrapUp }),
        invalidateHistory(client, potId),
      ])
    },
    onError: () => play('deny'),
  })
}

export function PickedCard({ potId, plant, onToast }: { potId: number; plant: TodayPlant; onToast: CareEvents['onToast'] }) {
  const picked = useJournal(plant.id).data?.totals.picked
  const pick = usePick(potId, plant, onToast)
  return (
    <section aria-label={`${plant.name} harvest`} className="grid gap-2">
      <div className="flex items-center gap-3 rounded-card bg-cream p-2.5 pr-3 shadow-chip ring-1 ring-line">
        <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-[0.8rem] bg-berry/10 text-berry">
          <FruitIcon size={22} />
        </span>
        <p className="grid flex-1 leading-tight">
          <span className="font-bold">{plant.name}</span>
          <span className="tabular text-sm font-semibold text-ink-soft">
            {picked === undefined ? 'Harvest' : picked ? (
              <span key={picked} className="inline-block animate-pop motion-reduce:animate-none">
                {picked} picked
              </span>
            ) : (
              'Nothing picked yet'
            )}
          </span>
        </p>
        <Button look="primary" size="sm" disabled={pick.isPending} onClick={() => pick.mutate()}>
          Picked
        </Button>
      </div>
      <ErrorText error={pick.error} />
    </section>
  )
}

export function CoinPill({ coins, done }: { coins: number; done?: boolean }) {
  return (
    <span
      className={
        'tabular inline-flex shrink-0 items-center gap-1 rounded-full py-1 pr-2.5 pl-1 text-sm font-extrabold ' +
        (done ? 'bg-ink/[0.06] text-ink-soft' : 'bg-coin-soft text-[#7a5408] ring-1 ring-coin/40')
      }
    >
      <CoinIcon size={18} />
      {done ? 'Done' : `+${coins}`}
    </span>
  )
}

export function MarkBadge({ mark, size = 'lg' }: { mark: Mark; size?: 'lg' | 'sm' }) {
  return (
    <span
      aria-hidden
      className={
        `grid shrink-0 place-items-center ${MARK_TINTS[mark]} ` +
        (size === 'lg' ? 'size-12 rounded-[0.95rem]' : 'size-10 rounded-[0.8rem]')
      }
    >
      <MarkIcon mark={mark} size={size === 'lg' ? 28 : 22} />
    </span>
  )
}

export function QuestCard({
  mark,
  title,
  reason,
  reward,
  answers,
  pending,
  onAnswer,
  note,
  error,
  onOpen,
  openLabel,
  compact = false,
  className = '',
}: {
  mark: Mark
  title: string
  reason?: string | null
  reward?: number
  answers: Answer[]
  pending: boolean
  onAnswer: (answer: Answer, from: Element) => void
  note?: string
  error?: string
  onOpen?: () => void
  openLabel?: string
  compact?: boolean
  className?: string
}) {
  const heading = onOpen ? (
    <button type="button" aria-label={openLabel} className="-my-3 py-3 text-left hover:underline" onClick={onOpen}>
      {title}
    </button>
  ) : (
    title
  )
  // A failed answer's message lays over the reason line, so the answers never move under the finger.
  if (compact)
    return (
      <div
        role="group"
        aria-label={title}
        className={`grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 rounded-card bg-cream p-2.5 shadow-chip ring-1 ring-line ${className}`}
      >
        <span className="row-span-3 self-start">
          <MarkBadge mark={mark} size="sm" />
        </span>
        <div className="flex min-h-10 min-w-0 items-center justify-between gap-2 leading-tight font-extrabold">
          <p className="min-w-0">{heading}</p>
          {reward !== undefined && <CoinPill coins={reward} />}
        </div>
        {reason && (
          <div className="relative min-w-0">
            <p className="text-sm leading-tight break-words text-ink-soft">{reason}</p>
            {error && (
              <p role="alert" className="absolute inset-0 bg-cream text-sm leading-tight font-bold break-words text-berry">
                {error}
              </p>
            )}
          </div>
        )}
        {answers.length > 0 && (
          <div className="grid auto-cols-fr grid-flow-col gap-1.5">
            {answers.map((answer) => (
              <Button
                key={answer.label}
                look={answer.primary ? 'primary' : 'quiet'}
                size="sm"
                disabled={pending}
                onClick={(event) => onAnswer(answer, event.currentTarget)}
              >
                {answer.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    )
  return (
    <div
      role="group"
      aria-label={title}
      className={`grid gap-3 rounded-card bg-cream p-3.5 shadow-card ring-1 ring-line ${className}`}
    >
      <div className="relative flex items-start gap-3">
        <MarkBadge mark={mark} />
        <div className="grid min-w-0 flex-1 gap-0.5 pt-0.5">
          <p className="flex items-start justify-between gap-2 leading-snug font-extrabold">
            {heading}
            {reward !== undefined && <CoinPill coins={reward} />}
          </p>
          {reason && <p className="text-sm leading-snug text-ink-soft">{reason}</p>}
          {note && <p className="text-sm font-bold text-leaf-deep">{note}</p>}
        </div>
      </div>
      {answers.length > 0 && (
        <div className="grid auto-cols-fr grid-flow-col gap-2">
          {answers.map((answer) => (
            <Button
              key={answer.label}
              look={answer.primary ? 'primary' : 'quiet'}
              size="lg"
              disabled={pending}
              onClick={(event) => onAnswer(answer, event.currentTarget)}
            >
              {answer.label}
            </Button>
          ))}
        </div>
      )}
    </div>
  )
}
