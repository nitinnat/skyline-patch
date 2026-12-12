import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type PointerEvent, useEffect, useReducer, useState } from 'react'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { Crop, FarmBed, Quest, TodayPlant, TodayPot } from '../api/types'
import { type Cover, Sheet, useSheetRaise } from '../components/Sheet'
import { play } from '../components/sound'
import { arrowKeys, Button, Confirm, controlClass, ErrorText, Pill, Segmented, tabStop } from '../components/ui'
import { useGardenMutation } from '../setup/useGardenMutation'
import { type Answer, type CareEvents, HarvestCard, QuestCard, questAnswers, useCare, waterAnswers } from '../garden/care'
import { PotSheet } from '../garden/PotSheet'
import { count, STAGE_LABELS } from '../labels'
import { CropMark } from './CropMark'
import {
  blockIn,
  type Block,
  composing,
  findCrops,
  IDLE,
  type Plan,
  type PlanEvent,
  planStep,
  plantingAt,
  plantsIn,
  refusal,
  shrinkRefusal,
  type Square,
  spacingLabel,
} from './squares'

// The crops most square-foot beds start with, offered before any search.
const FAVOURITES = ['tomato', 'lettuce', 'radish', 'carrot', 'basil', 'spinach', 'capsicum', 'french-beans', 'garden-pea', 'cucumber', 'zucchini', 'onion']
const START_LABELS = { sow: 'Seeds', plant_out: 'Seedlings' }
const SHOWN = 12

const cropsKey = ['bed-crops']
const dateLabel = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

const squareOf = (target: EventTarget | null): Square | null => {
  const square = target instanceof Element ? target.closest<HTMLElement>('[data-square]') : null
  return square ? { x: Number(square.dataset.x), y: Number(square.dataset.y) } : null
}

export function Squares({
  bed,
  plants,
  block,
  viewing,
  tall,
  onEvent,
}: {
  bed: FarmBed
  plants: TodayPlant[]
  block: Block | null
  viewing: number | null
  // How tall the squares may stand, so they stay in view above the planting form.
  tall: string
  onEvent: (event: PlanEvent) => void
}) {
  const press = (event: PointerEvent) => {
    const square = squareOf(event.target)
    if (square) onEvent({ type: 'press', square })
  }
  // A touch keeps sending its moves to the square it pressed, so the square under the finger is looked up.
  const move = (event: PointerEvent) => {
    if (!event.buttons) return
    const square = squareOf(document.elementFromPoint(event.clientX, event.clientY))
    if (square) onEvent({ type: 'move', square })
  }
  return (
    <div
      role="group"
      aria-label="Bed squares"
      className="grid w-full touch-none justify-self-center gap-[3px] rounded-[0.9rem] bg-[#b98d5c] p-[5px] shadow-[inset_0_0_0_2px_#8a5e36] transition-[max-width] duration-300 ease-(--ease-out) select-none motion-reduce:transition-none"
      style={{ gridTemplateColumns: `repeat(${bed.w}, minmax(0, 1fr))`, maxWidth: `calc(${tall} * ${bed.w / bed.h})` }}
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={() => onEvent({ type: 'release' })}
      // A tap's click comes after the sheet has made room for the planting form, and would land on whatever moved under
      // the finger. The squares take the tap from its pointer events, so its click is cancelled.
      onTouchEnd={(event) => event.preventDefault()}
    >
      {Array.from({ length: bed.w * bed.h }, (_, i) => {
        const square = { x: i % bed.w, y: Math.floor(i / bed.w) }
        const planting = plantingAt(bed, square)
        const plant = planting && plants.find(({ id }) => id === planting.plant_id)
        const chosen = block !== null && square.x >= block.x && square.x < block.x + block.w && square.y >= block.y && square.y < block.y + block.h
        const looked = planting !== undefined && planting.plant_id === viewing
        const perSquare = planting ? planting.count / (planting.w * planting.h) : 0
        return (
          <button
            key={i}
            type="button"
            data-square
            data-x={square.x}
            data-y={square.y}
            aria-label={`Square ${square.x + 1}, ${square.y + 1}${plant ? `: ${plant.name}` : ''}`}
            aria-pressed={chosen || looked}
            className={
              'pressable relative aspect-square overflow-hidden rounded-[0.3rem] bg-[#7a5638] bg-[radial-gradient(circle_at_30%_25%,#8d6646,transparent_70%)] ' +
              (chosen ? 'ring-2 ring-sun ring-offset-1 ring-offset-[#b98d5c] brightness-125' : looked ? 'ring-2 ring-leaf' : '')
            }
            style={{ gridColumn: square.x + 1, gridRow: square.y + 1 }}
            onClick={(event) => event.detail === 0 && onEvent({ type: 'pick', square })}
          >
            {plant && perSquare >= 1 && <CropMark crop={plant} className="absolute inset-0 size-full scale-[1.3]" />}
            {perSquare > 1 && (
              <span className="absolute right-[6%] bottom-0 text-[0.625rem] leading-tight font-extrabold text-cream [text-shadow:0_1px_1px_rgb(0_0_0/0.6)]">
                {perSquare}
              </span>
            )}
          </button>
        )
      })}
      {bed.plantings.map((planting) => {
        const plant = plants.find(({ id }) => id === planting.plant_id)
        if (!plant || planting.count >= planting.w * planting.h) return null
        const span = Math.round(Math.sqrt((planting.w * planting.h) / planting.count))
        return (
          <span
            key={planting.plant_id}
            data-block
            aria-hidden
            className="pointer-events-none grid"
            style={{
              gridColumn: `${planting.x + 1} / span ${planting.w}`,
              gridRow: `${planting.y + 1} / span ${planting.h}`,
              gridTemplateColumns: `repeat(${planting.w / span}, minmax(0, 1fr))`,
            }}
          >
            {Array.from({ length: planting.count }, (_, k) => (
              <CropMark key={k} crop={plant} className="size-full scale-110" />
            ))}
          </span>
        )
      })}
    </div>
  )
}

function PlantForm({
  bed,
  block,
  crop,
  day,
  onCrop,
  onPlanted,
  onCancel,
  onToast,
}: {
  bed: FarmBed
  block: Block
  crop: Crop | undefined
  day: string
  onCrop: (crop: Crop) => void
  onPlanted: () => void
  onCancel: () => void
} & Pick<CareEvents, 'onToast'>) {
  const crops = useQuery({ queryKey: cropsKey, queryFn: api.bedCrops, staleTime: Infinity })
  const client = useQueryClient()
  const [query, setQuery] = useState('')
  const [start, setStart] = useState<keyof typeof START_LABELS>('sow')
  const [on, setOn] = useState(day)
  const raise = useSheetRaise()
  useEffect(raise, [raise])
  const plant = useMutation({
    mutationFn: (chosen: Crop) => api.plantBed(bed.decoration_id, { catalogue_key: chosen.key, ...block, start, on }),
    onSuccess: (_, chosen) => {
      onToast(`${chosen.name}: ${count(plantsIn(chosen, block), 'plant')} over ${count(block.w * block.h, 'square')}.`)
      onPlanted()
      return invalidateCoinsAndQuests(client)
    },
  })
  const all = crops.data ?? []
  const offered = query.trim() ? findCrops(all, query).slice(0, SHOWN) : FAVOURITES.flatMap((key) => all.filter((one) => one.key === key))
  const problem = refusal(bed, block, crop)
  const chosen = offered.findIndex((one) => one.key === crop?.key)
  return (
    <section aria-label="Plant these squares" className="grid gap-2.5 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <p className="font-extrabold">
          Plant {count(block.w * block.h, 'square')} ({block.w} x {block.h} ft)
        </p>
        <Button size="sm" look="quiet" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <input
        type="search"
        aria-label="Find a vegetable"
        className={controlClass}
        value={query}
        placeholder="Find a vegetable: okra, methi..."
        onChange={(event) => setQuery(event.target.value)}
      />
      <div
        role="radiogroup"
        aria-label="Vegetable"
        className="grid min-h-[12.125rem] grid-cols-3 content-start gap-1.5"
        onKeyDown={arrowKeys('radio')}
      >
        {offered.map((one, at) => (
          <button
            key={one.key}
            type="button"
            role="radio"
            aria-checked={crop?.key === one.key}
            tabIndex={tabStop(chosen, at)}
            aria-label={`${one.name}, ${spacingLabel(one)}`}
            className={
              'pressable flex min-h-11 items-center gap-1.5 rounded-[0.7rem] px-1.5 text-left ring-1 ' +
              (crop?.key === one.key ? 'bg-leaf/12 ring-2 ring-leaf' : 'bg-paper ring-line')
            }
            onClick={() => onCrop(one)}
          >
            <span className="relative size-8 shrink-0 overflow-hidden rounded-[0.4rem] bg-[#7a5638]">
              <CropMark crop={one} className="absolute inset-0 size-full scale-[1.3]" />
            </span>
            <span className="line-clamp-2 min-w-0 text-[0.8125rem] leading-tight font-bold">{one.name}</span>
          </button>
        ))}
        {crops.isSuccess && !offered.length && <p className="col-span-3 py-2 text-sm text-ink-soft">No bed vegetable by that name.</p>}
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,9.5rem)] gap-2">
        <Segmented label="How it goes in" value={start} options={START_LABELS} onChange={setStart} />
        <input
          type="date"
          aria-label={start === 'sow' ? 'Sown on' : 'Planted out on'}
          className={controlClass}
          value={on}
          max={day}
          onChange={(event) => setOn(event.target.value)}
        />
      </div>
      <p className="min-h-5 text-sm font-semibold text-ink-soft">
        {crop ? (problem ?? `${count(plantsIn(crop, block), 'plant')}, ${spacingLabel(crop)}.`) : 'Pick what goes in these squares.'}
      </p>
      <Button look="primary" size="lg" disabled={!crop || problem !== null || plant.isPending || !on} onClick={() => crop && plant.mutate(crop)}>
        {crop ? `Plant ${crop.name}` : 'Choose a vegetable'}
      </Button>
      <ErrorText error={plant.error} />
    </section>
  )
}

function PlantingCard({ bed, plant, onToast }: { bed: FarmBed; plant: TodayPlant } & Pick<CareEvents, 'onToast'>) {
  const planting = bed.plantings.find(({ plant_id }) => plant_id === plant.id)
  if (!planting) return null
  const sown = planting.sown_on && `Sown ${dateLabel(planting.sown_on)}`
  const out = planting.planted_out_on && dateLabel(planting.planted_out_on)
  const started = sown && out ? `${sown}, planted out ${out}` : (sown ?? `Planted out ${out}`)
  return (
    <section aria-label={plant.name} className="grid gap-2 rounded-card bg-cream p-3.5 shadow-chip ring-1 ring-line">
      <p className="font-extrabold">
        {plant.name}
        {plant.variety && <span className="font-semibold text-ink-soft">{` ${plant.variety}`}</span>}
      </p>
      <p className="text-sm text-ink-soft">
        {count(planting.count, 'plant')} over {count(planting.w * planting.h, 'square')} · {started} · {STAGE_LABELS[plant.stage]}
      </p>
      {plant.harvest && <HarvestCard potId={bed.pot_id} plant={plant} harvest={plant.harvest} planting={planting.count} onToast={onToast} />}
      <Confirm
        label="Clear these squares"
        question={`Clear the ${plant.name} from the bed?`}
        choices={{ Clear: () => api.removePlant(plant.id, 'removed') }}
      />
    </section>
  )
}

type BedFeet = { width_ft: number; depth_ft: number }

// A bed shrinks only over empty squares, as the garden allows: a step that would cut a planting off says which and
// sends nothing.
function BedSize({ bed, plants }: { bed: FarmBed; plants: TodayPlant[] }) {
  const resize = useGardenMutation((size: BedFeet) => api.updateArea(bed.area_id, size))
  const [refused, setRefused] = useState<string | null>(null)
  const nameOf = (plantId: number) => plants.find(({ id }) => id === plantId)?.name ?? 'planting'
  const set = (size: BedFeet) => {
    const why = shrinkRefusal(bed, size.width_ft, size.depth_ft, nameOf)
    setRefused(why)
    if (why) play('deny')
    else resize.mutate(size)
  }
  const step = (label: string, value: number, most: number, change: (next: number) => BedFeet) => (
    <div className="flex items-center gap-1.5">
      <span className="mr-0.5 text-sm font-bold">
        {label} {value} ft
      </span>
      <Button size="sm" aria-label={`Less ${label.toLowerCase()}`} disabled={value <= 1 || resize.isPending} onClick={() => set(change(value - 1))}>
        −
      </Button>
      <Button size="sm" aria-label={`More ${label.toLowerCase()}`} disabled={value >= most || resize.isPending} onClick={() => set(change(value + 1))}>
        +
      </Button>
    </div>
  )
  return (
    <section aria-label="Bed size" className="grid gap-2 rounded-card bg-cream p-3 ring-1 ring-line">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        {step('Width', bed.w, bed.max_w, (width_ft) => ({ width_ft, depth_ft: bed.h }))}
        {step('Depth', bed.h, bed.max_h, (depth_ft) => ({ width_ft: bed.w, depth_ft }))}
      </div>
      {refused ? (
        <p role="alert" className="text-sm font-bold text-berry">
          {refused}
        </p>
      ) : (
        <p className="text-xs text-ink-soft">Set it to your real bed, up to the size you bought. It shrinks only over empty squares.</p>
      )}
      <ErrorText error={resize.error} />
    </section>
  )
}

function BedQuests({ pot, quests, ...events }: CareEvents & { pot: TodayPot; quests: Quest[] }) {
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

export function BedSheet({
  bed,
  hold,
  onCover,
  onLift,
  onClose,
  ...care
}: CareEvents & {
  bed: FarmBed
  pot: TodayPot
  quests: Quest[]
  day: string
  timezone: string
  hold?: boolean
  onCover?: (cover: Cover) => void
  onLift?: () => void
  onClose: () => void
}) {
  const { pot, day, onToast } = care
  const [plan, send] = useReducer((state: Plan, event: PlanEvent) => planStep(bed, state, event), IDLE)
  const [more, setMore] = useState(false)
  const [sizing, setSizing] = useState(false)
  const [crop, setCrop] = useState<Crop>()
  const planted = bed.plantings.length > 0
  const plants = bed.plantings.reduce((sum, planting) => sum + planting.count, 0)
  const planning = composing(plan)
  const block = blockIn(bed, plan, crop?.span ?? 1)
  const clear = () => {
    send({ type: 'clear' })
    setCrop(undefined)
  }
  const viewing = plan.kind === 'viewing' ? pot.plants.find(({ id }) => id === plan.plantId) : undefined
  const subtitle = (
    <div className="flex flex-wrap gap-1.5">
      <Pill className="bg-coin-soft text-wood">
        {Math.min(bed.w, bed.h)} x {Math.max(bed.w, bed.h)} ft
      </Pill>
      <Pill className="bg-leaf/12 text-leaf-deep">
        {count(bed.plantings.length, 'planting')}
        {planted && ` · ${count(plants, 'plant')}`}
      </Pill>
    </div>
  )
  return (
    <Sheet title={bed.name} subtitle={subtitle} snap hold={hold} onCover={onCover} onLift={onLift} onClose={onClose}>
      {/* On a phone, Chrome's scroll anchoring moved the planting form under the finger as a tap began, so the tap
          landed on whatever slid beneath it. Nothing in the bed sheet anchors its scroll. */}
      <div className="grid content-start gap-4 [overflow-anchor:none]">
        {!planning && pot.plants.length > 0 && <BedQuests pot={pot} quests={care.quests} onToast={onToast} onPaid={care.onPaid} />}
        <section aria-label="Plan the bed" className="grid gap-2">
          <Squares bed={bed} plants={pot.plants} block={block} viewing={viewing?.id ?? null} tall={planning ? '9rem' : '22rem'} onEvent={send} />
          {!planning && (
            <p className="text-sm text-ink-soft">
              {planted ? 'Tap a crop to see it, or drag over free squares to plant.' : 'Tap a square, or drag across several, to plant it.'}
            </p>
          )}
        </section>
        {planning && block && (
          <PlantForm bed={bed} block={block} crop={crop} day={day} onCrop={setCrop} onPlanted={clear} onCancel={clear} onToast={onToast} />
        )}
        {viewing && <PlantingCard bed={bed} plant={viewing} onToast={onToast} />}
        {!planning && planted && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" aria-expanded={sizing} onClick={() => setSizing(!sizing)}>
              Resize
            </Button>
            <Button size="sm" onClick={() => setMore(true)}>
              Journals, stages and history
            </Button>
          </div>
        )}
        {!planning && (sizing || !planted) && <BedSize bed={bed} plants={pot.plants} />}
        {more && <PotSheet {...care} onClose={() => setMore(false)} />}
      </div>
    </Sheet>
  )
}
