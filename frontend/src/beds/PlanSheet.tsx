import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type Ref, useEffect, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { Crop, FarmBed, Grown, PlanItem } from '../api/types'
import { Sheet, useSheetRaise } from '../components/Sheet'
import { Button, ErrorText, Pill, Segmented } from '../components/ui'
import type { CareEvents } from '../garden/care'
import { count } from '../labels'
import { bedSize } from './BedCare'
import { Squares } from './BedSheet'
import { CropMark } from './CropMark'
import { CropPicker, useCrops } from './CropPicker'
import { type PlanSeason, plannedBed, rotationLine, sameFamily, seasonName, seasonTitle } from './plan'
import { blockIn, type Block, composing, IDLE, type PlanEvent, planStep, plantingAt, plantsIn, refusal, spacingLabel } from './squares'

type Events = Pick<CareEvents, 'onToast'>

function PlanForm({
  bed,
  season,
  block,
  crop,
  repeat,
  search,
  onCrop,
  onDone,
  onToast,
}: Events & {
  bed: FarmBed
  season: PlanSeason
  block: Block
  crop: Crop | undefined
  repeat: { grown: Grown; source: string } | undefined
  search: Ref<HTMLInputElement>
  onCrop: (crop: Crop) => void
  onDone: () => void
}) {
  const client = useQueryClient()
  const raise = useSheetRaise()
  useEffect(raise, [raise])
  const add = useMutation({
    mutationFn: (chosen: Crop) => api.planItem(season.key, { decoration_id: bed.decoration_id, catalogue_key: chosen.key, ...block }),
    onSuccess: (item, chosen) => {
      onToast(`${chosen.name} planned for ${seasonName(season).toLowerCase()}: ${count(item.count, 'plant')}.`)
      onDone()
      return client.invalidateQueries({ queryKey: keys.plans })
    },
  })
  const problem = refusal(bed, block, crop, 'Some of those squares are already in the plan.')
  return (
    <section aria-label="Plan these squares" className="grid gap-2.5 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <div className="flex min-h-9 items-center justify-between gap-2">
        <p className="font-extrabold">
          Plan {count(block.w * block.h, 'square')} ({block.w} x {block.h} ft)
        </p>
        <Button size="sm" look="quiet" onClick={onDone}>
          Cancel
        </Button>
      </div>
      <CropPicker crop={crop} search={search} onCrop={onCrop} />
      <p className="min-h-5 text-sm font-semibold text-ink-soft">
        {crop ? (problem ?? `${count(plantsIn(crop, block), 'plant')}, ${spacingLabel(crop)}.`) : 'Pick what will grow in these squares.'}
      </p>
      {repeat && (
        <p className="-mt-1 text-sm text-ink-soft">
          {rotationLine(repeat.grown, season)}{' '}
          <a href={repeat.source} target="_blank" rel="noopener noreferrer" className="font-bold text-leaf-deep underline underline-offset-2">
            Why rotate
          </a>
        </p>
      )}
      <Button look="primary" size="lg" className="whitespace-normal!" disabled={!crop || problem !== null || add.isPending} onClick={() => crop && add.mutate(crop)}>
        {crop ? `Add ${crop.name} to the plan` : 'Choose a vegetable'}
      </Button>
      <ErrorText error={add.error} />
    </section>
  )
}

function PlannedCard({ item, crop, onGone }: { item: PlanItem; crop: Crop | undefined; onGone: () => void }) {
  const client = useQueryClient()
  const remove = useMutation({
    mutationFn: () => api.unplanItem(item.id),
    onSuccess: () => {
      onGone()
      return client.invalidateQueries({ queryKey: keys.plans })
    },
  })
  const name = crop?.name ?? item.catalogue_key
  return (
    <section aria-label={name} className="grid gap-2.5 rounded-card bg-cream p-3.5 shadow-chip ring-1 ring-line">
      <div className="flex items-center gap-3">
        {crop && (
          <span className="relative size-10 shrink-0 overflow-hidden rounded-[0.55rem] bg-[#7a5638]">
            <CropMark crop={crop} className="absolute inset-0 size-full scale-[1.3]" />
          </span>
        )}
        <div className="grid min-w-0 leading-tight">
          <p className="font-extrabold">{name}</p>
          <p className="text-sm text-ink-soft">
            {count(item.count, 'plant')} over {item.w} x {item.h} ft
          </p>
        </div>
      </div>
      <Button size="sm" className="justify-self-start" disabled={remove.isPending} onClick={() => remove.mutate()}>
        Take out of the plan
      </Button>
      <ErrorText error={remove.error} />
    </section>
  )
}

// A coming season's crops for one bed, laid out on its squares as planting lays them out. The plan is his intention
// only: nothing here plants, waters or counts what is left to do.
export function PlanSheet({ bed, onClose, onToast }: Events & { bed: FarmBed; onClose: () => void }) {
  const plans = useQuery({ queryKey: keys.plans, queryFn: api.plans })
  const crops = useCrops()
  const seasons = plans.data?.seasons ?? []
  const [picked, setPicked] = useState<string>()
  const season = seasons.find(({ key }) => key === picked) ?? seasons[1] ?? seasons[0]
  const items = plans.data?.items.filter((item) => item.season === season?.key) ?? []
  const planned = plannedBed(bed, items)
  const cropOf = (key: string) => crops.data?.find((one) => one.key === key)
  const plants = items.flatMap((item) => {
    const crop = cropOf(item.catalogue_key)
    return crop ? [{ ...crop, id: item.id }] : []
  })
  const [plan, send] = useReducer((state: ReturnType<typeof planStep>, event: PlanEvent) => planStep(planned, state, event), IDLE)
  const [crop, setCrop] = useState<Crop>()
  const search = useRef<HTMLInputElement>(null)
  const choosing = composing(plan)
  const block = blockIn(planned, plan, crop?.span ?? 1)
  const rotation = plans.data?.rotation
  const grown = season && block && crop && rotation ? sameFamily(rotation, season, bed.decoration_id, block, crop.family) : undefined
  const viewing = plan.kind === 'viewing' ? items.find(({ id }) => id === plan.plantId) : undefined
  const clear = () => {
    send({ type: 'clear' })
    setCrop(undefined)
  }
  const choose = (event: PlanEvent) => {
    if (event.type !== 'pick' || plantingAt(planned, event.square)) return send(event)
    flushSync(() => send(event))
    search.current?.focus()
  }
  return (
    <Sheet title={`Plan for ${bed.name}`} subtitle={
        <div className="flex flex-wrap gap-1.5">
          <Pill className="bg-coin-soft text-wood">{bedSize(bed)}</Pill>
        </div>
      } snap onClose={onClose}>
      <div
        className="grid content-start gap-4 [overflow-anchor:none]"
        onKeyDown={(event) => {
          if (!choosing || event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          clear()
        }}
      >
        {season && (
          <>
            <Segmented
              label="Season"
              value={season.key}
              options={Object.fromEntries(seasons.map((one) => [one.key, seasonName(one)]))}
              onChange={(key) => {
                setPicked(key)
                clear()
              }}
            />
            <section aria-label="Plan the bed" className="grid gap-2">
              <p className="font-display text-lg font-semibold">{seasonTitle(season)}</p>
              <Squares
                bed={planned}
                plants={plants}
                block={block}
                span={crop?.span ?? 1}
                viewing={viewing?.id ?? null}
                tall={choosing ? '9rem' : '22rem'}
                onEvent={choose}
              />
              {!choosing && (
                <p className="text-sm text-ink-soft">
                  {items.length ? 'Tap a planned crop to see it, or drag over free squares to add one.' : 'Drag over the squares to plan what grows there.'}
                </p>
              )}
            </section>
          </>
        )}
        {season && choosing && block && <PlanForm bed={planned} season={season} block={block} crop={crop} repeat={grown && rotation && { grown, source: rotation.source }} search={search} onCrop={setCrop} onDone={clear} onToast={onToast} />}
        {viewing && <PlannedCard item={viewing} crop={cropOf(viewing.catalogue_key)} onGone={clear} />}
        <ErrorText error={plans.error} />
      </div>
    </Sheet>
  )
}
