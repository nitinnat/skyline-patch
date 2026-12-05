import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api, ApiError } from '../api/client'
import { invalidateGarden, useGarden } from '../api/queries'
import type { CataloguePlant, Light, Plant, PlantSource, PotSize, Stage } from '../api/types'
import { Sheet } from '../components/Sheet'
import { Button, ErrorText } from '../components/ui'
import { count, LIGHT_LABELS, SIZE_LABELS, spot, STAGE_LABELS } from '../labels'
import { MinusIcon, PlusIcon, SearchIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import type { PlantLook } from '../world/types'
import { Chips } from './controls'
import { type Rect, unless409 } from './footprint'
import { useSettled } from './PlaceSearch'

export type PickerTarget = ({ kind: 'spot' } & Rect) | { kind: 'pot'; potId: number } | { kind: 'several' }

interface Pending {
  source: PlantSource
  name: string
  scientific?: string
  plant?: Pick<Choice, 'model' | 'form' | 'look'>
  light: Light | null
}

interface Choice {
  key: string
  name: string
  scientific_name?: string
  light: Light | null
  model: string | null
  form: string
  look: PlantLook | null
}

const NO_ROOM = "There isn't room for all of these here. Choose fewer, or make the area bigger."

function titleFor(target: PickerTarget) {
  if (target.kind === 'pot') return 'Add a plant to this pot'
  if (target.kind === 'several') return 'Add several'
  const at = `Plant at ${spot(target.x, target.y)}`
  return target.w * target.h > 1 ? `${at}, ${target.w} by ${target.h} feet` : at
}

function Row({
  name,
  scientific,
  plant,
  stage,
  light,
  chosen,
  disabled,
  onPick,
}: {
  name: string
  scientific?: string
  plant?: Pick<Choice, 'model' | 'form' | 'look'>
  stage: Stage
  light: Light | null
  chosen?: number
  disabled: boolean
  onPick: () => void
}) {
  return (
    <li>
      <button
        type="button"
        disabled={disabled}
        className={
          'pressable flex min-h-16 w-full items-center gap-3 rounded-card p-1.5 pr-3 text-left ring-1 disabled:opacity-50 ' +
          (chosen ? 'bg-leaf-soft ring-leaf/50' : 'bg-cream shadow-chip ring-line hover:bg-white')
        }
        onClick={onPick}
      >
        <PlantThumb plants={plant ? [{ ...plant, stage }] : []} className="size-14 rounded-[0.9rem]" />
        <span className="grid min-w-0 flex-1">
          <span className="truncate font-extrabold">{name}</span>
          {scientific && <span className="truncate text-xs text-ink-soft italic">{scientific}</span>}
        </span>
        {light && (
          <span className="shrink-0 rounded-full bg-sun-soft px-2 py-1 text-[0.6875rem] font-bold text-[#7a5408]">
            {LIGHT_LABELS[light]}
          </span>
        )}
        {chosen ? (
          <span className="tabular grid size-7 shrink-0 place-items-center rounded-full bg-leaf text-sm font-extrabold text-white animate-pop motion-reduce:animate-none">
            {chosen}
          </span>
        ) : null}
      </button>
    </li>
  )
}

function useRecent(): Choice[] {
  const garden = useGarden().data
  const plants = (garden?.areas ?? []).flatMap(({ pots }) => pots.flatMap(({ plants }) => plants))
  const seen = new Set<string>()
  const recent: Choice[] = []
  for (const { profile } of plants.sort((a, b) => b.id - a.id)) {
    if (!profile.catalogue_key || seen.has(profile.catalogue_key)) continue
    seen.add(profile.catalogue_key)
    recent.push({ ...profile, key: profile.catalogue_key, name: profile.display_name })
  }
  return recent.slice(0, 8)
}

export function PlantPicker({
  areaId,
  target,
  onClose,
  onAdded,
}: {
  areaId: number
  target: PickerTarget
  onClose: () => void
  onAdded: (plant?: Plant) => void
}) {
  const client = useQueryClient()
  const [term, setTerm] = useState('')
  const [stage, setStage] = useState<Stage>('growing')
  const [size, setSize] = useState<PotSize>(target.kind === 'spot' && target.w >= 2 && target.h >= 2 ? 'L' : 'M')
  const [pending, setPending] = useState<Pending>()
  const [online, setOnline] = useState('')
  const [basket, setBasket] = useState<{ plant: Choice; count: number }[]>([])
  const [potId, setPotId] = useState(target.kind === 'pot' ? target.potId : undefined)
  const recent = useRecent()
  const q = useSettled(term.trim(), 250)
  const several = target.kind === 'several'
  const found = useQuery({
    queryKey: ['catalogue', q],
    queryFn: () => api.searchCatalogue(q),
    enabled: q !== '',
    placeholderData: keepPreviousData,
  })
  const lookup = useQuery({
    queryKey: ['plant-search', online],
    queryFn: () => api.searchOnline(online),
    enabled: online !== '' && online === q,
    retry: false,
  })
  const [emptyPot, setEmptyPot] = useState<number>()
  const add = useMutation({
    mutationFn: async (source: PlantSource) => {
      let id = potId
      if (id === undefined && target.kind === 'spot') {
        id = (await api.createPot(areaId, { x: target.x, y: target.y, w: target.w, h: target.h, size })).id
        setEmptyPot(id)
      }
      if (id === undefined) throw new Error('Choose where the plant goes first.')
      setPotId(id)
      const plant = await api.addPlant(id, { ...source, stage })
      setEmptyPot(undefined)
      return plant
    },
    onSettled: () => invalidateGarden(client),
    onSuccess: onAdded,
  })
  // A pot made for this spot whose plant then failed to save is taken away again when the picker closes, so a
  // cancelled planting leaves no empty pot behind.
  const close = () => {
    if (emptyPot === undefined) return onClose()
    api
      .deletePot(emptyPot)
      .catch((error: unknown) => console.error('[plant-picker] could not remove the empty pot', error))
      .finally(() => invalidateGarden(client))
    onClose()
  }
  const place = useMutation({
    mutationFn: () =>
      api.plantMany(
        areaId,
        basket.map(({ plant, count }) => ({ catalogue_key: plant.key, stage, size, count })),
      ),
    onSuccess: async () => {
      await invalidateGarden(client)
      onAdded()
    },
  })
  const busy = add.isPending || place.isPending
  const total = basket.reduce((sum, item) => sum + item.count, 0)

  const choose = (plant: Choice, step = 1) =>
    setBasket((items) => {
      const known = items.some((item) => item.plant.key === plant.key)
      const next = known
        ? items.map((item) => (item.plant.key === plant.key ? { ...item, count: item.count + step } : item))
        : [...items, { plant, count: step }]
      return next.filter((item) => item.count > 0)
    })
  const pick = (plant: Choice) =>
    several
      ? choose(plant)
      : setPending({
          source: { catalogue_key: plant.key },
          name: plant.name,
          scientific: plant.scientific_name,
          plant,
          light: plant.light,
        })
  const row = (plant: Choice) => (
    <Row
      key={plant.key}
      name={plant.name}
      scientific={plant.scientific_name}
      plant={plant}
      stage={stage}
      light={plant.light}
      chosen={basket.find((item) => item.plant.key === plant.key)?.count}
      disabled={busy}
      onPick={() => pick(plant)}
    />
  )
  const results: CataloguePlant[] = q && found.data ? found.data : []
  const offline = lookup.error instanceof ApiError && lookup.error.status === 503

  if (pending)
    return (
      <Sheet title={titleFor(target)} close="Cancel" onClose={close}>
        <div className="grid justify-items-center gap-3 rounded-card bg-cream p-4 text-center shadow-card ring-1 ring-line">
          <PlantThumb
            plants={pending.plant ? [{ ...pending.plant, stage }] : []}
            size={target.kind === 'pot' ? null : size}
            className="size-36 rounded-[1.5rem]"
          />
          <div className="grid gap-0.5">
            <p className="font-display text-2xl font-semibold">{pending.name}</p>
            {pending.scientific && <p className="text-sm text-ink-soft italic">{pending.scientific}</p>}
          </div>
          {pending.light && (
            <span className="rounded-full bg-sun-soft px-2.5 py-1 text-xs font-bold text-[#7a5408]">
              {LIGHT_LABELS[pending.light]}
            </span>
          )}
          {'scientific_name' in pending.source && (
            <p className="text-sm text-ink-soft">Found online: its care numbers will be estimates you can check.</p>
          )}
          {'name' in pending.source && <p className="text-sm text-ink-soft">It goes in with standard care numbers.</p>}
        </div>
        <Chips label="Stage" options={STAGE_LABELS} value={stage} disabled={busy} onChange={setStage} />
        {target.kind !== 'pot' && (
          <Chips label="Pot size" options={SIZE_LABELS} value={size} disabled={busy} onChange={setSize} />
        )}
        <ErrorText error={add.error} />
        <div className="grid grid-cols-[auto_1fr] gap-2">
          <Button
            look="ghost"
            size="lg"
            disabled={busy}
            onClick={() => {
              add.reset()
              setPending(undefined)
            }}
          >
            Back
          </Button>
          <Button look="primary" size="lg" disabled={busy} onClick={() => add.mutate(pending.source)}>
            {add.isPending ? 'Planting...' : 'Plant it'}
          </Button>
        </div>
      </Sheet>
    )

  return (
    <Sheet title={titleFor(target)} close="Cancel" onClose={close}>
      <label className="relative grid">
        <span className="sr-only">Search plants</span>
        <SearchIcon
          size={20}
          className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-soft"
        />
        <input
          type="search"
          placeholder="Tulsi, tomato, money plant..."
          autoComplete="off"
          enterKeyHint="search"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          className="min-h-13 w-full rounded-full bg-cream pr-4 pl-11 text-base font-semibold ring-1 ring-line outline-none placeholder:font-normal placeholder:text-ink-soft/60 focus:ring-2 focus:ring-leaf/60"
        />
      </label>
      {several && (
        <>
          <Chips label="Stage" options={STAGE_LABELS} value={stage} disabled={busy} onChange={setStage} />
          <Chips label="Pot size" options={SIZE_LABELS} value={size} disabled={busy} onChange={setSize} />
        </>
      )}
      {several && !basket.length && (
        <p className="text-sm text-ink-soft">Tap plants to choose them. Tap again for one more.</p>
      )}
      <ErrorText error={add.error} />
      {!q ? (
        recent.length > 0 && (
          <section className="grid gap-2">
            <h4 className="text-lg font-semibold">Recently added</h4>
            <ul aria-label="Recently added" className="grid gap-2">
              {recent.map(row)}
            </ul>
          </section>
        )
      ) : (
        <>
          {found.isFetching && !found.data && <p role="status">Searching...</p>}
          <ErrorText error={found.error} />
          {found.data && !results.length && <p>Nothing in the catalogue matches "{q}".</p>}
          <ul aria-label="Plants" className="grid gap-2">
            {results.map(row)}
          </ul>
          {!several && found.data && online !== q && (
            <Button look="ghost" className="justify-start! text-leaf-deep" disabled={busy} onClick={() => setOnline(q)}>
              <SearchIcon size={18} />
              Not here? Search online for "{q}"
            </Button>
          )}
          {online === q && (
            <section className="grid gap-2">
              {lookup.isFetching && <p role="status">Searching online...</p>}
              {offline ? (
                <>
                  <p>The online search can't be reached right now.</p>
                  <Button disabled={busy} onClick={() => setPending({ source: { name: q }, name: q, light: null })}>
                    Add "{q}" with standard numbers
                  </Button>
                </>
              ) : (
                <ErrorText error={lookup.error} />
              )}
              {lookup.data &&
                (lookup.data.length ? (
                  <>
                    <h4 className="text-lg font-semibold">Found online</h4>
                    <p className="text-sm">Pick the right one. Its care numbers will be estimates you can check.</p>
                    <ul aria-label="Found online" className="grid gap-2">
                      {lookup.data.map(({ common_name, scientific_name, inat_id }) => (
                        <Row
                          key={inat_id}
                          name={common_name ?? scientific_name}
                          scientific={common_name ? scientific_name : undefined}
                          stage={stage}
                          light={null}
                          disabled={busy}
                          onPick={() =>
                            setPending({
                              source: { scientific_name, common_name, inat_id },
                              name: common_name ?? scientific_name,
                              scientific: common_name ? scientific_name : undefined,
                              light: null,
                            })
                          }
                        />
                      ))}
                    </ul>
                  </>
                ) : (
                  <p>Nothing found online by that name either.</p>
                ))}
            </section>
          )}
        </>
      )}
      {several && basket.length > 0 && (
        <div className="sticky -bottom-[calc(1.5rem+env(safe-area-inset-bottom))] z-10 -mx-5 -mb-[calc(1.5rem+env(safe-area-inset-bottom))] grid gap-2 border-t border-line bg-paper/95 px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-[0_-8px_20px_rgb(47_37_32/0.08)] backdrop-blur-md">
          <ul aria-label="Chosen plants" className="flex gap-2 overflow-x-auto" data-base-ui-swipe-ignore="x">
            {basket.map(({ plant, count: n }) => (
              <li
                key={plant.key}
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-leaf-soft py-1 pr-1 pl-3 ring-1 ring-leaf/30"
              >
                <span className="text-sm font-extrabold">{plant.name}</span>
                <Button
                  aria-label={`One less ${plant.name}`}
                  size="sm"
                  className="size-9 rounded-full! px-0"
                  onClick={() => choose(plant, -1)}
                >
                  <MinusIcon size={16} />
                </Button>
                <output className="tabular w-5 text-center font-extrabold">{n}</output>
                <Button
                  aria-label={`One more ${plant.name}`}
                  size="sm"
                  className="size-9 rounded-full! px-0"
                  onClick={() => choose(plant)}
                >
                  <PlusIcon size={16} />
                </Button>
              </li>
            ))}
          </ul>
          <Button look="primary" size="lg" disabled={busy} onClick={() => place.mutate()}>
            Place {count(total, 'plant')}
          </Button>
          <ErrorText error={unless409(place.error, NO_ROOM)} />
        </div>
      )}
    </Sheet>
  )
}
