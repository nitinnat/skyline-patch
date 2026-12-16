import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useState } from 'react'
import { api } from '../api/client'
import { invalidateCoinsAndQuests, invalidateGarden, invalidateHistory, keys, useGarden, useJournal } from '../api/queries'
import type {
  ActionOut,
  AnswerAllOut,
  CareAction,
  CompleteIn,
  Harvest,
  Journal,
  Paid,
  PickIn,
  Quest,
  QuestKind,
  TodayPlant,
} from '../api/types'
import { CoinIcon, FruitIcon, LeafIcon, MARK_TINTS, MarkIcon } from '../components/icons'
import { useSheetDip } from '../components/Sheet'
import { buzz, play } from '../components/sound'
import { Button, Confirm, ErrorText } from '../components/ui'
import { type Answered, bridge } from '../farm/bridge'
import { milestoneLine, milestones } from '../farm/milestones'
import { useSavePostcard } from '../farm/Postcards'
import { harvestTally, type Mark } from '../labels'
import { gardenDay, previewSeason, seasonNow } from '../world/season'
import { EarlierDay } from './EarlierDay'
import { HowMany } from './HowMany'

// `on` is the earlier garden day the care was done, for an answer that can say so.
export type Send = (note: string | null, on?: string) => Promise<ActionOut>

export type LookCloserAsk = { plantId: number; again: boolean }

export interface Answer {
  label: string
  send: Send
  care: CareAction
  primary?: boolean
  closer?: LookCloserAsk
  // The pots an earlier day must find planted, for an answer that can be logged on one.
  earlier?: number[]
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

// The care log entries an answer added, which its Undo takes back, and the pots it was about.
export type Undoable = Answered & { logIds: number[] }

export interface CareEvents {
  onToast: (message: string, coins?: number, undo?: Undoable) => void
  onPaid: (answered: Answered, from: Element | null) => void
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
  {
    label: 'Watered',
    primary: true,
    earlier: [potId],
    care: 'watered',
    send: (note, on) => api.waterPot(potId, { answer: 'watered', note, on }),
  },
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
  undo: Undoable,
  potIds: number[],
  from: Element | null,
  { onToast, onPaid }: CareEvents,
  dip: () => void,
  visit: () => void,
) {
  if (coins_earned) {
    onPaid({ potIds, care: undo.care }, from)
    dip()
  }
  visit()
  onToast(message, coins_earned, undo.logIds.length ? undo : undefined)
  if (leveled_up) bridge.emit('level-up', { level, unlocked })
}

function refused(client: QueryClient) {
  play('deny')
  void client.invalidateQueries({ queryKey: keys.today })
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
      const undo = { logIds: result.can_undo ? [result.log_id] : [], potIds: [potId], care: answer.care }
      rewarded(result, undo, [potId], from, events, dip, () =>
        bridge.emit('quest-answered', { potId, kind, care: answer.care }),
      )
      onLogged?.(result.log_id)
      if (answer.closer) lookCloser.open(answer.closer)
      return Promise.all([
        invalidateCoinsAndQuests(client),
        invalidateHistory(client, potId),
        client.invalidateQueries({ queryKey: ['journal'] }),
      ])
    },
    onError: () => refused(client),
  })
}

export type Grouped = 'protect' | 'water'

const ANSWER_ALL: Record<Grouped, { send: (questIds: number[], on?: string) => Promise<AnswerAllOut>; care: CareAction }> = {
  protect: { send: () => api.shelterAll(), care: 'sheltered' },
  water: { send: api.waterAll, care: 'watered' },
}

// Every open quest of the kind in one answer; each pot is still paid as its own quest.
export function useAnswerAll(kind: Grouped, events: CareEvents) {
  const client = useQueryClient()
  const dip = useSheetDip()
  const { send, care } = ANSWER_ALL[kind]
  return useMutation<AnswerAllOut, Error, { questIds: number[]; from: Element; on?: string }>({
    mutationFn: ({ questIds, on }) => send(questIds, on),
    onMutate: () => {
      play(SOUNDS[kind] ?? 'tap')
      buzz(10)
    },
    onSuccess: (result, { from }) => {
      const potIds = result.answered.map(({ pot_id }) => pot_id)
      const undoable = result.answered.filter(({ result }) => result.can_undo)
      const undo = {
        logIds: undoable.map(({ result }) => result.log_id),
        potIds: undoable.map(({ pot_id }) => pot_id),
        care,
      }
      rewarded(result, undo, potIds, from, events, dip, () => bridge.emit('quests-answered', { potIds, kind, care }))
      return Promise.all([
        invalidateCoinsAndQuests(client),
        ...potIds.map((potId) => invalidateHistory(client, potId)),
        ...(kind === 'water' ? [client.invalidateQueries({ queryKey: ['journal'] })] : []),
      ])
    },
    onError: () => refused(client),
  })
}

// An answer tapped by mistake is taken back: its entries go and its quests open again. The coins it paid stay, so
// nothing counts down, and the quest pays nothing when it is answered again. The farm drops what it was still to play
// of the answer at those pots. `onFail` hears a refusal where no error line shows it.
export function useUndo(onToast: CareEvents['onToast'], onFail?: (message: string) => void) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ logIds }: Undoable) => api.undoAnswers(logIds),
    onMutate: () => {
      play('tap')
      buzz(10)
    },
    onSuccess: ({ message }, { potIds, care }) => {
      bridge.emit('answers-undone', { potIds, care })
      onToast(message)
    },
    onError: (error) => {
      play('deny')
      onFail?.(error.message)
    },
    onSettled: () =>
      Promise.all([
        invalidateCoinsAndQuests(client),
        client.invalidateQueries({ queryKey: ['history'] }),
        client.invalidateQueries({ queryKey: ['journal'] }),
        client.invalidateQueries({ queryKey: keys.harvests }),
        client.invalidateQueries({ queryKey: keys.larder }),
      ]),
  })
}

const HARVEST_WORDS: Record<Harvest, { done: string; none: string }> = {
  pick: { done: 'Picked', none: 'Nothing picked yet' },
  cut: { done: 'Harvested', none: 'Nothing harvested yet' },
  whole: { done: 'Harvested', none: 'Nothing harvested yet' },
}

// A harvest adds to the plant's count and pays nothing. The first is the plant's first fruit or harvest, which the farm
// celebrates in place of the toast. A harvest of the lot ends the plant, so a first harvest, this one or one still
// waiting for its moment, is pictured before the plant goes and sent to the Album.
export function useHarvest(potId: number, plant: TodayPlant, onToast: CareEvents['onToast']) {
  const client = useQueryClient()
  const garden = useGarden().data
  const before = useJournal(plant.id).data?.totals.harvests
  const { mutate: savePostcard } = useSavePostcard()
  return useMutation({
    mutationFn: async (pick: PickIn) => {
      let shot: HTMLCanvasElement | null | undefined
      if (pick.lot && (!before || milestones.waiting(plant.id)))
        bridge.emit('snap-moment', { potId, take: (taken) => (shot = taken) })
      return { ...(await api.pickPlant(plant.id, pick)), shot }
    },
    onMutate: () => {
      play('pick')
      buzz(10)
    },
    onSuccess: ({ harvests, picked, milestone, finished, message, shot }) => {
      if (finished) {
        const first = milestone ?? milestones.take(plant.id)?.milestone
        if (first && shot && garden) {
          const caption = milestoneLine({ name: plant.name, milestone: first })
          savePostcard({
            shot,
            season: seasonNow(garden.latitude, garden.timezone).season,
            year: Number(gardenDay(garden.timezone, new Date()).slice(0, 4)),
            kind: 'moment',
            caption,
          })
          onToast(previewSeason() ? `${caption}.` : `${caption}. A postcard for your Album.`)
        } else onToast(`${message} Added to the larder.`)
        return Promise.all([invalidateGarden(client), invalidateHistory(client, potId), client.invalidateQueries({ queryKey: keys.larder })])
      }
      client.setQueryData<Journal>(keys.journal(plant.id), (journal) =>
        journal && { ...journal, totals: { ...journal.totals, harvests, picked } },
      )
      if (milestone) milestones.logged({ potId, plantId: plant.id, name: plant.name, milestone })
      else onToast(`${message} Added to the larder.`)
      return Promise.all([
        client.invalidateQueries({ queryKey: keys.journal(plant.id) }),
        client.invalidateQueries({ queryKey: keys.larder }),
        client.invalidateQueries({ queryKey: keys.wrapUp }),
        invalidateHistory(client, potId),
      ])
    },
    onError: () => play('deny'),
  })
}

// Whether today falls in the plant's harvest months, turned half a year in the south. A plant with none can crop any day.
function inHarvest(months: number[] | null, day: string, latitude: number) {
  const month = Number(day.slice(5, 7))
  return !months || months.includes(latitude < 0 ? ((month + 5) % 12) + 1 : month)
}

// Some of a crop is harvested with its button, again and again. Where harvesting can end the plant, the lot is
// harvested behind a confirm. One plant taken whole, a potted radish or a bed's single cabbage, has only that. Out of
// its harvest months the button stays, quieter, for a crop that comes early or late. Fruit asks how many were picked,
// which Skip leaves unsaid; it never changes what a pick pays.
// `planting` is how many plants a bed planting holds.
export function HarvestCard({
  potId,
  plant,
  harvest,
  planting,
  onToast,
}: {
  potId: number
  plant: TodayPlant
  harvest: Harvest
  planting?: number
  onToast: CareEvents['onToast']
}) {
  const totals = useJournal(plant.id).data?.totals
  const tally = totals && harvestTally(totals.harvests, totals.picked)
  const garden = useGarden().data
  const take = useHarvest(potId, plant, onToast)
  const [asking, setAsking] = useState(false)
  const pick = (count?: number) => take.mutate({ lot: false, count }, { onSuccess: () => setAsking(false) })
  const words = HARVEST_WORDS[harvest]
  const Icon = harvest === 'pick' ? FruitIcon : LeafIcon
  const one = harvest === 'whole' && (planting ?? 1) === 1
  const all = one ? 'Harvested' : 'Harvested the lot'
  const ends = planting === undefined ? 'That ends the plant.' : 'That ends the planting and frees its squares.'
  return (
    <section aria-label={`${plant.name} harvest`} className="grid gap-2">
      <div className="flex items-center gap-3 rounded-card bg-cream p-2.5 pr-3 shadow-chip ring-1 ring-line">
        <span
          aria-hidden
          className={
            'grid size-10 shrink-0 place-items-center rounded-[0.8rem] ' +
            (harvest === 'pick' ? 'bg-berry/10 text-berry' : 'bg-leaf/12 text-leaf-deep')
          }
        >
          <Icon size={22} />
        </span>
        <p className="grid flex-1 leading-tight">
          <span className="font-bold">{plant.name}</span>
          <span className="tabular text-sm font-semibold text-ink-soft">
            {one ? 'Taken whole, once' : !totals ? 'Harvest' : totals.harvests ? (
              <span key={tally} className="inline-block animate-pop motion-reduce:animate-none">
                {tally}
              </span>
            ) : (
              words.none
            )}
          </span>
        </p>
        {!one && (
          <Button
            look={garden && !inHarvest(plant.harvest_months, gardenDay(garden.timezone, new Date()), garden.latitude) ? 'quiet' : 'primary'}
            size="sm"
            disabled={take.isPending}
            aria-expanded={harvest === 'pick' ? asking : undefined}
            onClick={() => (harvest === 'pick' ? setAsking(!asking) : take.mutate({ lot: false }))}
          >
            {words.done}
          </Button>
        )}
      </div>
      {asking && (
        <HowMany
          question="How many did you pick?"
          other="Skip"
          disabled={take.isPending}
          onSave={pick}
          onOther={() => pick()}
        />
      )}
      {plant.harvest_ends && (
        <Confirm
          look={one ? 'primary' : 'quiet'}
          label={all}
          question={`Harvested ${one ? 'the' : 'all the'} ${plant.name}? ${ends}`}
          choices={{ [all]: () => take.mutateAsync({ lot: true }).then(() => undefined) }}
        />
      )}
      {take.variables?.lot === false && <ErrorText error={take.error} />}
    </section>
  )
}

// A quest that an undo reopened has paid, and offers nothing: it shows no pill.
// A quest an undo opened again has paid already, and says so quietly where its coins were.
export function CoinPill({ coins, done, paid }: { coins: number; done?: boolean; paid?: boolean }) {
  const quiet = done || (paid && !coins)
  if (!coins && !quiet) return null
  return (
    <span
      className={
        'tabular inline-flex shrink-0 items-center gap-1 rounded-full py-1 pr-2.5 pl-1 text-sm font-extrabold ' +
        (quiet ? 'bg-ink/[0.06] text-ink-soft' : 'bg-coin-soft text-[#7a5408] ring-1 ring-coin/40')
      }
    >
      <CoinIcon size={18} />
      {done ? 'Done' : quiet ? 'Paid' : `+${coins}`}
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
  paid,
  answers,
  pending,
  onAnswer,
  note,
  error,
  onOpen,
  openLabel,
  compact = false,
  className = '',
  children,
}: {
  mark: Mark
  title: string
  reason?: string | null
  reward?: number
  paid?: boolean
  answers: Answer[]
  pending: boolean
  onAnswer: (answer: Answer, from: Element) => void
  note?: string
  error?: string
  onOpen?: () => void
  openLabel?: string
  compact?: boolean
  className?: string
  children?: ReactNode
}) {
  const heading = onOpen ? (
    <button type="button" aria-label={openLabel} className="-my-3 py-3 text-left hover:underline" onClick={onOpen}>
      {title}
    </button>
  ) : (
    title
  )
  const earlier = answers.find((answer) => answer.earlier)
  const earlierDay = (className: string) =>
    earlier?.earlier && (
      <EarlierDay
        className={className}
        potIds={earlier.earlier}
        disabled={pending}
        onPick={(on, from) => onAnswer({ ...earlier, send: (note) => earlier.send(note, on) }, from)}
      />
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
          {reward !== undefined && <CoinPill coins={reward} paid={paid} />}
        </div>
        {reason && (
          <div className="relative min-w-0">
            <p className="text-sm leading-tight break-words text-ink-soft">{reason}</p>
            {note && <p className="mt-1 text-sm leading-tight font-bold text-leaf-deep">{note}</p>}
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
        {earlierDay('col-start-2')}
        <div className="col-start-2 min-w-0 empty:hidden">{children}</div>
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
            {reward !== undefined && <CoinPill coins={reward} paid={paid} />}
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
      {earlierDay('-mt-1.5')}
      <div className="-mt-1 empty:hidden">{children}</div>
    </div>
  )
}
