import type { ReactNode } from 'react'
import { useAlmanac } from '../api/queries'
import type { AlmanacMonth, AlmanacWeek, Frost, FrostYear, SeasonRecord } from '../api/types'
import { SnowIcon, SunIcon } from '../components/icons'
import { ErrorText, Pill } from '../components/ui'
import { onDay } from '../garden/Journal'
import { count } from '../labels'
import { PlantReports } from './PlantReports'
import { SEASON_NAMES, SEASON_TINTS } from './seasonal'
import { SowingCalendar } from './SowingCalendar'

const ENOUGH_DAYS = 30

const day = (on: string) => onDay(on, { month: 'short', day: 'numeric' })
const degrees = (f: number) => `${Math.round(f)}°F`
const inches = (rain: number) => `${rain < 1 ? rain.toFixed(2) : rain.toFixed(1)} in`

const span = ({ start, end }: AlmanacWeek) =>
  start.slice(0, 7) === end.slice(0, 7) ? `${day(start)} to ${onDay(end, { day: 'numeric' })}` : `${day(start)} to ${day(end)}`

// The winter in the north and the summer in the south start in December and run into the next year.
const seasonName = ({ season, start }: SeasonRecord) => {
  const year = Number(start.slice(0, 4))
  return `${SEASON_NAMES[season]} ${start.endsWith('-12-01') ? `${year} to ${year + 1}` : year}`
}

const heading =
  'flex items-center gap-3 font-display text-lg font-semibold text-wood after:h-px after:flex-1 after:bg-line'
const label = 'text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase'

const NOT_YET: Record<Frost['state'], [string, string]> = {
  settled: ['None', 'no frost measured'],
  so_far: ['None yet', 'the season is still running'],
  gaps: ['None measured', 'some days were not measured'],
}
const FOUND: Record<Frost['state'], string> = {
  settled: '',
  so_far: 'so far',
  gaps: 'some days around it were not measured',
}

function Fact({ name, value, note, icon }: { name: string; value: string; note?: string; icon: ReactNode }) {
  return (
    <div className="grid content-start gap-1.5 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <span className={`flex items-center gap-1.5 ${label}`}>
        {icon}
        {name}
      </span>
      <span className="tabular font-display text-[1.375rem] leading-none font-semibold">{value}</span>
      {note && <span className="text-xs text-pretty text-ink-soft">{note}</span>}
    </div>
  )
}

function FrostFact({ name, frost }: { name: string; frost: Frost }) {
  const [value, note] = frost.on ? [day(frost.on), FOUND[frost.state]] : NOT_YET[frost.state]
  return <Fact name={name} value={value} note={note} icon={<SnowIcon size={14} className="text-water" />} />
}

function Frosts({ year }: { year: FrostYear }) {
  return (
    <section aria-label={`Frosts ${year.year}`} className="grid gap-2">
      <h4 className={label}>{year.year}</h4>
      <div className="grid grid-cols-2 gap-2">
        <FrostFact name="Last spring frost" frost={year.last_spring} />
        <FrostFact name="First autumn frost" frost={year.first_autumn} />
      </div>
      {year.frost_free_days !== null && (
        <p>
          <Pill className="bg-leaf/12 text-leaf-deep">{count(year.frost_free_days, 'frost-free day')}</Pill>
        </p>
      )}
    </section>
  )
}

function MonthRow({ month }: { month: AlmanacMonth }) {
  return (
    <tr className="border-t border-line first:border-t-0">
      <th scope="row" className="py-2 pr-2 text-left font-bold">
        {onDay(month.start, { month: 'short', year: 'numeric' })}
        {month.days < month.of && (
          <span className="block text-xs font-normal text-ink-soft">
            {month.days} of {month.of} days
          </span>
        )}
      </th>
      <td className="tabular py-2 text-right">{inches(month.rain_in)}</td>
      <td className="tabular py-2 text-right">{degrees(month.high_f)}</td>
      <td className="tabular py-2 text-right text-ink-soft">{degrees(month.low_f)}</td>
    </tr>
  )
}

function SeasonRow({ record }: { record: SeasonRecord }) {
  const name = seasonName(record)
  return (
    <li aria-label={name} className="grid gap-2 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <span className="flex items-center gap-2 font-bold">
        <span aria-hidden className={`size-2.5 rounded-full ring-1 ${SEASON_TINTS[record.season]}`} />
        {name}
        <span className="ml-auto text-xs font-normal text-ink-soft">
          {record.days ? `${count(record.days, 'day')} measured` : 'no weather measured'}
        </span>
      </span>
      <span className="flex flex-wrap gap-1.5">
        {record.days > 0 && <Pill className="bg-water-soft text-water">{inches(record.rain_in)} of rain</Pill>}
        {record.frost_nights > 0 && (
          <Pill className="bg-ink/[0.06] text-ink-soft">{count(record.frost_nights, 'frost night')}</Pill>
        )}
        {record.hot_days > 0 && (
          <Pill className="bg-sun-soft text-wood">
            {count(record.hot_days, 'day')} at 95°F or more
          </Pill>
        )}
        {record.watered > 0 && <Pill className="bg-leaf/12 text-leaf-deep">{count(record.watered, 'watering')} logged</Pill>}
        {record.sheltered > 0 && (
          <Pill className="bg-coin-soft text-wood">Sheltered {count(record.sheltered, 'time')}</Pill>
        )}
      </span>
    </li>
  )
}

// His garden's own climate read back from the days it measured, saying no more than they hold.
export function AlmanacPage() {
  const almanac = useAlmanac()
  const data = almanac.data
  return (
    <>
      {almanac.isError && <ErrorText error={almanac.error} />}
      {data && !data.enough && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <SunIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">Still measuring</p>
          <p className="text-sm text-pretty text-ink-soft">
            The almanac reads your garden's own weather back to you: its frost dates, its rain and its hottest and
            coldest weeks. It starts once {ENOUGH_DAYS} days are measured;{' '}
            {count(data.measured_days, 'day')} so far.
          </p>
        </div>
      )}
      {data?.enough && (
        <>
          {data.since && (
            <p className="text-sm font-bold text-ink-soft">
              From {count(data.measured_days, 'day')} measured in your garden since{' '}
              {onDay(data.since, { month: 'short', day: 'numeric', year: 'numeric' })}
            </p>
          )}
          <section aria-label="Frost dates" className="grid gap-3">
            <h3 className={heading}>Frost dates</h3>
            {data.frosts.map((year) => (
              <Frosts key={year.year} year={year} />
            ))}
          </section>
          {(data.hottest || data.coldest) && (
            <section aria-label="Hottest and coldest weeks" className="grid gap-3">
              <h3 className={heading}>Hottest and coldest weeks</h3>
              <div className="grid grid-cols-2 gap-2">
                {data.hottest && (
                  <Fact
                    name="Hottest week"
                    value={span(data.hottest)}
                    note={`Highs averaged ${degrees(data.hottest.high_f)}`}
                    icon={<SunIcon size={14} className="text-sun" />}
                  />
                )}
                {data.coldest && (
                  <Fact
                    name="Coldest week"
                    value={span(data.coldest)}
                    note={`Lows averaged ${degrees(data.coldest.low_f)}`}
                    icon={<SnowIcon size={14} className="text-water" />}
                  />
                )}
              </div>
            </section>
          )}
          <section aria-label="Month by month" className="grid gap-3">
            <h3 className={heading}>Month by month</h3>
            <div className="rounded-card bg-cream px-3 py-1 shadow-chip ring-1 ring-line">
              <table className="w-full text-sm">
                <thead>
                  <tr className={label}>
                    <th scope="col" className="py-2 text-left">
                      Month
                    </th>
                    <th scope="col" className="py-2 text-right">
                      Rain
                    </th>
                    <th scope="col" className="py-2 text-right">
                      High
                    </th>
                    <th scope="col" className="py-2 text-right">
                      Low
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {data.months.map((month) => (
                    <MonthRow key={month.start} month={month} />
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-ink-soft">Mean daily highs and lows, and the month's rain.</p>
          </section>
          <section aria-label="Season by season" className="grid gap-3">
            <h3 className={heading}>Season by season</h3>
            <ul className="grid gap-2">
              {data.seasons.map((record) => (
                <SeasonRow key={record.start} record={record} />
              ))}
            </ul>
          </section>
        </>
      )}
      <PlantReports />
      <SowingCalendar />
    </>
  )
}
