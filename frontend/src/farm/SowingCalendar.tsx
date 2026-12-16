import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { invalidateCoinsAndQuests, useFarm } from '../api/queries'
import type { FrostLine, Greenhouse, SowingCalendar as Calendar, SowingRow } from '../api/types'
import { GreenhouseIcon, MinusIcon, PlusIcon, SearchIcon, SnowIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText, Pill } from '../components/ui'
import { onDay } from '../garden/Journal'
import { freeRun } from '../greenhouse/sowings'
import { count } from '../labels'

const DAY_MS = 86_400_000
const PLAN_HITS = 6
const day = (on: string) => onDay(on, { month: 'short', day: 'numeric' })
const days = ([low, high]: [number, number]) => (low === high ? `${low} days` : `${low} to ${high} days`)
const dayNumber = (on: string) => Date.parse(`${on}T00:00:00Z`) / DAY_MS
const monthStart = (on: string, ahead = 0) => {
  const [year, month] = on.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 + ahead, 1)).toISOString().slice(0, 10)
}

const heading =
  'flex items-center gap-3 font-display text-lg font-semibold text-wood after:h-px after:flex-1 after:bg-line'
const label = 'text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase'
const INDOORS = 'bg-sun'
const OUTDOORS = 'bg-leaf'

// Twelve months from the month of the earliest date the calendar names.
function yearFrom(calendar: Calendar) {
  const earliest = [calendar.spring.on, ...calendar.rows.map(({ sow_indoors }) => sow_indoors)]
    .filter((on) => on !== null)
    .sort()[0]
  const months = Array.from({ length: 13 }, (_, k) => monthStart(earliest, k))
  const [start, end] = [dayNumber(months[0]), dayNumber(months[12])]
  return { months: months.slice(0, 12), at: (on: string) => ((dayNumber(on) - start) / (end - start)) * 100 }
}
type Year = ReturnType<typeof yearFrom>

function Months({ year }: { year: Year }) {
  return (
    <div aria-hidden className="grid grid-cols-12 text-center text-[0.625rem] font-extrabold text-ink-soft">
      {year.months.map((on) => (
        <span key={on}>{onDay(on, { month: 'narrow' })}</span>
      ))}
    </div>
  )
}

function Track({ row, calendar, year }: { row: SowingRow; calendar: Calendar; year: Year }) {
  const span = (from: string, to: string | null, tint: string) => {
    const left = year.at(from)
    return <span className={`absolute inset-y-0 rounded-full ${tint}`} style={{ left: `${left}%`, width: `${Math.max((to ? year.at(to) : 100) - left, 1.5)}%` }} />
  }
  return (
    <div aria-hidden className="relative h-2.5 overflow-hidden rounded-full bg-ink/[0.06]">
      {row.sow_indoors && row.transplant && span(row.sow_indoors, row.transplant, INDOORS)}
      {row.direct_from && span(row.direct_from, row.direct_until, `${OUTDOORS} opacity-80`)}
      {[calendar.spring.on, calendar.autumn.on].map(
        (on) => on && <span key={on} className="absolute inset-y-0 w-0.5 bg-water" style={{ left: `${year.at(on)}%` }} />,
      )}
    </div>
  )
}

function Dates({ row }: { row: SowingRow }) {
  const lines = [
    row.sow_indoors && row.transplant && `Sow indoors ${day(row.sow_indoors)}, plant out from ${day(row.transplant)}`,
    row.direct_from &&
      (row.direct_until ? `Sow outdoors ${day(row.direct_from)} to ${day(row.direct_until)}` : `Sow outdoors from ${day(row.direct_from)}`),
    row.short &&
      row.crop_days &&
      `Its ${days(row.crop_days)} to ${row.crop} outrun your frost-free days, so no outdoor sowing${row.transplant ? '; start it indoors' : ''}`,
  ].filter(Boolean)
  return lines.length > 0 ? (
    <ul className="grid gap-0.5 text-sm font-semibold">
      {lines.map((line) => (
        <li key={String(line)}>{line}</li>
      ))}
    </ul>
  ) : null
}

function Timings({ row }: { row: SowingRow }) {
  return (
    <details className="text-xs text-ink-soft">
      <summary className="cursor-pointer font-bold">The catalogue's timings</summary>
      <p className="mt-1">
        {[
          `Comes up in ${days(row.germinate_days)}`,
          row.transplant_days && `ready to plant out ${days(row.transplant_days)} from sowing`,
          row.crop_days && row.crop && `${row.crop === 'harvest' ? 'first harvest' : 'flowers'} ${days(row.crop_days)} from sowing`,
        ]
          .filter(Boolean)
          .join(', ')}
        . Dates use the middle of each range.
      </p>
      <ul className="mt-1 grid gap-0.5">
        {row.sources.map((source) => (
          <li key={source} className="truncate">
            <a href={source} target="_blank" rel="noreferrer" className="underline">
              {new URL(source).hostname.replace(/^www\./, '')}
            </a>
          </li>
        ))}
      </ul>
    </details>
  )
}

type Sown = { tray: number; cells: number }

// Seeds for the row go into the first tray with an empty run of cells, sown today.
function SowInTray({ row, greenhouse, onSown }: { row: SowingRow; greenhouse: Greenhouse; onSown: (sown: Sown) => void }) {
  const client = useQueryClient()
  const tray = [...greenhouse.trays].sort((a, b) => a.slot - b.slot).find(({ sowings }) => freeRun(sowings, greenhouse.cells) > 0)
  const most = tray ? freeRun(tray.sowings, greenhouse.cells) : 0
  const [cells, setCells] = useState(Math.min(6, most))
  const sow = useMutation({
    mutationFn: (into: number) => api.sow(into, { catalogue_key: row.key, cells }),
    onSuccess: (_, into) => {
      play('plant')
      onSown({ tray: greenhouse.trays.find(({ id }) => id === into)?.slot ?? 0, cells })
      return Promise.all([invalidateCoinsAndQuests(client), client.invalidateQueries({ queryKey: ['almanac', 'sowing'] })])
    },
    onError: () => play('deny'),
  })
  if (!tray)
    return (
      <p className="text-xs font-semibold text-ink-soft">
        {greenhouse.trays.length ? 'Every tray in the greenhouse is full.' : 'Add a tray in the greenhouse to sow from here.'}
      </p>
    )
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold text-ink-soft">{`Tray ${tray.slot + 1}`}</span>
      <Button size="sm" aria-label="Fewer cells" disabled={cells <= 1} onClick={() => setCells(cells - 1)}>
        <MinusIcon size={16} />
      </Button>
      <span className="tabular w-6 text-center font-extrabold" aria-live="polite">
        {cells}
      </span>
      <Button size="sm" aria-label="More cells" disabled={cells >= most} onClick={() => setCells(cells + 1)}>
        <PlusIcon size={16} />
      </Button>
      <Button look="primary" size="sm" disabled={sow.isPending} onClick={() => sow.mutate(tray.id)}>
        {`Sow ${count(cells, 'cell')} today`}
      </Button>
      <ErrorText error={sow.error} />
    </div>
  )
}

function Row({ row, calendar, year, greenhouse }: { row: SowingRow; calendar: Calendar; year: Year | null; greenhouse: Greenhouse | null }) {
  const [sowing, setSowing] = useState(false)
  const [sown, setSown] = useState<Sown | null>(null)
  return (
    <li aria-label={row.name} className="grid gap-2 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <span className="flex items-center gap-2">
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="font-extrabold">{row.name}</span>
          <span className="truncate text-xs text-ink-soft italic">{row.scientific_name}</span>
        </span>
        {!row.growing && <Pill className="bg-gem-soft text-gem">Planning</Pill>}
        {greenhouse && !sowing && !sown && (
          <Button size="sm" onClick={() => setSowing(true)}>
            <GreenhouseIcon size={16} />
            Sow in a tray
          </Button>
        )}
      </span>
      {year && <Track row={row} calendar={calendar} year={year} />}
      <Dates row={row} />
      {greenhouse && sowing && !sown && (
        <SowInTray
          row={row}
          greenhouse={greenhouse}
          onSown={(done) => {
            setSowing(false)
            setSown(done)
          }}
        />
      )}
      {sown && <p className="text-sm font-bold text-leaf-deep">{`Sown in Tray ${sown.tray + 1}, ${count(sown.cells, 'cell')}.`}</p>}
      <Timings row={row} />
    </li>
  )
}

function Frost({ name, line }: { name: string; line: FrostLine }) {
  return (
    <div className="grid content-start gap-1.5 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <span className={`flex items-center gap-1.5 ${label}`}>
        <SnowIcon size={14} className="text-water" />
        {name}
      </span>
      <span className="tabular font-display text-[1.375rem] leading-none font-semibold">
        {line.on ? day(line.on) : line.state === 'none' ? 'None' : 'Not yet'}
      </span>
      <span className="text-xs text-pretty text-ink-soft">
        {line.measured
          ? `Measured ${onDay(line.measured, { month: 'short', day: 'numeric', year: 'numeric' })}`
          : line.state === 'none'
            ? 'No frost measured'
            : 'Not measured through yet'}
      </span>
    </div>
  )
}

function Plan({ onPlan }: { onPlan: (key: string) => void }) {
  const [query, setQuery] = useState('')
  const found = useQuery({
    queryKey: ['catalogue', 'seeds', query],
    queryFn: () => api.searchCatalogue(query, { limit: PLAN_HITS }),
    enabled: query.trim().length > 1,
    placeholderData: keepPreviousData,
  })
  return (
    <div className="grid gap-2">
      <label className="flex items-center gap-2 rounded-full bg-white px-3 ring-1 ring-line focus-within:ring-2 focus-within:ring-leaf/60">
        <SearchIcon size={18} className="text-ink-soft" />
        <input
          aria-label="Plan another plant"
          placeholder="Plan another plant: lettuce, zinnia..."
          className="min-h-11 flex-1 bg-transparent font-semibold outline-none"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {query.trim().length > 1 && found.data && (
        <ul aria-label="Plants to plan" className="flex flex-wrap gap-1.5">
          {found.data.map((plant) => (
            <li key={plant.key}>
              <button
                type="button"
                className="pressable min-h-9 rounded-full bg-cream px-3 text-sm font-extrabold shadow-chip ring-1 ring-line"
                onClick={() => {
                  onPlan(plant.key)
                  setQuery('')
                }}
              >
                {plant.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const ABOUT: Record<FrostLine['state'], (season: number) => string> = {
  dated: (season) =>
    `Your ${season} dates, counted from the frosts your garden measured: seeds go out the day after the last spring frost, and outdoor sowing stops when the plant's days to crop would run into the first autumn frost.`,
  none: () =>
    'Your garden has measured no spring frost, so frost sets no sowing date here. The catalogue\'s timings are below each plant.',
  unknown: () =>
    'Dates come once your garden has measured a spring through to its last frost. Until then, each plant shows the catalogue\'s timings.',
}

// When to sow what he grows, counted from his own measured frosts and the catalogue's sourced day counts.
export function SowingCalendar() {
  const [plan, setPlan] = useState<string | null>(null)
  const calendar = useQuery({ queryKey: ['almanac', 'sowing', null], queryFn: () => api.getSowingCalendar(null) })
  const planned = useQuery({
    queryKey: ['almanac', 'sowing', plan],
    queryFn: () => api.getSowingCalendar(plan),
    enabled: plan !== null,
    placeholderData: keepPreviousData,
  })
  const farm = useFarm()
  const data = (plan && planned.data) || calendar.data
  const greenhouse = farm.data?.layout.greenhouse ? farm.data.greenhouse : null
  const year = data?.spring.on ? yearFrom(data) : null
  return (
    <section aria-label="Sowing calendar" className="grid gap-3">
      <h3 className={heading}>Sowing calendar</h3>
      {calendar.isError && <ErrorText error={calendar.error} />}
      {data && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Frost name="Last spring frost" line={data.spring} />
            <Frost name="First autumn frost" line={data.autumn} />
          </div>
          <p className="text-sm text-pretty text-ink-soft">{ABOUT[data.spring.state](data.season)}</p>
          {year && data.rows.length > 0 && (
            <div className="grid gap-1.5">
              <ul aria-label="What the colours mean" className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-bold text-ink-soft">
                <li className="flex items-center gap-1.5">
                  <span aria-hidden className={`h-2 w-4 rounded-full ${INDOORS}`} />
                  Indoors
                </li>
                <li className="flex items-center gap-1.5">
                  <span aria-hidden className={`h-2 w-4 rounded-full ${OUTDOORS}`} />
                  Outdoors
                </li>
                <li className="flex items-center gap-1.5">
                  <span aria-hidden className="h-3 w-0.5 bg-water" />
                  Frost
                </li>
              </ul>
              <Months year={year} />
            </div>
          )}
          {data.rows.length > 0 ? (
            <ul className="grid gap-2">
              {data.rows.map((row) => (
                <Row key={row.key} row={row} calendar={data} year={year} greenhouse={greenhouse} />
              ))}
            </ul>
          ) : (
            <p className="rounded-card border-2 border-dashed border-line px-4 py-5 text-center text-sm text-ink-soft">
              None of your plants are grown from seed in the catalogue yet. Plan one below.
            </p>
          )}
          <Plan onPlan={setPlan} />
          {plan && <ErrorText error={planned.error} />}
        </>
      )}
    </section>
  )
}
