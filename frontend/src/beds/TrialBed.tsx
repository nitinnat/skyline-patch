import { useQuery, useQueryClient } from '@tanstack/react-query'
import { type Ref, useEffect, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { api } from '../api/client'
import type { Crop, FarmBed, Limit, Trial, TrialPlanting, TrialStress } from '../api/types'
import { useSheetRaise } from '../components/Sheet'
import { Button, Confirm, controlClass, ErrorText, Pill, Segmented, arrowKeys, tabStop } from '../components/ui'
import { count, STAGE_LABELS } from '../labels'
import type { Chosen } from '../setup/PlantPicker'
import { useGardenMutation } from '../setup/useGardenMutation'
import { CropMark } from './CropMark'
import { Squares } from './BedSheet'
import { PastTrials, Reasons, TRIAL_RECORDS, VerdictPill } from './TrialVerdict'
import { blockIn, type Block, composing, IDLE, type Plan, type PlanEvent, planStep, plantingAt, plantsIn, refusal, spacingLabel } from './squares'

const START_LABELS = { sow: 'Seeds', plant_out: 'Seedlings' }

const dateLabel = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

// The trial bed's squares hold its trials as a vegetable bed's hold its plantings, each trial standing for its plant.
export const trialSquares = (bed: FarmBed, trial: Trial): FarmBed => ({
  ...bed,
  plantings: trial.plantings.map(({ id, x, y, w, h, count, sown_on, planted_out_on }) => ({ plant_id: id, x, y, w, h, count, sown_on, planted_out_on })),
})

export const TrialPill = () => <Pill className="bg-gem-soft text-gem">Trial bed · the farm's</Pill>

// How a trial is doing on the garden's weather so far: up or not, and how much of its time was warm enough to grow.
export function trialLine(planting: TrialPlanting, day: string) {
  const went = planting.sown_on ?? planting.planted_out_on ?? day
  const how = planting.sown_on ? 'Sown' : 'Planted out'
  if (planting.stage === null) return `${how} ${dateLabel(went)} · up around ${dateLabel(planting.up_on)}`
  const grew = planting.days ? ` · ${planting.grown_days} of ${count(planting.days, 'day')} warm enough to grow in full` : ''
  return `${how} ${dateLabel(went)} · ${STAGE_LABELS[planting.stage]}${grew}`
}

export type Grow = (plant: Chosen) => void

const STRESS: Record<Limit, { said: string; unit: string; tally: string; today: string }> = {
  cold: { said: 'Down to', unit: '°F', tally: 'cold night', today: 'Feeling the cold today' },
  heat: { said: 'Up to', unit: '°F', tally: 'hot day', today: 'Feeling the heat today' },
  wind: { said: 'Gusts to', unit: ' mph', tally: 'gusty day', today: 'Buffeted by the wind today' },
}
const REASONS_SHOWN = 5

// Whole, as the weather is shown everywhere else, unless rounding would land on the limit it went past.
const figureLabel = (figure: number, bound: number) => (Math.round(figure) === bound ? figure.toFixed(1) : String(Math.round(figure)))

export const stressReason = ({ on, limit, figure, bound }: TrialStress) => {
  const { said, unit } = STRESS[limit]
  return `${said} ${figureLabel(figure, bound)}${unit} on ${dateLabel(on)}; its limit is ${bound}${unit}`
}

export const stressTally = (stress: TrialStress[]) =>
  Object.entries(STRESS)
    .flatMap(([limit, { tally }]) => {
      const days = stress.filter((one) => one.limit === limit).length
      return days ? [count(days, tally)] : []
    })
    .join(', ')

// The days the weather went past the trial's limits, newest first: a record of what this climate asks of it, never a fault.
function TrialStressList({ planting }: { planting: TrialPlanting }) {
  const { stress } = planting
  if (!stress.length)
    return planting.days > 0 ? <p className="text-sm text-ink-soft">No night, heat or gust past its limits since it went in.</p> : null
  const latest = stress.slice(-REASONS_SHOWN).reverse()
  const earlier = stress.length - latest.length
  return (
    <section aria-label="Weather past its limits" className="grid gap-1 rounded-[0.7rem] bg-paper px-3 py-2 ring-1 ring-line">
      <p className="text-sm font-bold">{`Past its limits: ${stressTally(stress)}`}</p>
      <ul className="tabular grid gap-0.5 text-sm text-ink-soft">
        {latest.map((one) => (
          <li key={`${one.on}-${one.limit}`}>{stressReason(one)}</li>
        ))}
      </ul>
      {earlier > 0 && <p className="text-sm text-ink-soft">{`and ${earlier} more before`}</p>}
    </section>
  )
}

function TrialCard({ bed, planting, day, onGrow }: { bed: FarmBed; planting: TrialPlanting; day: string; onGrow: Grow }) {
  const { catalogue_key: key, name, model, form, look } = planting
  const client = useQueryClient()
  const endTrial = async () => {
    await api.endTrial(bed.decoration_id, planting.id)
    await client.invalidateQueries({ queryKey: TRIAL_RECORDS })
  }
  return (
    <section aria-label={planting.name} className="grid gap-2 rounded-card bg-cream p-3.5 shadow-chip ring-1 ring-line">
      <div className="flex items-center gap-3">
        <span className="relative size-10 shrink-0 overflow-hidden rounded-[0.55rem] bg-[#7a5638]">
          <CropMark crop={planting} className="absolute inset-0 size-full scale-[1.3]" />
        </span>
        <div className="grid min-w-0 leading-tight">
          <p className="truncate font-extrabold">{planting.name}</p>
          <p className="text-sm font-semibold text-ink-soft">{`${count(planting.count, 'plant')} · on trial`}</p>
        </div>
      </div>
      <p className="tabular text-sm text-ink-soft">{trialLine(planting, day)}</p>
      {planting.expected && <p className="text-sm font-semibold text-leaf-deep">{`On this weather: ${planting.expected}.`}</p>}
      {planting.verdict && (
        <div className="grid gap-1.5">
          <VerdictPill verdict={planting.verdict} />
          <Reasons reasons={planting.reasons} />
        </div>
      )}
      {planting.stressed && <p className="text-sm font-semibold">{`${STRESS[planting.stressed].today}.`}</p>}
      <TrialStressList planting={planting} />
      <Button look="primary" className="whitespace-normal!" onClick={() => onGrow({ key, name, model, form, look })}>
        Grow it for real
      </Button>
      <div className="flex flex-wrap gap-2">
        <Confirm
          label="End this trial"
          look="quiet"
          question={`End the ${planting.name} trial? Its verdict is kept with the farm's past trials. Nothing in your garden changes.`}
          choices={{ 'End and keep it': endTrial }}
        />
        <Confirm
          label="Clear this trial"
          look="quiet"
          question={`Clear the ${planting.name} trial without keeping it? Nothing in your garden changes.`}
          choices={{ Clear: () => api.clearTrial(bed.decoration_id, planting.id) }}
        />
      </div>
    </section>
  )
}

function TrialForm({
  bed,
  block,
  plant,
  search,
  onPlant,
  onDone,
}: {
  bed: FarmBed
  block: Block
  plant: Crop | undefined
  search: Ref<HTMLInputElement>
  onPlant: (plant: Crop) => void
  onDone: () => void
}) {
  const [query, setQuery] = useState('')
  const [start, setStart] = useState<keyof typeof START_LABELS>('plant_out')
  const found = useQuery({ queryKey: ['trial-plants', query.trim()], queryFn: () => api.trialPlants(query.trim()), placeholderData: (kept) => kept })
  const raise = useSheetRaise()
  useEffect(raise, [raise])
  const sow = useGardenMutation((chosen: Crop) => api.sowTrial(bed.decoration_id, { catalogue_key: chosen.key, ...block, start }))
  const offered = found.data ?? []
  const problem = refusal(bed, block, plant)
  const chosen = offered.findIndex((one) => one.key === plant?.key)
  return (
    <section aria-label="Start a trial" className="grid gap-2.5 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <p className="font-extrabold">
          Try {count(block.w * block.h, 'square')} ({block.w} x {block.h} ft)
        </p>
        <Button size="sm" look="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <input
        ref={search}
        type="search"
        aria-label="Find any plant"
        className={controlClass}
        value={query}
        maxLength={60}
        placeholder="Find any plant: okra, melon, artichoke..."
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !query) return
          event.preventDefault()
          event.stopPropagation()
          setQuery('')
        }}
      />
      <div role="radiogroup" aria-label="Plant to try" className="grid min-h-[12.125rem] grid-cols-3 content-start gap-1.5" onKeyDown={arrowKeys('radio')}>
        {offered.map((one, at) => (
          <button
            key={one.key}
            type="button"
            role="radio"
            aria-checked={plant?.key === one.key}
            tabIndex={tabStop(chosen, at)}
            aria-label={`${one.name}, ${spacingLabel(one)}`}
            className={
              'pressable flex min-h-11 items-center gap-1.5 rounded-[0.7rem] px-1.5 text-left ring-1 ' +
              (plant?.key === one.key ? 'bg-gem-soft ring-2 ring-gem' : 'bg-paper ring-line')
            }
            onClick={() => onPlant(one)}
          >
            <span className="relative size-8 shrink-0 overflow-hidden rounded-[0.4rem] bg-[#7a5638]">
              <CropMark crop={one} className="absolute inset-0 size-full scale-[1.3]" />
            </span>
            <span className="line-clamp-2 min-w-0 text-[0.8125rem] leading-tight font-bold hyphens-auto wrap-anywhere">{one.name}</span>
          </button>
        ))}
        {found.isSuccess && !offered.length && <p className="col-span-3 py-2 text-sm text-ink-soft">No plant with growing times by that name.</p>}
      </div>
      <Segmented label="How it goes in" value={start} options={START_LABELS} onChange={setStart} />
      <p className="min-h-5 text-sm font-semibold text-ink-soft">
        {plant ? (problem ?? `${count(plantsIn(plant, block), 'plant')}, ${spacingLabel(plant)}, going in today.`) : 'Pick a plant to try on your weather.'}
      </p>
      <Button
        look="primary"
        size="lg"
        className="whitespace-normal!"
        disabled={!plant || problem !== null || sow.isPending}
        onClick={() => plant && sow.mutate(plant, { onSuccess: onDone })}
      >
        {plant ? `Try ${plant.name} here` : 'Choose a plant'}
      </Button>
      <ErrorText error={sow.error} />
    </section>
  )
}

// The farm's trial bed: any catalogue plant tried on the garden's real weather, kept apart from the garden's own plants.
export function TrialBed({ bed, trial, day, onGrow }: { bed: FarmBed; trial: Trial; day: string; onGrow: Grow }) {
  const shown = trialSquares(bed, trial)
  const [plan, send] = useReducer((state: Plan, event: PlanEvent) => planStep(shown, state, event), IDLE)
  const [plant, setPlant] = useState<Crop>()
  const search = useRef<HTMLInputElement>(null)
  const planning = composing(plan)
  const block = blockIn(shown, plan, plant?.span ?? 1)
  const viewing = plan.kind === 'viewing' ? trial.plantings.find(({ id }) => id === plan.plantId) : undefined
  const end = useGardenMutation(() => api.endTrials(bed.decoration_id))
  const clear = () => {
    send({ type: 'clear' })
    setPlant(undefined)
  }
  const choose = (event: PlanEvent) => {
    if (event.type !== 'pick' || plantingAt(shown, event.square)) return send(event)
    flushSync(() => send(event))
    search.current?.focus()
  }
  return (
    <div
      className="grid content-start gap-4 [overflow-anchor:none]"
      onKeyDown={(event) => {
        if (!planning || event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        clear()
      }}
    >
      {!planning && (
        <p className="rounded-card bg-gem-soft/70 px-3.5 py-2.5 text-sm text-ink">
          Trials grow on your real weather, so you can see how a plant would do here before you buy it. They are the farm's, and never part
          of your garden's record.
        </p>
      )}
      <section aria-label="Trial squares" className="grid gap-2">
        <Squares bed={shown} plants={trial.plantings} block={block} span={plant?.span ?? 1} viewing={viewing?.id ?? null} tall={planning ? '9rem' : '22rem'} onEvent={choose} />
        {!planning && (
          <p className="text-sm text-ink-soft">
            {trial.plantings.length ? 'Tap a trial to see how it is doing, or drag over free squares to start one.' : 'Tap a square, or drag across several, to start a trial.'}
          </p>
        )}
      </section>
      {planning && block && <TrialForm bed={shown} block={block} plant={plant} search={search} onPlant={setPlant} onDone={clear} />}
      {viewing && <TrialCard key={viewing.id} bed={bed} planting={viewing} day={day} onGrow={onGrow} />}
      {!planning && <PastTrials />}
      {!planning && !trial.plantings.length && (
        <div className="grid gap-1.5">
          <Button size="sm" className="justify-self-start" disabled={end.isPending} onClick={() => end.mutate()}>
            Make it a vegetable bed again
          </Button>
          <ErrorText error={end.error} />
        </div>
      )}
    </div>
  )
}

// An empty vegetable bed may be given over to trials.
export function StartTrials({ bed }: { bed: FarmBed }) {
  const start = useGardenMutation(() => api.startTrials(bed.decoration_id))
  return (
    <section aria-label="Trial bed" className="grid gap-2 rounded-card bg-cream p-3 ring-1 ring-line">
      <p className="text-sm text-ink-soft">
        Not sure a plant would do well here? Make this the farm's trial bed and grow any plant from the catalogue on your real weather first.
      </p>
      <Button size="sm" className="justify-self-start" disabled={start.isPending} onClick={() => start.mutate()}>
        Make it a trial bed
      </Button>
      <ErrorText error={start.error} />
    </section>
  )
}
