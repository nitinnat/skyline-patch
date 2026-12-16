import { type ReactNode, useState } from 'react'
import { useYearBook, useYearBooks } from '../api/queries'
import type { PlantDay, Reading, YearBook } from '../api/types'
import {
  BuildIcon,
  ChevronIcon,
  DropIcon,
  FruitIcon,
  JournalIcon,
  SnowIcon,
  StageIcon,
  SunIcon,
  WingIcon,
} from '../components/icons'
import { ErrorText, useWide } from '../components/ui'
import { onDay } from '../garden/Journal'
import { count, harvestTally } from '../labels'
import { gardenDay } from '../world/season'
import { VISITORS } from '../world/visitors'
import { YearOnYearLines } from './YearOnYear'

interface Page {
  title: string
  body: ReactNode
}

export type Turn = 'next' | 'back'

const day = (on: string) => onDay(on, { month: 'short', day: 'numeric' })
const degrees = ({ value }: Reading) => `${Math.round(value)}°F`
const inches = (rain: number) => `${rain < 1 ? rain.toFixed(2) : rain.toFixed(1)} in`
const capital = (name: string) => name[0].toUpperCase() + name.slice(1)
const visitorName = new Map(VISITORS.map(({ key, name }) => [key, name]))

const label = 'text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase'
// The two pages of an open spread darken toward the spine between them.
export const GUTTERS = [
  'bg-[linear-gradient(to_left,rgb(74_52_37/0.08),transparent_2rem)]',
  'bg-[linear-gradient(to_right,rgb(74_52_37/0.08),transparent_2rem)]',
]
export const TURNS: Record<Turn, string> = {
  next: 'origin-left animate-[page-next_420ms_var(--ease-out)_both] motion-reduce:animate-none',
  back: 'origin-right animate-[page-back_420ms_var(--ease-out)_both] motion-reduce:animate-none',
}

function Line({ icon, name, value, note }: { icon: ReactNode; name: string; value: string; note?: string }) {
  return (
    <li className="flex items-center gap-3 border-t border-line py-2.5 first:border-t-0">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-cream ring-1 ring-line">
        {icon}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <span className={label}>{name}</span>
        <span className="font-bold text-pretty">{value}</span>
      </span>
      {note && <span className="tabular shrink-0 text-sm font-bold text-ink-soft">{note}</span>}
    </li>
  )
}

function Figure({ value, name }: { value: number; name: string }) {
  return (
    <div className="grid justify-items-center gap-1 rounded-card bg-cream px-2 py-3 ring-1 ring-line">
      <span className="tabular font-display text-[1.75rem] leading-none font-semibold text-wood">{value}</span>
      <span className={label}>{name}</span>
    </div>
  )
}

const plantFirst = (first: PlantDay | null, name: string, icon: ReactNode) =>
  first && <Line key={name} icon={icon} name={name} value={capital(first.name)} note={day(first.on)} />
const weatherFirst = (on: string | null, name: string) =>
  on && <Line key={name} icon={<SnowIcon size={16} className="text-water" />} name={name} value={day(on)} />

// Each section of the year that kept something, in the book's order; a year that kept nothing in one leaves it out.
export function bookPages({ firsts, harvest, weather, projects, visitors }: YearBook): Page[] {
  const lines = [
    plantFirst(firsts.sown, 'First sowing', <StageIcon stage="seedling" size={16} className="text-leaf" />),
    plantFirst(firsts.flower, 'First flower', <StageIcon stage="blooming" size={16} className="text-berry" />),
    plantFirst(firsts.harvest, 'First harvest', <FruitIcon size={16} className="text-coin-deep" />),
    weatherFirst(firsts.last_spring_frost, 'Last spring frost'),
    weatherFirst(firsts.first_autumn_frost, 'First autumn frost'),
    weatherFirst(firsts.first_snow, 'First snow'),
  ].filter(Boolean)
  const pages: (Page | false | null)[] = [
    lines.length > 0 && { title: 'Firsts', body: <ul>{lines}</ul> },
    harvest && {
      title: 'Harvest',
      body: (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Figure value={harvest.harvests} name={harvest.harvests === 1 ? 'Harvest' : 'Harvests'} />
            <Figure value={harvest.plants} name={harvest.plants === 1 ? 'Plant' : 'Plants'} />
            {harvest.picked !== null && <Figure value={harvest.picked} name="Picked" />}
          </div>
          <ul>
            {harvest.crops.map((crop) => (
              <Line
                key={crop.name}
                icon={<FruitIcon size={16} className="text-coin-deep" />}
                name={harvestTally(crop.harvests, crop.picked)}
                value={capital(crop.name)}
              />
            ))}
          </ul>
        </>
      ),
    },
    weather && {
      title: 'Weather',
      body: (
        <ul>
          <Line icon={<SunIcon size={16} className="text-sun" />} name="Hottest day" value={degrees(weather.hottest)} note={day(weather.hottest.on)} />
          <Line icon={<SnowIcon size={16} className="text-water" />} name="Coldest night" value={degrees(weather.coldest)} note={day(weather.coldest.on)} />
          {weather.wettest && (
            <Line icon={<DropIcon size={16} className="text-water" />} name="Wettest day" value={inches(weather.wettest.value)} note={day(weather.wettest.on)} />
          )}
          <Line icon={<DropIcon size={16} className="text-water" />} name="Rain" value={inches(weather.rain_in)} note={`${count(weather.days, 'day')} measured`} />
          <Line icon={<SnowIcon size={16} className="text-water" />} name="Frost nights" value={String(weather.frost_nights)} />
        </ul>
      ),
    },
    projects.length > 0 && {
      title: 'Projects finished',
      body: (
        <ul>
          {projects.map(({ key, name, on }) => (
            <Line key={key} icon={<BuildIcon size={16} className="text-wood" />} name="Finished" value={name} note={day(on)} />
          ))}
        </ul>
      ),
    },
    visitors.length > 0 && {
      title: 'New visitors',
      body: (
        <ul>
          {visitors.map(({ kind, on }) => (
            <Line key={kind} icon={<WingIcon size={16} className="text-leaf" />} name="First seen" value={visitorName.get(kind) ?? kind} note={day(on)} />
          ))}
        </ul>
      ),
    },
  ]
  return pages.filter((page) => page !== false && page !== null)
}

function Cover({ book, contents }: { book: YearBook; contents: string[] }) {
  return (
    <div className="grid h-full content-center justify-items-center gap-3 py-6 text-center">
      <span className={label}>The garden's year</span>
      <span className="tabular font-display text-6xl leading-none font-semibold text-wood">{book.year}</span>
      <span className="font-display text-[0.95rem] text-wood italic">
        {book.so_far ? 'So far, and still being written' : 'Every line from your own records'}
      </span>
      <span aria-hidden className="h-px w-16 bg-line" />
      <ul className="grid gap-1 text-sm font-bold text-ink-soft">
        {contents.map((title) => (
          <li key={title}>{title}</li>
        ))}
      </ul>
    </div>
  )
}

function Leaf({
  page,
  number,
  of,
  gutter = '',
  turn,
}: {
  page: Page
  number: number
  of: number
  gutter?: string
  turn?: Turn
}) {
  return (
    <section
      aria-label={page.title}
      className={`flex min-h-[23rem] flex-col gap-3 bg-paper px-4 pt-4 pb-3 ${gutter} ${turn ? TURNS[turn] : ''}`}
    >
      {number > 1 && <h4 className="font-display text-lg font-semibold text-wood">{page.title}</h4>}
      <div className="grid flex-1 content-start gap-3">{page.body}</div>
      <span aria-hidden className="tabular text-center text-[0.6875rem] font-bold text-ink-soft">
        {number} / {of}
      </span>
    </section>
  )
}

const turner =
  'pressable grid size-11 place-items-center rounded-full bg-cream text-ink shadow-chip ring-1 ring-line ' +
  'disabled:opacity-40 disabled:shadow-none'

function Book({ year }: { year: number }) {
  const book = useYearBook(year)
  const per = useWide() ? 2 : 1
  const [at, setAt] = useState(0)
  const [turn, setTurn] = useState<Turn>()
  if (book.isError) return <ErrorText error={book.error} />
  if (!book.data) return null
  const sections = bookPages(book.data)
  const pages = [{ title: 'Cover', body: <Cover book={book.data} contents={sections.map(({ title }) => title)} /> }, ...sections]
  const first = Math.floor(Math.min(at, pages.length - 1) / per) * per
  const go = (to: Turn) => {
    setTurn(to)
    setAt(first + (to === 'next' ? per : -per))
  }
  const shown = pages.slice(first, first + per)
  return (
    <div className="grid gap-3">
      <div
        aria-label={`Year book ${year}`}
        role="group"
        className={
          'grid overflow-hidden rounded-card shadow-chip ring-1 ring-line [perspective:1600px] ' +
          (per === 2 ? 'grid-cols-2 divide-x divide-line' : '')
        }
      >
        {shown.map((page, n) => (
          <Leaf
            key={`${first + n}`}
            page={page}
            number={first + n + 1}
            of={pages.length}
            gutter={per === 2 ? GUTTERS[n] : undefined}
            turn={turn}
          />
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <button type="button" aria-label="Turn back" className={turner} disabled={first === 0} onClick={() => go('back')}>
          <ChevronIcon size={20} className="rotate-180" />
        </button>
        <span className="tabular text-sm font-bold text-ink-soft">{shown.map(({ title }) => title).join(' · ')}</span>
        <button
          type="button"
          aria-label="Turn the page"
          className={turner}
          disabled={first + per >= pages.length}
          onClick={() => go('next')}
        >
          <ChevronIcon size={20} />
        </button>
      </div>
    </div>
  )
}

// The years the garden kept something in, as volumes on a shelf, newest first, and the chosen year's book with how it
// sat beside the year before.
export function YearBookPage({ timezone }: { timezone: string }) {
  const books = useYearBooks()
  const years = books.data?.years ?? []
  const [chosen, setChosen] = useState<number>()
  const year = chosen ?? years[0]
  return (
    <>
      <p className="text-sm font-bold text-ink-soft">
        {years.length ? 'A book of each garden year, from your own records' : 'Each garden year, kept as a book'}
      </p>
      {books.isError && <ErrorText error={books.error} />}
      {books.isSuccess && !years.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <JournalIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">The first book is not started yet</p>
          <p className="text-sm text-pretty text-ink-soft">
            A sowing, a first flower, a harvest or a new visitor starts this year's book. Each line in it comes from what
            you log.
          </p>
        </div>
      )}
      {years.length > 0 && (
        <ul aria-label="Years" className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
          {years.map((each) => (
            <li key={each}>
              <button
                type="button"
                aria-pressed={each === year}
                className={
                  'pressable relative grid h-16 w-12 place-items-end justify-items-center rounded-l-sm rounded-r-md pb-2 ' +
                  'font-display text-sm font-semibold text-cream shadow-chip transition-transform duration-200 ' +
                  'ease-(--ease-out) before:absolute before:inset-y-0 before:left-1.5 before:w-px before:bg-cream/40 ' +
                  (each === year ? '-translate-y-1 bg-leaf-deep' : 'bg-wood')
                }
                onClick={() => setChosen(each)}
              >
                {each}
              </button>
            </li>
          ))}
        </ul>
      )}
      {year !== undefined && (
        <>
          <Book key={year} year={year} />
          <YearOnYearLines year={year} day={gardenDay(timezone, new Date())} />
        </>
      )}
    </>
  )
}
