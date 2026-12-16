import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { invalidateHistory } from '../api/queries'
import type { ExpectedFooting, Quest, TodayPlant, TodayPot } from '../api/types'
import { ChevronIcon, JournalIcon, NoteIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { type Cover, Sheet } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText, Pill } from '../components/ui'
import { nextWaterDay } from '../farm/comingUp'
import { LIGHT_LABELS, plantNames } from '../labels'
import { reducedMotion } from '../world/motion'
import type { SeasonNow } from '../world/season'
import { CareFacts } from './CareFacts'
import { type Answer, type CareEvents, HarvestCard, MarkBadge, QuestCard, questAnswers, useCare, waterAnswers } from './care'
import { Feeding } from './Feeding'
import { History, useWateredToday } from './History'
import { JournalSheet } from './Journal'
import { LookInPhoto } from './LookInPhoto'
import { PhotoInput } from './PhotoInput'
import { Propagation } from './Propagation'
import { ShelterSwitch, StageSelect } from './PotSettings'

const LOG_IT = 'Log it whenever you water.'

export function NoteField({
  potId,
  value,
  onChange,
  onToast,
}: {
  potId: number
  value: string
  onChange: (value: string) => void
  onToast: CareEvents['onToast']
}) {
  const client = useQueryClient()
  const [open, setOpen] = useState(false)
  const save = useMutation({
    mutationFn: (note: string) => api.addPotNote(potId, note),
    onSuccess: () => {
      play('pick')
      onToast('Note saved.')
      onChange('')
      setOpen(false)
      return invalidateHistory(client, potId)
    },
    onError: () => play('deny'),
  })
  // The box grows open at the foot of the sheet, so once it has, it is brought into view with its Save note: at once
  // where motion is reduced and it does not grow.
  const box = useRef<HTMLDivElement>(null)
  const reveal = () => box.current?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' })
  useEffect(() => {
    if (open && reducedMotion()) box.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [open])
  return (
    <div className="contents">
      <button
        type="button"
        aria-expanded={open}
        className="pressable order-1 flex min-h-11 items-center justify-center gap-2 rounded-full bg-cream py-1 pr-4 pl-1 text-sm font-bold text-ink shadow-chip ring-1 ring-line"
        onClick={() => setOpen(!open)}
      >
        <span className="grid size-9 place-items-center rounded-full bg-sun-soft text-[#7a5408]">
          <NoteIcon size={18} />
        </span>
        {open ? 'Hide the note' : value ? 'Edit the note' : 'Add a note'}
      </button>
      <div
        ref={box}
        className={
          'order-3 col-span-2 grid transition-[grid-template-rows,opacity] duration-300 ease-(--ease-out) motion-reduce:transition-none ' +
          (open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0')
        }
        inert={!open}
        onTransitionEnd={(event) => open && event.propertyName === 'grid-template-rows' && reveal()}
      >
        <div className="overflow-hidden">
          <label className="mt-1 grid gap-1.5 px-0.5 pb-1 text-[0.8125rem] font-bold text-ink-soft">
            Note (optional)
            <textarea
              rows={2}
              maxLength={1000}
              value={value}
              onChange={(event) => onChange(event.target.value)}
              placeholder="Yellow lower leaves, new buds..."
              className={
                'w-full resize-none rounded-[0.875rem] bg-cream px-3.5 py-3 font-semibold text-ink ring-1 ring-line ' +
                'outline-none placeholder:font-normal placeholder:text-ink-soft/60 focus:ring-2 focus:ring-leaf/60'
              }
            />
          </label>
          <Button
            size="sm"
            className="mx-0.5 mt-1"
            disabled={!value.trim() || save.isPending}
            onClick={() => save.mutate(value.trim())}
          >
            {save.isPending ? 'Saving...' : 'Save note'}
          </Button>
          <ErrorText error={save.error} />
          <p className="px-0.5 pt-2 pb-3 text-[0.8125rem] font-semibold text-ink-soft">
            Save it on its own, or it goes with the next thing you log.
          </p>
        </div>
      </div>
    </div>
  )
}

const RESTS_ON: Record<ExpectedFooting, string> = {
  times: 'An estimate from typical growing times. Every plant keeps its own pace.',
  records:
    'An estimate from typical growing times and the weather this garden has recorded at this time of year. Every plant keeps its own pace.',
  seasons:
    'Growth is slow in the cold. This is a rough guess from typical seasons for this latitude, and it will sharpen as the garden records its own weather.',
  stalled: 'Growth has stalled in the cold. An estimate will come when it warms up.',
}

export function Expected({ plant }: { plant: TodayPlant }) {
  if (!plant.expected)
    return (
      <p className="px-0.5 text-[0.8125rem] text-ink-soft">
        {plant.expected_footing === 'stalled' ? RESTS_ON.stalled : 'No growth estimate for this plant'}
      </p>
    )
  return (
    <p className="px-0.5 text-[0.8125rem] text-ink-soft">
      Expected: <span className="font-bold text-ink">{plant.expected}</span>
      <span className="block text-xs">{RESTS_ON[plant.expected_footing ?? 'times']}</span>
    </p>
  )
}

function PotCare({
  pot,
  quests,
  day,
  timezone,
  season,
  onToast,
  onPaid,
}: CareEvents & { pot: TodayPot; quests: Quest[]; day: string; timezone: string; season?: SeasonNow }) {
  const [draft, setDraft] = useState('')
  const [journalOf, setJournalOf] = useState<number>()
  const journal = pot.plants.find(({ id }) => id === journalOf)
  const wateredToday = useWateredToday(pot.id, day, timezone)
  const care = useCare(pot.id, { onToast, onPaid }, () => setDraft(''))
  const open = quests.filter((quest) => quest.pot_id === pot.id && quest.status === 'open')
  const water = open.find((quest) => quest.kind === 'water')
  const answer = (quest: Pick<Quest, 'kind'>) => (choice: Answer, from: Element) =>
    care.mutate({ answer: choice, note: draft.trim() || null, from, kind: quest.kind })
  return (
    <>
      {pot.plants.length ? (
        <>
          <section aria-label="Plants" className="grid gap-3">
            {pot.plants.map((plant) => (
              <div key={plant.id} className="grid gap-2">
                <StageSelect potId={pot.id} plant={plant} offer={season && { season: season.season, day }} />
                <Expected plant={plant} />
                <CareFacts plant={plant} title={pot.plants.length > 1 ? `About ${plant.name}` : 'About this plant'} />
              </div>
            ))}
          </section>
          {pot.rest_reason && (
            <div className="flex items-start gap-3 rounded-card bg-rest-soft p-3.5">
              <MarkBadge mark="rest" size="sm" />
              <div>
                <p className="font-bold">{pot.rest_reason}</p>
                <p className="text-sm text-ink-soft">No need to water today.</p>
              </div>
            </div>
          )}
          <div className="grid gap-3">
            {open
              .filter((quest) => quest.kind !== 'water')
              .map((quest) => (
                <QuestCard
                  key={quest.id}
                  mark={quest.kind}
                  title={quest.title}
                  reason={quest.reason}
                  reward={quest.reward_coins}
                  paid={quest.paid}
                  answers={questAnswers(quest)}
                  pending={care.isPending}
                  onAnswer={answer(quest)}
                >
                  <LookInPhoto quest={quest} />
                </QuestCard>
              ))}
            <QuestCard
              mark="water"
              title={water ? water.title : 'Watering'}
              reason={
                water?.reason ??
                (pot.next_water_on ? `Next water about ${nextWaterDay(pot.next_water_on, day)}. ${LOG_IT}` : LOG_IT)
              }
              note={wateredToday ? 'Watered today.' : undefined}
              reward={water?.reward_coins}
              paid={water?.paid}
              answers={waterAnswers(pot.id)}
              pending={care.isPending}
              onAnswer={answer({ kind: 'water' })}
              className={water ? '' : 'bg-transparent shadow-none'}
            />
          </div>
          <ErrorText error={care.error} />
          {pot.plants.map(
            (plant) =>
              plant.harvest_now && (
                <HarvestCard key={plant.id} potId={pot.id} plant={plant} harvest={plant.harvest_now} onToast={onToast} />
              ),
          )}
          <div className="grid grid-cols-2 gap-x-2">
            <NoteField potId={pot.id} value={draft} onChange={setDraft} onToast={onToast} />
            <PhotoInput potId={pot.id} />
          </div>
          <Feeding pot={pot} day={day} onToast={onToast} />
          {pot.plants.map((plant) => (
            <Propagation key={plant.id} potId={pot.id} plant={plant} onToast={onToast} />
          ))}
          <section aria-label="Journals" className="grid gap-2">
            {pot.plants.map((plant) => (
              <button
                key={plant.id}
                type="button"
                className="pressable flex min-h-14 items-center gap-3 rounded-card bg-cream p-2.5 pr-3.5 text-left shadow-chip ring-1 ring-line"
                onClick={() => setJournalOf(plant.id)}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-[0.8rem] bg-coin-soft text-wood">
                  <JournalIcon size={22} />
                </span>
                <span className="grid flex-1">
                  <span className="font-bold">{pot.plants.length > 1 ? `${plant.name}'s journal` : 'Journal'}</span>
                  <span className="text-xs text-ink-soft">Photos and milestones</span>
                </span>
                <ChevronIcon size={18} className="text-ink-soft" />
              </button>
            ))}
          </section>
          {journal && <JournalSheet pot={pot} plant={journal} season={season} onClose={() => setJournalOf(undefined)} />}
        </>
      ) : (
        <p className="rounded-card bg-cream p-4 text-ink-soft ring-1 ring-line">
          This pot is empty. Tap Arrange to add a plant.
        </p>
      )}
      <ShelterSwitch pot={pot} quests={quests} />
      <History potId={pot.id} day={day} timezone={timezone} onToast={onToast} />
    </>
  )
}

export function PotSheet({
  season,
  hold,
  onCover,
  onLift,
  onClose,
  ...care
}: CareEvents & {
  pot: TodayPot
  quests: Quest[]
  day: string
  timezone: string
  // The season on the farm, for a pot that stands out on it.
  season?: SeasonNow
  hold?: boolean
  onCover?: (cover: Cover) => void
  onLift?: () => void
  onClose: () => void
}) {
  const { pot } = care
  const [lead] = pot.plants
  const subtitle = pot.plants.length > 0 && (
    <div className="flex flex-wrap gap-1.5">
      {lead.light && <Pill className="bg-sun-soft text-[#7a5408]">{LIGHT_LABELS[lead.light]}</Pill>}
      {pot.plants.some(({ estimated }) => estimated) && (
        <Pill className="bg-coin-soft text-[#7a5408] ring-1 ring-coin/40">Estimated</Pill>
      )}
      {pot.sheltered && <Pill className="bg-shield-soft text-shield">Sheltered</Pill>}
    </div>
  )
  return (
    <Sheet
      title={plantNames(pot.plants) || 'Empty pot'}
      media={<PlantThumb plants={pot.plants} size={pot.size} glaze={pot.id} season={season} className="size-[5.5rem]" />}
      subtitle={subtitle}
      snap
      hold={hold}
      onCover={onCover}
      onLift={onLift}
      onClose={onClose}
    >
      <PotCare {...care} season={season} />
    </Sheet>
  )
}
