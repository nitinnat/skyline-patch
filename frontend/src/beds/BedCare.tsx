import { useEffect, useId, useRef, useState } from 'react'
import { api } from '../api/client'
import type { BedPlanting, FarmBed, Quest, TodayPlant, TodayPot } from '../api/types'
import { ChevronIcon, JournalIcon } from '../components/icons'
import { Sheet } from '../components/Sheet'
import { Button, Confirm, ErrorText, Pill } from '../components/ui'
import { type Answer, type CareEvents, HarvestCard, QuestCard, questAnswers, useCare, waterAnswers } from '../garden/care'
import { History, useWateredToday } from '../garden/History'
import { JournalSheet } from '../garden/Journal'
import { LookInPhoto } from '../garden/LookInPhoto'
import { PhotoInput } from '../garden/PhotoInput'
import { ShelterSwitch, StageSelect } from '../garden/PotSettings'
import { Expected, NoteField } from '../garden/PotSheet'
import { count, STAGE_LABELS } from '../labels'
import { reducedMotion } from '../world/motion'
import { CropMark } from './CropMark'
import { covers } from './squares'

const dateLabel = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const bedSize = (bed: FarmBed) => `${Math.min(bed.w, bed.h)} x ${Math.max(bed.w, bed.h)} ft`

export function plantingsLabel(bed: FarmBed) {
  const plants = bed.plantings.reduce((sum, planting) => sum + planting.count, 0)
  return `${count(bed.plantings.length, 'planting')}${plants ? ` · ${count(plants, 'plant')}` : ''}`
}

export function BedQuests({
  pot,
  quests,
  note,
  onNoted,
  wateredToday,
  ...events
}: CareEvents & { pot: TodayPot; quests: Quest[]; note?: string; onNoted?: () => void; wateredToday?: boolean }) {
  const care = useCare(pot.id, events, onNoted)
  const open = quests.filter((quest) => quest.pot_id === pot.id && quest.status === 'open')
  const water = open.find((quest) => quest.kind === 'water')
  const answer = (quest: Pick<Quest, 'kind'>) => (choice: Answer, from: Element) =>
    care.mutate({ answer: choice, note: note?.trim() || null, from, kind: quest.kind })
  return (
    <section aria-label="Care" className="grid gap-3">
      {open
        .filter((quest) => quest.kind !== 'water')
        .map((quest) => (
          <QuestCard
            key={quest.id}
            compact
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
        compact
        mark="water"
        title={water ? water.title : 'Watering'}
        reason={water ? water.reason : 'The whole bed is watered as one. Log it whenever you water.'}
        note={wateredToday ? 'Watered today.' : undefined}
        reward={water?.reward_coins}
        paid={water?.paid}
        answers={waterAnswers(pot.id)}
        pending={care.isPending}
        onAnswer={answer({ kind: 'water' })}
        className={water ? '' : 'bg-transparent shadow-none'}
      />
      <ErrorText error={care.error} />
    </section>
  )
}

type Grown = { plant: TodayPlant; planting: BedPlanting }

// Named as the bed's squares are: rows down, columns across, from 1.
export function squaresLabel({ x, y, w, h }: Pick<BedPlanting, 'x' | 'y' | 'w' | 'h'>) {
  const span = (word: string, from: number, n: number) => (n === 1 ? `${word} ${from + 1}` : `${word}s ${from + 1} to ${from + n}`)
  return `${span('Row', y, h)}, ${span('column', x, w)}`
}

function plantingLine(planting: BedPlanting) {
  const sown = planting.sown_on && `Sown ${dateLabel(planting.sown_on)}`
  const out = planting.planted_out_on && dateLabel(planting.planted_out_on)
  const started = sown && out ? `${sown}, planted out ${out}` : (sown ?? `Planted out ${out}`)
  return `${count(planting.count, 'plant')} over ${count(planting.w * planting.h, 'square')} · ${started}`
}

// The bed in small, with the planting's squares lit, so plantings of one crop tell apart at a glance.
function BedMap({ bed, planting }: { bed: Pick<FarmBed, 'w' | 'h'>; planting: BedPlanting }) {
  return (
    <svg aria-hidden viewBox={`-0.15 -0.15 ${bed.w + 0.3} ${bed.h + 0.3}`} className="h-9 w-auto shrink-0">
      {Array.from({ length: bed.w * bed.h }, (_, at) => {
        const square = { x: at % bed.w, y: Math.floor(at / bed.w) }
        return (
          <rect
            key={at}
            x={square.x + 0.08}
            y={square.y + 0.08}
            width={0.84}
            height={0.84}
            rx={0.18}
            className={covers(planting, square) ? 'fill-leaf' : 'fill-ink/12'}
          />
        )
      })}
    </svg>
  )
}

function PlantingDetail({ pot, plant, planting, onToast }: Grown & { pot: TodayPot } & Pick<CareEvents, 'onToast'>) {
  const [journal, setJournal] = useState(false)
  return (
    <>
      <StageSelect potId={pot.id} plant={plant} caption="Stage" />
      <Expected plant={plant} />
      {plant.harvest_now && (
        <HarvestCard potId={pot.id} plant={plant} harvest={plant.harvest_now} planting={planting.count} onToast={onToast} />
      )}
      <div className="flex flex-wrap gap-2">
        <Button className="flex-1" onClick={() => setJournal(true)}>
          <JournalIcon size={20} className="text-wood" />
          Journal
        </Button>
        <Confirm
          label="Clear these squares"
          question={`Clear the ${plant.name} from the bed?`}
          choices={{ Clear: () => api.removePlant(plant.id, 'removed') }}
        />
      </div>
      {journal && <JournalSheet pot={pot} plant={plant} onClose={() => setJournal(false)} />}
    </>
  )
}

export function PlantingCard({ bed, pot, plant, onToast }: { bed: FarmBed; pot: TodayPot; plant: TodayPlant } & Pick<CareEvents, 'onToast'>) {
  const planting = bed.plantings.find(({ plant_id }) => plant_id === plant.id)
  if (!planting) return null
  return (
    <section aria-label={plant.name} className="grid gap-2.5 rounded-card bg-cream p-3.5 shadow-chip ring-1 ring-line">
      <p className="font-extrabold">
        {plant.name}
        {plant.variety && <span className="font-semibold text-ink-soft">{` ${plant.variety}`}</span>}
      </p>
      <p className="text-sm text-ink-soft">{plantingLine(planting)}</p>
      <PlantingDetail pot={pot} plant={plant} planting={planting} onToast={onToast} />
    </section>
  )
}

function PlantRow({
  bed,
  pot,
  plant,
  planting,
  open,
  onToggle,
  onToast,
}: Grown & { bed: FarmBed; pot: TodayPot; open: boolean; onToggle: () => void } & Pick<CareEvents, 'onToast'>) {
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (open) row.current?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'instant' : 'smooth' })
  }, [open])
  const started = planting.sown_on ?? planting.planted_out_on
  return (
    <li ref={row} className={'grid transition-colors duration-200 ' + (open ? 'bg-paper' : '')}>
      <button
        type="button"
        aria-expanded={open}
        className="flex min-h-11 items-center gap-3 px-2.5 py-1 text-left transition-colors duration-150 -outline-offset-3 hover:bg-paper active:bg-floor/70"
        onClick={onToggle}
      >
        <span className="relative size-9 shrink-0 overflow-hidden rounded-[0.55rem] bg-[#7a5638]">
          <CropMark crop={plant} className="absolute inset-0 size-full scale-[1.3]" />
        </span>
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate font-bold">
            {plant.name}
            {plant.variety && <span className="font-semibold text-ink-soft">{` ${plant.variety}`}</span>}
          </span>{' '}
          <span className="tabular truncate text-sm font-semibold text-ink-soft">
            {open ? plantingLine(planting) : `${STAGE_LABELS[plant.stage]} · ${count(planting.count, 'plant')}${started ? ` · ${dateLabel(started)}` : ''}`}
          </span>
          <span className="sr-only">{`, ${squaresLabel(planting)}`}</span>
        </span>
        <BedMap bed={bed} planting={planting} />
        <ChevronIcon
          size={18}
          className={'shrink-0 text-ink-soft transition-transform duration-200 ease-(--ease-out) motion-reduce:transition-none ' + (open ? 'rotate-90' : '')}
        />
      </button>
      {open && (
        <div className="grid gap-2.5 px-3 pt-1 pb-3.5 animate-[fade-in_200ms_var(--ease-out)_both] motion-reduce:animate-none">
          <PlantingDetail pot={pot} plant={plant} planting={planting} onToast={onToast} />
        </div>
      )}
    </li>
  )
}

export function BedCareSheet({
  bed,
  day,
  timezone,
  onClose,
  ...care
}: CareEvents & { bed: FarmBed; pot: TodayPot; quests: Quest[]; day: string; timezone: string; onClose: () => void }) {
  const { pot, quests } = care
  const [open, setOpen] = useState<{ id: number; at: number } | null>(null)
  const [draft, setDraft] = useState('')
  const wateredToday = useWateredToday(pot.id, day, timezone)
  const heading = useId()
  const title = useRef<HTMLHeadingElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const grown = bed.plantings.flatMap((planting) => {
    const plant = pot.plants.find(({ id }) => id === planting.plant_id)
    return plant ? [{ plant, planting }] : []
  })
  const gone = open !== null && !grown.some(({ plant }) => plant.id === open.id)
  useEffect(() => {
    if (gone) (list.current?.querySelectorAll<HTMLElement>(':scope > li > button')[open.at] ?? title.current)?.focus()
  }, [gone, open])
  const subtitle = (
    <div className="flex flex-wrap gap-1.5">
      <Pill className="bg-leaf/12 text-leaf-deep">{plantingsLabel(bed)}</Pill>
      {pot.sheltered && <Pill className="bg-shield-soft text-shield">Frost cover on</Pill>}
    </div>
  )
  return (
    <Sheet title={`${bed.name}, ${bedSize(bed)}`} subtitle={subtitle} snap onClose={onClose}>
      <div className="grid content-start gap-4">
        <BedQuests {...care} note={draft} onNoted={() => setDraft('')} wateredToday={wateredToday} />
        <ShelterSwitch pot={pot} quests={quests} bed />
        <div className="grid grid-cols-2 gap-x-2">
          <NoteField potId={pot.id} value={draft} onChange={setDraft} onToast={care.onToast} />
          <PhotoInput potId={pot.id} />
        </div>
        <section aria-labelledby={heading} className="grid gap-2">
          <h4 ref={title} id={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
            Plants
          </h4>
          {grown.length ? (
            <ul ref={list} className="divide-y divide-line overflow-hidden rounded-card bg-cream shadow-chip ring-1 ring-line">
              {grown.map(({ plant, planting }, at) => (
                <PlantRow
                  key={plant.id}
                  bed={bed}
                  pot={pot}
                  plant={plant}
                  planting={planting}
                  open={open?.id === plant.id}
                  onToggle={() => setOpen(open?.id === plant.id ? null : { id: plant.id, at })}
                  onToast={care.onToast}
                />
              ))}
            </ul>
          ) : (
            <p className="rounded-card bg-cream p-4 text-ink-soft ring-1 ring-line">Nothing grows in this bed. Tap its squares to plant.</p>
          )}
        </section>
        <History potId={pot.id} day={day} timezone={timezone} fold={2} onToast={care.onToast} />
      </div>
    </Sheet>
  )
}
