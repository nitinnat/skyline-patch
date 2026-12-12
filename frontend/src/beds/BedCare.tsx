import { useId, useState } from 'react'
import { api } from '../api/client'
import type { BedPlanting, FarmBed, Quest, TodayPlant, TodayPot } from '../api/types'
import { ChevronIcon, JournalIcon } from '../components/icons'
import { Sheet } from '../components/Sheet'
import { Button, Confirm, ErrorText, Pill } from '../components/ui'
import { type Answer, type CareEvents, HarvestCard, QuestCard, questAnswers, useCare, waterAnswers } from '../garden/care'
import { History } from '../garden/History'
import { JournalSheet } from '../garden/Journal'
import { ShelterSwitch, StageSelect } from '../garden/PotSettings'
import { Expected } from '../garden/PotSheet'
import { count, STAGE_LABELS } from '../labels'
import { CropMark } from './CropMark'

const dateLabel = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export const bedSize = (bed: FarmBed) => `${Math.min(bed.w, bed.h)} x ${Math.max(bed.w, bed.h)} ft`

export function plantingsLabel(bed: FarmBed) {
  const plants = bed.plantings.reduce((sum, planting) => sum + planting.count, 0)
  return `${count(bed.plantings.length, 'planting')}${plants ? ` · ${count(plants, 'plant')}` : ''}`
}

export function BedQuests({ pot, quests, ...events }: CareEvents & { pot: TodayPot; quests: Quest[] }) {
  const care = useCare(pot.id, events)
  const open = quests.filter((quest) => quest.pot_id === pot.id && quest.status === 'open')
  const water = open.find((quest) => quest.kind === 'water')
  const answer = (quest: Pick<Quest, 'kind'>) => (choice: Answer, from: Element) => care.mutate({ answer: choice, note: null, from, kind: quest.kind })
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
            answers={questAnswers(quest)}
            pending={care.isPending}
            onAnswer={answer(quest)}
          />
        ))}
      <QuestCard
        compact
        mark="water"
        title={water ? water.title : 'Watering'}
        reason={water ? water.reason : 'The whole bed is watered as one. Log it whenever you water.'}
        reward={water?.reward_coins}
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

function PlantingDetail({ pot, plant, planting, onToast }: Grown & { pot: TodayPot } & Pick<CareEvents, 'onToast'>) {
  const [journal, setJournal] = useState(false)
  const sown = planting.sown_on && `Sown ${dateLabel(planting.sown_on)}`
  const out = planting.planted_out_on && dateLabel(planting.planted_out_on)
  const started = sown && out ? `${sown}, planted out ${out}` : (sown ?? `Planted out ${out}`)
  return (
    <>
      <p className="text-sm text-ink-soft">
        {count(planting.count, 'plant')} over {count(planting.w * planting.h, 'square')} · {started}
      </p>
      <StageSelect potId={pot.id} plant={plant} />
      <Expected plant={plant} />
      {plant.harvest && <HarvestCard potId={pot.id} plant={plant} harvest={plant.harvest} planting={planting.count} onToast={onToast} />}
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
      <PlantingDetail pot={pot} plant={plant} planting={planting} onToast={onToast} />
    </section>
  )
}

function PlantRow({ pot, plant, planting, open, onToggle, onToast }: Grown & { pot: TodayPot; open: boolean; onToggle: () => void } & Pick<CareEvents, 'onToast'>) {
  return (
    <li className={'grid transition-colors duration-200 ' + (open ? 'bg-paper' : '')}>
      <button
        type="button"
        aria-expanded={open}
        className="flex min-h-12 items-center gap-3 px-2.5 py-1 text-left transition-colors duration-150 -outline-offset-3 hover:bg-paper active:bg-floor/70"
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
            {STAGE_LABELS[plant.stage]} · {count(planting.count, 'plant')}
          </span>
        </span>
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

// A bed's care, its shelter and its plantings as a list, each opening to its own stage, harvest and journal.
export function BedCareSheet({
  bed,
  day,
  timezone,
  onClose,
  ...care
}: CareEvents & { bed: FarmBed; pot: TodayPot; quests: Quest[]; day: string; timezone: string; onClose: () => void }) {
  const { pot, quests } = care
  const [open, setOpen] = useState<number | null>(null)
  const heading = useId()
  const grown = bed.plantings.flatMap((planting) => pot.plants.filter(({ id }) => id === planting.plant_id).map((plant) => ({ plant, planting })))
  const subtitle = (
    <div className="flex flex-wrap gap-1.5">
      <Pill className="bg-leaf/12 text-leaf-deep">{plantingsLabel(bed)}</Pill>
      {pot.sheltered && <Pill className="bg-shield-soft text-shield">Sheltered</Pill>}
    </div>
  )
  return (
    <Sheet title={`${bed.name}, ${bedSize(bed)}`} subtitle={subtitle} snap onClose={onClose}>
      <div className="grid content-start gap-4">
        <BedQuests {...care} />
        <ShelterSwitch
          pot={pot}
          asked={quests.some(({ pot_id, status, kind }) => pot_id === pot.id && status === 'open' && (kind === 'protect' || kind === 'bring_out'))}
        />
        <section aria-labelledby={heading} className="grid gap-2">
          <h4 id={heading} className="text-lg font-semibold">
            Plants
          </h4>
          {grown.length ? (
            <ul className="divide-y divide-line overflow-hidden rounded-card bg-cream shadow-chip ring-1 ring-line">
              {grown.map(({ plant, planting }) => (
                <PlantRow
                  key={plant.id}
                  pot={pot}
                  plant={plant}
                  planting={planting}
                  open={open === plant.id}
                  onToggle={() => setOpen(open === plant.id ? null : plant.id)}
                  onToast={care.onToast}
                />
              ))}
            </ul>
          ) : (
            <p className="rounded-card bg-cream p-4 text-ink-soft ring-1 ring-line">Nothing grows in this bed. Tap its squares to plant.</p>
          )}
        </section>
        <History potId={pot.id} day={day} timezone={timezone} />
      </div>
    </Sheet>
  )
}
