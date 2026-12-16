import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type KeyboardEvent, type PointerEvent, type Ref, useEffect, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { api } from '../api/client'
import { invalidateCoinsAndQuests, keys } from '../api/queries'
import type { ColdCrop, Crop, FarmBed, Quest, TodayPlant, TodayPot } from '../api/types'
import { type Cover, Sheet, useSheetRaise } from '../components/Sheet'
import { play } from '../components/sound'
import { ShelterIcon } from '../components/icons'
import { arrowKeys, Button, controlClass, ErrorText, Pill, Segmented, tabStop } from '../components/ui'
import { useGardenMutation } from '../setup/useGardenMutation'
import type { CareEvents } from '../garden/care'
import { count } from '../labels'
import { BedCareSheet, BedQuests, bedSize, PlantingCard, plantingsLabel } from './BedCare'
import { CropMark } from './CropMark'
import { type Grow, StartTrials, TrialBed, TrialPill } from './TrialBed'
import {
  blockIn,
  type Block,
  coldAdvice,
  composing,
  covers,
  findCrops,
  IDLE,
  keyStep,
  type Plan,
  type PlanEvent,
  planStep,
  plantingAt,
  plantsIn,
  refusal,
  shiftAnchor,
  shrinkRefusal,
  type Square,
  spacingLabel,
} from './squares'

// The crops most square-foot beds start with, offered before any search.
const FAVOURITES = ['tomato', 'lettuce', 'radish', 'carrot', 'basil', 'spinach', 'capsicum', 'french-beans', 'garden-pea', 'cucumber', 'zucchini', 'onion']
const START_LABELS = { sow: 'Seeds', plant_out: 'Seedlings' }
const SHOWN = 12

const cropsKey = ['bed-crops']

const squareOf = (target: EventTarget | null): Square | null => {
  const square = target instanceof Element ? target.closest<HTMLElement>('[data-square]') : null
  return square ? { x: Number(square.dataset.x), y: Number(square.dataset.y) } : null
}

export function Squares({
  bed,
  plants,
  block,
  span,
  viewing,
  tall,
  onEvent,
}: {
  bed: FarmBed
  plants: Pick<TodayPlant, 'id' | 'name' | 'model' | 'form' | 'look'>[]
  block: Block | null
  span: number
  viewing: number | null
  // How tall the squares may stand, so they stay in view above the planting form.
  tall: string
  onEvent: (event: PlanEvent) => void
}) {
  const [at, setAt] = useState<Square>({ x: 0, y: 0 })
  const stop = { x: Math.min(at.x, bed.w - 1), y: Math.min(at.y, bed.h - 1) }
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
  const keys = (event: KeyboardEvent<HTMLElement>) => {
    const from = squareOf(event.target)
    const to = from && !event.metaKey && !event.altKey && keyStep(bed, from, `${event.ctrlKey ? 'Control+' : ''}${event.key}`)
    if (!to) return
    event.preventDefault()
    if (event.shiftKey) {
      const anchor = shiftAnchor(bed, block, from, to, span)
      if (!anchor) return
      onEvent({ type: 'press', square: anchor })
      onEvent({ type: 'move', square: to })
      onEvent({ type: 'release' })
    }
    event.currentTarget.querySelector<HTMLElement>(`[data-x="${to.x}"][data-y="${to.y}"]`)?.focus()
  }
  return (
    <div
      role="grid"
      aria-label="Bed squares"
      aria-multiselectable
      className="grid w-full touch-none justify-self-center gap-[3px] rounded-[0.9rem] bg-[#b98d5c] p-[5px] shadow-[inset_0_0_0_2px_#8a5e36] transition-[max-width] duration-300 ease-(--ease-out) select-none motion-reduce:transition-none"
      style={{ gridTemplateColumns: `repeat(${bed.w}, minmax(0, 1fr))`, maxWidth: `calc(${tall} * ${bed.w / bed.h})` }}
      onPointerDown={press}
      onPointerMove={move}
      onPointerUp={() => onEvent({ type: 'release' })}
      // A tap's click comes after the sheet has made room for the planting form, and would land on whatever moved under
      // the finger. The squares take the tap from its pointer events, so its click is cancelled.
      onTouchEnd={(event) => event.preventDefault()}
      onKeyDown={keys}
      onFocus={(event) => {
        const square = squareOf(event.target)
        if (square) setAt(square)
      }}
    >
      {Array.from({ length: bed.h }, (_, y) => (
        <div key={y} role="row" className="contents">
          {Array.from({ length: bed.w }, (_, x) => {
            const square = { x, y }
            const planting = plantingAt(bed, square)
            const plant = planting && plants.find(({ id }) => id === planting.plant_id)
            const chosen = block !== null && covers(block, square)
            const looked = planting !== undefined && planting.plant_id === viewing
            const perSquare = planting ? planting.count / (planting.w * planting.h) : 0
            return (
              <div key={x} role="gridcell" aria-selected={chosen || looked} className="grid" style={{ gridColumn: x + 1, gridRow: y + 1 }}>
                <button
                  type="button"
                  data-square
                  data-x={x}
                  data-y={y}
                  tabIndex={x === stop.x && y === stop.y ? 0 : -1}
                  aria-label={`Row ${y + 1}, column ${x + 1}, ${planting ? (plant?.name ?? 'planted') : 'free'}`}
                  className={
                    'pressable relative aspect-square overflow-hidden rounded-[0.3rem] bg-[#7a5638] bg-[radial-gradient(circle_at_30%_25%,#8d6646,transparent_70%)] ' +
                    (chosen ? 'ring-2 ring-sun ring-offset-1 ring-offset-[#b98d5c] brightness-125' : looked ? 'ring-2 ring-leaf' : '')
                  }
                  onClick={(event) => event.detail === 0 && onEvent({ type: 'pick', square })}
                >
                  {plant && perSquare >= 1 && <CropMark crop={plant} className="absolute inset-0 size-full scale-[1.3]" />}
                  {perSquare > 1 && (
                    <span className="absolute right-[6%] bottom-0 text-[0.625rem] leading-tight font-extrabold text-cream [text-shadow:0_1px_1px_rgb(0_0_0/0.6)]">
                      {perSquare}
                    </span>
                  )}
                </button>
              </div>
            )
          })}
        </div>
      ))}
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
  cold,
  sheltered,
  greenhouse,
  search,
  onCrop,
  onPlanted,
  onCancel,
  onToast,
}: {
  bed: FarmBed
  block: Block
  crop: Crop | undefined
  day: string
  cold: Map<string, ColdCrop>
  sheltered: boolean
  greenhouse: boolean
  search: Ref<HTMLInputElement>
  onCrop: (crop: Crop) => void
  onPlanted: () => void
  onCancel: () => void
} & Pick<CareEvents, 'onToast'>) {
  const crops = useQuery({ queryKey: cropsKey, queryFn: api.bedCrops, staleTime: Infinity })
  const [coldWhenOpened] = useState(cold)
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
  const favourites = FAVOURITES.flatMap((key) => all.filter((one) => one.key === key))
  // The favourites are ordered by the outlook as it stood when the form opened, so an outlook that lands later never
  // moves a tile under the finger.
  const offered = query.trim()
    ? findCrops(all, query).slice(0, SHOWN)
    : [...favourites.filter(({ key }) => !coldWhenOpened.has(key)), ...favourites.filter(({ key }) => coldWhenOpened.has(key))]
  const problem = refusal(bed, block, crop)
  const advice = crop && coldAdvice(crop, cold.get(crop.key), day, { sheltered, greenhouse })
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
        ref={search}
        type="search"
        aria-label="Find a vegetable"
        className={controlClass}
        value={query}
        placeholder="Find a vegetable: okra, methi..."
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' || !query) return
          event.preventDefault()
          event.stopPropagation()
          setQuery('')
        }}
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
            aria-label={`${one.name}, ${spacingLabel(one)}${cold.has(one.key) ? ', the coming nights may be too cold' : ''}`}
            className={
              'pressable flex min-h-11 items-center gap-1.5 rounded-[0.7rem] px-1.5 text-left ring-1 ' +
              (crop?.key === one.key ? 'bg-leaf/12 ring-2 ring-leaf' : 'bg-paper ring-line')
            }
            onClick={() => onCrop(one)}
          >
            <span className="relative size-8 shrink-0 overflow-hidden rounded-[0.4rem] bg-[#7a5638]">
              <CropMark crop={one} className="absolute inset-0 size-full scale-[1.3]" />
              {cold.has(one.key) && (
                <span data-cold className="absolute top-0.5 right-0.5 grid size-3.5 place-items-center rounded-full bg-shield-soft text-shield">
                  <ShelterIcon size={10} />
                </span>
              )}
            </span>
            <span className="line-clamp-2 min-w-0 text-[0.8125rem] leading-tight font-bold hyphens-auto wrap-anywhere">{one.name}</span>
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
        {crop
          ? (problem ?? (
              <>
                {`${count(plantsIn(crop, block), 'plant')}${advice ? '' : `, ${spacingLabel(crop)}`}.`}
                {advice && <span className="text-shield"> {advice}</span>}
              </>
            ))
          : 'Pick what goes in these squares.'}
      </p>
      <Button
        look="primary"
        size="lg"
        className="whitespace-normal!"
        disabled={!crop || problem !== null || plant.isPending || !on}
        onClick={() => crop && plant.mutate(crop)}
      >
        {crop ? `Plant ${crop.name}` : 'Choose a vegetable'}
      </Button>
      <ErrorText error={plant.error} />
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

export function BedSheet({
  bed,
  greenhouse,
  hold,
  onCover,
  onLift,
  onClose,
  onGrow,
  ...care
}: CareEvents & {
  bed: FarmBed
  pot: TodayPot
  quests: Quest[]
  day: string
  timezone: string
  greenhouse: boolean
  hold?: boolean
  onCover?: (cover: Cover) => void
  onLift?: () => void
  onClose: () => void
  onGrow: Grow
}) {
  const { pot, day, onToast } = care
  const outlook = useQuery({ queryKey: keys.outlook, queryFn: api.outlook })
  const cold = new Map(outlook.data?.cold.map((one) => [one.key, one]))
  const [plan, send] = useReducer((state: Plan, event: PlanEvent) => planStep(bed, state, event), IDLE)
  const [more, setMore] = useState(false)
  const [sizing, setSizing] = useState(false)
  const [crop, setCrop] = useState<Crop>()
  const planted = bed.plantings.length > 0
  const planning = composing(plan)
  const block = blockIn(bed, plan, crop?.span ?? 1)
  const squares = useRef<HTMLElement>(null)
  const search = useRef<HTMLInputElement>(null)
  const fromKeys = useRef(false)
  // A free square picked from the keyboard hands it on to the crop search, and a form opened from the keyboard gives
  // it back to the square it was on when it closes.
  const choose = (event: PlanEvent) => {
    if (event.type !== 'pick' || plantingAt(bed, event.square)) return send(event)
    flushSync(() => send(event))
    search.current?.focus()
  }
  const clear = () => {
    send({ type: 'clear' })
    setCrop(undefined)
    if (fromKeys.current) squares.current?.querySelector<HTMLElement>('[data-square][tabindex="0"]')?.focus({ preventScroll: true })
  }
  const viewing = plan.kind === 'viewing' ? pot.plants.find(({ id }) => id === plan.plantId) : undefined
  const subtitle = (
    <div className="flex flex-wrap gap-1.5">
      {bed.trial && <TrialPill />}
      <Pill className="bg-coin-soft text-wood">{bedSize(bed)}</Pill>
      <Pill className="bg-leaf/12 text-leaf-deep">{bed.trial ? count(bed.trial.plantings.length, 'trial') : plantingsLabel(bed)}</Pill>
    </div>
  )
  if (bed.trial)
    return (
      <Sheet title={bed.name} subtitle={subtitle} snap hold={hold} onCover={onCover} onLift={onLift} onClose={onClose}>
        <TrialBed bed={bed} trial={bed.trial} day={day} onGrow={onGrow} />
      </Sheet>
    )
  return (
    <Sheet title={bed.name} subtitle={subtitle} snap hold={hold} onCover={onCover} onLift={onLift} onClose={onClose}>
      {/* On a phone, Chrome's scroll anchoring moved the planting form under the finger as a tap began, so the tap
          landed on whatever slid beneath it. Nothing in the bed sheet anchors its scroll.
          Esc while squares are being planted lets go of them, and leaves the sheet open. */}
      <div
        className="grid content-start gap-4 [overflow-anchor:none]"
        onKeyDown={(event) => {
          if (!planning || event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          clear()
        }}
      >
        {!planning && pot.plants.length > 0 && <BedQuests pot={pot} quests={care.quests} onToast={onToast} onPaid={care.onPaid} />}
        <section
          ref={squares}
          aria-label="Plan the bed"
          className="grid gap-2"
          onKeyDown={() => (fromKeys.current = true)}
          onPointerDown={() => (fromKeys.current = false)}
        >
          <Squares bed={bed} plants={pot.plants} block={block} span={crop?.span ?? 1} viewing={viewing?.id ?? null} tall={planning ? '9rem' : '22rem'} onEvent={choose} />
          {!planning && (
            <p className="text-sm text-ink-soft">
              {planted ? 'Tap a crop to see it, or drag over free squares to plant.' : 'Tap a square, or drag across several, to plant it.'}
            </p>
          )}
        </section>
        {planning && block && (
          <PlantForm
            bed={bed}
            block={block}
            crop={crop}
            day={day}
            cold={cold}
            sheltered={pot.sheltered}
            greenhouse={greenhouse}
            search={search}
            onCrop={setCrop}
            onPlanted={clear}
            onCancel={clear}
            onToast={onToast}
          />
        )}
        {viewing && <PlantingCard bed={bed} pot={pot} plant={viewing} onToast={onToast} />}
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
        {!planning && !planted && <StartTrials bed={bed} />}
        {more && <BedCareSheet bed={bed} {...care} onClose={() => setMore(false)} />}
      </div>
    </Sheet>
  )
}
