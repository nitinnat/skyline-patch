import { useState } from 'react'
import { useHarvests, useToday } from '../api/queries'
import type { Harvested, Removal } from '../api/types'
import { ChevronIcon, FruitIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { ErrorText, Pill } from '../components/ui'
import { JournalSheet, onDay } from '../garden/Journal'
import { count } from '../labels'
import type { Season } from '../world/season'
import { SEASON_NAMES, SEASON_TINTS } from './seasonal'

const day = (on: string) => onDay(on, { month: 'short', day: 'numeric' })
const dayIn = (on: string, year: number) =>
  on.startsWith(String(year)) ? day(on) : onDay(on, { month: 'short', day: 'numeric', year: 'numeric' })

const REMOVED: Record<Removal['how'], string> = { harvested: 'harvested whole', cleared: 'cleared', died: 'removed' }

// The season that spans New Year falls in two calendar years, so a year can hold its tail and its head.
const seasonName = (season: Season, start: string, year: number) =>
  start.endsWith('-12-01')
    ? `${SEASON_NAMES[season]}, ${start.startsWith(String(year)) ? 'December' : 'January and February'}`
    : SEASON_NAMES[season]

const card = 'flex min-h-[4.5rem] w-full items-center gap-3 rounded-card p-2 text-left ring-1 ring-line'

// Every row says where the plant grows or grew. A plant that still grows opens its journal. One since removed opens
// nothing, so it shows its whole name, and says how it ended. Where picks said how many, the row totals them, and the
// harvests that did not are counted among the harvests only.
function Row({ row, year, onOpen }: { row: Harvested; year: number; onOpen?: () => void }) {
  const { plant, place, removed, first_on, last_on, picked } = row
  const facts = (
    <>
      <PlantThumb plants={[plant]} className="size-14" />
      <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <span className={removed ? 'font-bold' : 'line-clamp-2 font-bold'}>{plant.name}</span>
        <span className="text-xs font-bold text-ink-soft">
          {first_on === last_on ? day(first_on) : `${day(first_on)} to ${day(last_on)}`}
          {picked !== null && `, ${count(row.count, 'harvest')}`}
        </span>
        <span className="text-xs text-pretty text-ink-soft">
          {removed ? `${place}, ${REMOVED[removed.how]} ${dayIn(removed.on, year)}` : place}
        </span>
      </span>
      <span className="grid shrink-0 justify-items-end gap-0.5">
        <span className="tabular font-display text-xl leading-none font-semibold">{picked ?? row.count}</span>
        <span className="text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase">
          {picked !== null ? 'picked' : row.count === 1 ? 'harvest' : 'harvests'}
        </span>
      </span>
    </>
  )
  return (
    <li>
      {onOpen ? (
        <button type="button" className={`pressable bg-cream pr-3.5 shadow-chip ${card}`} onClick={onOpen}>
          {facts}
          <ChevronIcon size={18} className="shrink-0 text-ink-soft" />
        </button>
      ) : (
        // Padded by the chevron's width, so the counts of every row stand in one column.
        <div className={`bg-cream/70 pr-11 ring-inset ${card}`}>{facts}</div>
      )}
    </li>
  )
}

// The year's record: every harvest the gardener logged, by year and season, with the plants that have since gone.
export function HarvestsPage() {
  const harvests = useHarvests()
  const today = useToday()
  const [journalOf, setJournalOf] = useState<number>()
  const growing = new Map(
    today.data?.areas.flatMap((area) =>
      area.pots.flatMap((pot) => pot.plants.map((plant) => [plant.id, { pot, plant }] as const)),
    ),
  )
  const journal = journalOf === undefined ? undefined : growing.get(journalOf)
  const years = harvests.data?.years ?? []
  return (
    <>
      <p className="text-sm font-bold text-ink-soft">
        {years.length ? 'Every harvest you logged, season by season' : 'What the garden gives, kept year by year'}
      </p>
      {harvests.isError && <ErrorText error={harvests.error} />}
      {harvests.isSuccess && !years.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <FruitIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">Nothing brought in yet</p>
          <p className="text-sm text-pretty text-ink-soft">
            Tap Picked on a fruiting plant when you bring something in, or Harvested on a leaf or root crop. Each one is
            kept here with the plant it came from and the days of its first and last harvest.
          </p>
        </div>
      )}
      {years.map(({ year, plants, harvests: logged, picked, first, seasons }) => (
        <section key={year} aria-label={String(year)} className="grid gap-3">
          <h3 className="flex items-center gap-3 font-display text-lg font-semibold text-wood after:h-px after:flex-1 after:bg-line">
            {year}
          </h3>
          <p className="flex flex-wrap gap-1.5">
            <Pill className="bg-leaf/12 text-leaf-deep">{count(plants, 'plant')}</Pill>
            <Pill className="bg-coin-soft text-wood">{count(logged, 'harvest')}</Pill>
            {picked !== null && <Pill className="bg-berry/10 text-berry">{picked} picked</Pill>}
            <Pill className="bg-ink/[0.06] text-ink-soft">
              First: {first.name}, {day(first.day)}
            </Pill>
          </p>
          {seasons.map(({ season, start, plants: rows }) => (
            <section key={start} aria-label={`${seasonName(season, start, year)} ${year}`} className="grid gap-2">
              <h4 className="flex items-center gap-2 text-xs font-extrabold tracking-wide text-ink-soft uppercase">
                <span aria-hidden className={`size-2.5 rounded-full ring-1 ${SEASON_TINTS[season]}`} />
                {seasonName(season, start, year)}
              </h4>
              <ul className="grid gap-2">
                {rows.map((row) => (
                  <Row
                    key={row.plant.id}
                    row={row}
                    year={year}
                    onOpen={growing.has(row.plant.id) ? () => setJournalOf(row.plant.id) : undefined}
                  />
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
      {journal && <JournalSheet {...journal} onClose={() => setJournalOf(undefined)} />}
    </>
  )
}
