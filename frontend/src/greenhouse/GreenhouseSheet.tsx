import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useReducer, useRef, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import { invalidateCoinsAndQuests, keys, useSeedTin } from '../api/queries'
import type { CataloguePlant, Crop, FarmBed, Greenhouse, SeedPacket, Sowing, SowingPhase, TodayOut, TodayPlant, Tray } from '../api/types'
import { flashBed } from '../beds/bedFlash'
import { Squares } from '../beds/BedSheet'
import { type Block, blockIn, IDLE, type Plan, type PlanEvent, planStep, plantsIn, refusal, spacingLabel } from '../beds/squares'
import { DropIcon, GreenhouseIcon, MinusIcon, PlusIcon, SearchIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon, useSheetRaise } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText, Field } from '../components/ui'
import { count, plantNames, SIZE_LABELS } from '../labels'
import { FADE_BELOW, useMoreBelow } from './moreBelow'
import { bedChoices, potChoices } from './potUp'
import { FromTin, keeps, packetName, SeedTin } from './SeedTin'
import { EMPTY_TINT, freeRun, PHASE_TINTS, plantedOutLine, sowingLines, whereTo } from './sowings'

const shortDay = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
type Spacing = Pick<Crop, 'per_square' | 'span'>
type PlantedOut = { bed: FarmBed; planted: number; left: number }
// Enough seeds to choose from while the sowing form stays on a phone's screen.
const SEED_HITS = 8
const KEY = [
  ['Empty', EMPTY_TINT],
  ['Sown', PHASE_TINTS.sown],
  ['Up', PHASE_TINTS.sprouted],
  ['Ready', PHASE_TINTS.ready],
]

// The cells seedlings were just planted out from, and how far they had come.
type Lifted = { tray: number; first: number; cells: number; phase: SowingPhase }

// The tray's cells in rows, each tinted by what is sown in it and how far it has come, with a key to the tints. Cells
// just planted out from are brought into view, and their seedlings lift out of them one after another.
function Cells({ tray, greenhouse, lifted }: { tray: Tray; greenhouse: Greenhouse; lifted: Lifted | null }) {
  const sownIn = (at: number) => tray.sowings.find(({ first_cell, cells }) => at >= first_cell && at < first_cell + cells)
  const grid = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (lifted) grid.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [lifted])
  return (
    <div className="grid gap-1.5">
      <div ref={grid} className="grid gap-0.5 rounded-[0.6rem] bg-[#2f3331] p-1" style={{ gridTemplateColumns: `repeat(${greenhouse.columns}, 1fr)` }} aria-hidden>
        {Array.from({ length: greenhouse.cells }, (_, at) => {
          const sown = sownIn(at)
          const out = lifted ? at - lifted.first : -1
          return (
            <span key={at} className={`relative aspect-square rounded-[0.2rem] ${sown ? PHASE_TINTS[sown.phase] : EMPTY_TINT}`}>
              {lifted && out >= 0 && out < lifted.cells && (
                <span
                  data-lifting
                  className={`absolute inset-0 rounded-[inherit] ${PHASE_TINTS[lifted.phase]} animate-[lift-off_600ms_var(--ease-out)_both] motion-reduce:hidden`}
                  style={{ animationDelay: `${200 + out * 70}ms` }}
                />
              )}
            </span>
          )
        })}
      </div>
      <ul aria-label="What the colours mean" className="flex flex-wrap gap-x-3 gap-y-1 px-0.5 text-xs font-bold text-ink-soft">
        {KEY.map(([label, tint]) => (
          <li key={label} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-[0.15rem] ring-1 ring-black/10 ${tint}`} aria-hidden />
            {label}
          </li>
        ))}
      </ul>
    </div>
  )
}

function SowForm({ tray, greenhouse, today, onDone }: { tray: Tray; greenhouse: Greenhouse; today: string; onDone: () => void }) {
  const client = useQueryClient()
  const [query, setQuery] = useState('')
  const [chosen, setChosen] = useState<CataloguePlant | SeedPacket | null>(null)
  const packets = useSeedTin().data ?? []
  const [variety, setVariety] = useState('')
  const most = freeRun(tray.sowings, greenhouse.cells)
  const [cells, setCells] = useState(Math.min(6, most))
  const [day, setDay] = useState(today)
  const found = useQuery({
    queryKey: ['catalogue', 'seeds', query],
    queryFn: () => api.searchCatalogue(query, { limit: SEED_HITS }),
    enabled: query.trim().length > 1 && !chosen,
    placeholderData: keepPreviousData,
  })
  const hits = useMoreBelow<HTMLUListElement>(found.data?.length ?? 0)
  const sow = useMutation({
    mutationFn: (seed: CataloguePlant | SeedPacket) =>
      api.sow(tray.id, {
        ...('log_id' in seed ? { packet: seed.log_id } : { catalogue_key: seed.key }),
        variety: variety.trim() || null,
        cells,
        sown_on: day,
      }),
    onSuccess: () => {
      play('plant')
      onDone()
      return Promise.all([invalidateCoinsAndQuests(client), client.invalidateQueries({ queryKey: keys.seedTin })])
    },
    onError: () => play('deny'),
  })
  if (!chosen)
    return (
      <div className="grid gap-2">
        <label className="flex items-center gap-2 rounded-full bg-white px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-leaf/60">
          <SearchIcon size={18} className="text-ink-soft" />
          <input
            autoFocus
            aria-label="Search for the seeds you sowed"
            placeholder="Tomato, basil, lettuce..."
            className="min-h-11 flex-1 bg-transparent font-semibold outline-none"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {!query.trim() && packets.length > 0 && <FromTin packets={packets} onChoose={setChosen} />}
        <ul {...hits} aria-label="Seeds" className={`grid max-h-56 gap-1.5 overflow-y-auto px-0.5 pt-0.5 pb-1.5 ${FADE_BELOW}`}>
          {found.data?.map((plant) => (
            <li key={plant.key}>
              <button
                type="button"
                className="pressable flex min-h-11 w-full items-center rounded-card bg-cream px-3 text-left font-extrabold shadow-chip ring-1 ring-line"
                onClick={() => setChosen(plant)}
              >
                {plant.name}
                <span className="ml-2 truncate text-xs font-semibold text-ink-soft italic">{plant.scientific_name}</span>
              </button>
            </li>
          ))}
        </ul>
        <Button look="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
      </div>
    )
  return (
    <form
      className="grid gap-2.5"
      onSubmit={(event) => {
        event.preventDefault()
        sow.mutate(chosen)
      }}
    >
      {'log_id' in chosen ? (
        <p className="grid gap-0.5">
          <span className="font-extrabold">{`${packetName(chosen)} seed from your tin`}</span>
          <span className="text-xs font-bold text-ink-soft">
            {[`Saved ${chosen.saved_on.slice(0, 4)}`, keeps(chosen)].filter(Boolean).join(' · ')}
          </span>
        </p>
      ) : (
        <p className="font-extrabold">{chosen.name}</p>
      )}
      <Field label="Variety (optional)" value={variety} maxLength={100} onChange={(event) => setVariety(event.target.value)} />
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-bold">Cells</span>
        <div className="flex items-center gap-2">
          <Button size="sm" aria-label="Fewer cells" disabled={cells <= 1} onClick={() => setCells(cells - 1)}>
            <MinusIcon size={16} />
          </Button>
          <span className="tabular w-8 text-center font-extrabold" aria-live="polite">
            {cells}
          </span>
          <Button size="sm" aria-label="More cells" disabled={cells >= most} onClick={() => setCells(cells + 1)}>
            <PlusIcon size={16} />
          </Button>
        </div>
      </div>
      <Field label="Sown on" type="date" value={day} max={today} required onChange={(event) => setDay(event.target.value)} />
      <ErrorText error={sow.error} />
      <div className="flex justify-end gap-2">
        <Button look="ghost" size="sm" onClick={() => setChosen(null)}>
          Back
        </Button>
        <Button look="primary" size="sm" type="submit" disabled={sow.isPending}>
          {`Sow ${count(cells, 'cell')}`}
        </Button>
      </div>
    </form>
  )
}

// A vegetable bed's squares for seedlings to plant out in, chosen as the bed sheet chooses them. Squares that take
// fewer than were sown leave the rest in the tray.
function PlantOut({
  sowing,
  spacing,
  bed,
  plants,
  onBack,
  onOut,
}: { sowing: Sowing; spacing: Spacing; bed: FarmBed; plants: TodayPlant[]; onBack: () => void; onOut: (out: PlantedOut) => void }) {
  const client = useQueryClient()
  const [plan, send] = useReducer((state: Plan, event: PlanEvent) => planStep(bed, state, event), IDLE)
  const block = blockIn(bed, plan, spacing.span)
  const raise = useSheetRaise()
  useEffect(raise, [raise])
  const plantOut = useMutation({
    mutationFn: (chosen: Block) => api.plantOut(sowing.plant_id, { decoration_id: bed.decoration_id, ...chosen }),
    onSuccess: ({ planted, left }) => {
      play('plant')
      onOut({ bed, planted, left })
      return invalidateCoinsAndQuests(client)
    },
    onError: () => play('deny'),
  })
  const problem = block && refusal(bed, block, { name: sowing.name, span: spacing.span })
  const going = block ? Math.min(sowing.cells, plantsIn(spacing, block)) : 0
  const left = sowing.cells - going
  return (
    <section aria-label={`Plant out in the ${bed.name}`} className="grid gap-2">
      <Squares bed={bed} plants={plants} block={block} span={spacing.span} viewing={null} tall="10rem" onEvent={send} />
      <p className="min-h-5 text-sm font-semibold text-ink-soft">
        {!block
          ? `Tap a square, or drag across several: ${spacingLabel(spacing)}.`
          : (problem ?? `${count(going, 'seedling')} of ${sowing.cells} go in${left ? `, ${left} stay in the tray` : ''}.`)}
      </p>
      <ErrorText error={plantOut.error} />
      <div className="flex justify-end gap-2">
        <Button look="ghost" size="sm" onClick={onBack}>
          Back
        </Button>
        <Button look="primary" size="sm" disabled={!block || problem !== null || plantOut.isPending} onClick={() => block && plantOut.mutate(block)}>
          {block && !problem ? `Plant out ${count(going, 'seedling')}` : 'Plant out'}
        </Button>
      </div>
    </section>
  )
}

// Where a seedling can move on to: the vegetable beds it grows in, then the garden's own pots, those that suit it
// first, each saying why.
function PotPicker({
  sowing,
  today,
  beds,
  onOut,
  onDone,
}: { sowing: Sowing; today: TodayOut | undefined; beds: FarmBed[]; onOut: (out: PlantedOut) => void; onDone: () => void }) {
  const client = useQueryClient()
  const [bed, setBed] = useState<FarmBed | null>(null)
  const potUp = useMutation({
    mutationFn: (potId: number) => api.potUp(sowing.plant_id, potId),
    onSuccess: () => {
      play('plant')
      onDone()
      return invalidateCoinsAndQuests(client)
    },
    onError: () => play('deny'),
  })
  const shown = useRef<HTMLDivElement>(null)
  useEffect(() => {
    shown.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [bed])
  const areas = today?.areas ?? []
  const choices = potChoices(sowing, areas, beds.map(({ area_id }) => area_id))
  const spacing = sowing.spacing
  const outs = spacing ? bedChoices(spacing, beds) : []
  const list = useMoreBelow<HTMLUListElement>(choices.length)
  if (bed && spacing)
    return (
      <div ref={shown} className="grid gap-2 rounded-card bg-white/70 p-2.5 ring-1 ring-line">
        <p className="text-sm font-bold">{`Which squares of the ${bed.name}?`}</p>
        <PlantOut
          sowing={sowing}
          spacing={spacing}
          bed={bed}
          plants={areas.find(({ id }) => id === bed.area_id)?.pots[0]?.plants ?? []}
          onBack={() => setBed(null)}
          onOut={onOut}
        />
      </div>
    )
  return (
    <div ref={shown} className="grid gap-2 rounded-card bg-white/70 p-2.5 ring-1 ring-line">
      <p className="font-extrabold">{whereTo(sowing)}</p>
      {spacing && outs.length > 0 && (
        <>
          <p className="text-xs font-semibold text-ink-soft">{`Into a vegetable bed's free squares, ${spacingLabel(spacing)}.`}</p>
          <ul aria-label="Beds to plant it out in" className="grid gap-1.5">
            {outs.map(({ bed: one, room, free }) => (
              <li key={one.decoration_id}>
                <button
                  type="button"
                  disabled={!room}
                  className="pressable grid min-h-11 w-full rounded-card bg-cream px-3 py-1.5 text-left shadow-chip ring-1 ring-line disabled:opacity-60"
                  onClick={() => setBed(one)}
                >
                  <span className="font-extrabold">{one.name}</span>
                  <span className="text-xs font-semibold text-ink-soft">
                    {`${Math.min(one.w, one.h)} x ${Math.max(one.w, one.h)} ft · `}
                    <span className={room ? '' : 'text-berry'}>{room ? `${count(free, 'free square')}` : 'No room for it'}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="text-xs font-semibold text-ink-soft">
        {`${outs.length ? 'Or up into a pot' : 'Up into a pot'}. Empty pots with the room and light it likes come first.`}
      </p>
      {choices.length ? (
        <ul {...list} aria-label="Pots to move it into" className={`grid max-h-48 gap-1.5 overflow-y-auto px-0.5 pt-0.5 pb-1.5 ${FADE_BELOW}`}>
          {choices.map(({ pot, area, suits, notes }) => (
            <li key={pot.id}>
              <button
                type="button"
                disabled={potUp.isPending}
                className="pressable grid min-h-11 w-full rounded-card bg-cream px-3 py-1.5 text-left shadow-chip ring-1 ring-line disabled:opacity-50"
                onClick={() => potUp.mutate(pot.id)}
              >
                <span className="flex items-center gap-2">
                  <span className="flex-1 font-extrabold">
                    {pot.plants.length ? `${SIZE_LABELS[pot.size]} pot with ${plantNames(pot.plants)}` : `Empty ${SIZE_LABELS[pot.size].toLowerCase()} pot`}
                  </span>
                  {suits && <span className="rounded-full bg-leaf/12 px-2 py-0.5 text-xs font-extrabold text-leaf-deep">Suits it</span>}
                </span>
                <span className="text-xs font-semibold text-ink-soft">
                  {area.name}
                  {notes.map(({ text, good }) => (
                    <span key={text} className={good ? '' : 'text-berry'}>{` · ${text}`}</span>
                  ))}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-soft">
          There are no pots yet.{' '}
          <Link to="/setup" className="font-bold text-leaf-deep underline">
            Add one in Setup
          </Link>
        </p>
      )}
      <ErrorText error={potUp.error} />
      <Button look="ghost" size="sm" onClick={onDone}>
        Cancel
      </Button>
    </div>
  )
}

function SowingRow({ sowing, today, out, onPotUp }: { sowing: Sowing; today: string; out: boolean; onPotUp: () => void }) {
  const client = useQueryClient()
  const sprouted = useMutation({
    mutationFn: () => api.markSprouted(sowing.plant_id),
    onSuccess: () => {
      play('tap')
      return invalidateCoinsAndQuests(client)
    },
  })
  const { status, since } = sowingLines(sowing, today, shortDay, out ? 'plant out' : 'pot up')
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line">
      <span className={`size-3 shrink-0 rounded-full ${PHASE_TINTS[sowing.phase]}`} aria-hidden />
      <span className="grid min-w-0 flex-1 leading-tight">
        <span className="font-extrabold">
          {sowing.name}
          {sowing.variety && <span className="font-semibold text-ink-soft">{` ${sowing.variety}`}</span>}
        </span>
        <span className="text-xs font-bold text-ink-soft">{`${since}, ${count(sowing.cells, 'cell')}`}</span>
        <span className="text-sm font-semibold">{status}</span>
      </span>
      {sowing.phase === 'sown' ? (
        <Button size="sm" disabled={sprouted.isPending} onClick={() => sprouted.mutate()}>
          They're up
        </Button>
      ) : (
        <Button size="sm" look={sowing.phase === 'ready' ? 'primary' : 'quiet'} onClick={onPotUp}>
          {out ? 'Plant out' : 'Pot up'}
        </Button>
      )}
    </div>
  )
}

type Doing = { kind: 'sow'; tray: number } | { kind: 'pot'; plant: number } | null

// The greenhouse's trays: what is sown where, when it should come up and be ready to move on, and the seedlings potted
// up into the garden's pots. A tray's watering is a pot's, so Care opens its pot sheet.
export function GreenhouseSheet({
  farm: { greenhouse, beds },
  today,
  focus,
  onCare,
  onToast,
  onClose,
  onCover,
}: {
  farm: { greenhouse: Greenhouse; beds: FarmBed[] }
  today: TodayOut | undefined
  focus?: number
  onCare: (trayId: number) => void
  onToast: (message: string) => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const client = useQueryClient()
  const packets = useSeedTin().data ?? []
  const [doing, setDoing] = useState<Doing>(null)
  const [lifted, setLifted] = useState<Lifted | null>(null)
  const day = today?.day ?? new Date().toISOString().slice(0, 10)
  const addTray = useMutation({
    mutationFn: api.addTray,
    onSuccess: () => {
      play('place')
      return invalidateCoinsAndQuests(client)
    },
    onError: () => play('deny'),
  })
  const thirsty = (tray: Tray) =>
    today?.quests.some(({ pot_id, kind, status }) => pot_id === tray.id && kind === 'water' && status === 'open')
  const trays = [...greenhouse.trays].sort((a, b) => Number(b.id === focus) - Number(a.id === focus) || a.slot - b.slot)
  return (
    <Sheet
      title="Greenhouse"
      media={
        <SheetIcon>
          <GreenhouseIcon size={24} />
        </SheetIcon>
      }
      subtitle={<span className="text-sm font-bold text-ink-soft">{`${count(greenhouse.trays.length, 'tray')} of ${greenhouse.benches} on the benches`}</span>}
      snap
      onClose={onClose}
      onCover={onCover}
    >
      {trays.length === 0 && <p className="px-1 text-sm text-ink-soft">The benches are empty. Add a tray to start some seeds.</p>}
      {trays.map((tray) => (
        <section
          key={tray.id}
          aria-label={`Tray ${tray.slot + 1}`}
          className={`grid gap-2.5 rounded-panel bg-cream/60 p-3 ring-1 ${tray.id === focus ? 'ring-leaf/60' : 'ring-line'}`}
        >
          <div className="flex items-center gap-2">
            <h3 className="flex-1 font-display text-lg leading-tight font-semibold">{`Tray ${tray.slot + 1}`}</h3>
            {thirsty(tray) && (
              <span className="flex items-center gap-1 rounded-full bg-water/15 px-2 py-0.5 text-xs font-extrabold text-water">
                <DropIcon size={14} />
                Due for water
              </span>
            )}
            <Button size="sm" onClick={() => onCare(tray.id)}>
              Care
            </Button>
          </div>
          <Cells tray={tray} greenhouse={greenhouse} lifted={lifted?.tray === tray.id ? lifted : null} />
          {tray.sowings.length > 0 && (
            <ul className="grid gap-2">
              {tray.sowings.map((sowing) => (
                <li key={sowing.plant_id} className="grid gap-2">
                  <SowingRow
                    sowing={sowing}
                    today={day}
                    out={sowing.spacing !== null && beds.length > 0}
                    onPotUp={() => setDoing({ kind: 'pot', plant: sowing.plant_id })}
                  />
                  {doing?.kind === 'pot' && doing.plant === sowing.plant_id && (
                    <PotPicker
                      sowing={sowing}
                      today={today}
                      beds={beds}
                      onOut={({ bed, planted, left }) => {
                        setDoing(null)
                        setLifted({ tray: tray.id, first: sowing.first_cell, cells: planted, phase: sowing.phase })
                        flashBed(bed.decoration_id)
                        onToast(plantedOutLine(sowing, planted, left, bed.name))
                      }}
                      onDone={() => setDoing(null)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {doing?.kind === 'sow' && doing.tray === tray.id ? (
            <SowForm tray={tray} greenhouse={greenhouse} today={day} onDone={() => setDoing(null)} />
          ) : (
            freeRun(tray.sowings, greenhouse.cells) > 0 && (
              <Button look="primary" size="sm" className="justify-self-start" onClick={() => setDoing({ kind: 'sow', tray: tray.id })}>
                Sow seeds
              </Button>
            )
          )}
        </section>
      ))}
      {greenhouse.trays.length < greenhouse.benches && (
        <Button disabled={addTray.isPending} onClick={() => addTray.mutate()}>
          <PlusIcon size={18} />
          Add a tray
        </Button>
      )}
      <ErrorText error={addTray.error} />
      {packets.length > 0 && <SeedTin packets={packets} />}
    </Sheet>
  )
}
