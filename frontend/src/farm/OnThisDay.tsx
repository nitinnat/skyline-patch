import type { ReactNode } from 'react'
import { privateUrl } from '../api/laptop'
import { useOnThisDay, useYearOnYear } from '../api/queries'
import type { Memory } from '../api/types'
import { CameraIcon, FruitIcon, JournalIcon, LeafIcon, SnowIcon, StageIcon } from '../components/icons'
import { ComparisonLine } from './YearOnYear'

const SHOWN = 3

const ago = (years: number) => (years === 1 ? 'A year ago today' : `${years} years ago today`)

function line({ kind, name, picked, low_f }: Memory): ReactNode {
  const plant = <span className="font-bold">{name}</span>
  switch (kind) {
    case 'first_harvest':
      return <>You picked the first {plant}</>
    case 'first_flower':
      return <>The {plant} opened its first flower</>
    case 'picked':
      return <>You picked {picked ? `${picked} ` : ''}{plant}</>
    case 'planted_out':
      return <>You planted out the {plant}</>
    case 'sown':
      return <>You sowed the {plant}</>
    case 'photo':
      return <>You took a photo of the {plant}</>
    case 'first_frost':
      return <>The autumn's first frost, a low of <span className="tabular font-bold">{Math.round(low_f ?? 0)}°F</span></>
  }
}

const ICONS: Record<Memory['kind'], ReactNode> = {
  first_harvest: <FruitIcon size={22} />,
  picked: <FruitIcon size={22} />,
  first_flower: <StageIcon stage="blooming" size={22} />,
  planted_out: <LeafIcon size={22} />,
  sown: <LeafIcon size={22} />,
  photo: <CameraIcon size={22} />,
  first_frost: <SnowIcon size={22} />,
}

// His own records from today's date in earlier years. Year one has none, and then there is no card.
export function OnThisDay({ day }: { day: string }) {
  const memories = useOnThisDay(day).data?.memories.slice(0, SHOWN)
  const compared = useYearOnYear(Number(day.slice(0, 4)), day, !!memories?.length).data
  if (!memories?.length) return null
  return (
    <section
      aria-labelledby="on-this-day"
      className="grid gap-2 rounded-card bg-linear-to-b from-[#fbf3e4] to-cream p-3.5 shadow-card ring-1 ring-line animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-none"
    >
      <h3 id="on-this-day" className="flex items-center gap-1.5 text-[0.6875rem] font-extrabold tracking-wide text-berry uppercase">
        <JournalIcon size={14} />
        On this day
      </h3>
      <ul className="grid gap-2">
        {memories.map((memory) => (
          <li key={`${memory.day}-${memory.kind}-${memory.name}`} className="flex items-center gap-3">
            {memory.photo ? (
              <img
                src={privateUrl(`${memory.photo}?thumb=1`)}
                alt={`${memory.name}, ${ago(memory.years_ago).toLowerCase()}`}
                className="size-12 shrink-0 -rotate-2 rounded-[0.8rem] bg-paper object-cover p-0.5 shadow-card ring-1 ring-line"
              />
            ) : (
              <span
                aria-hidden
                className="grid size-12 shrink-0 place-items-center rounded-[0.8rem] bg-leaf-soft text-leaf-deep"
              >
                {ICONS[memory.kind]}
              </span>
            )}
            <span className="grid min-w-0 gap-0.5">
              <span className="text-xs font-bold text-ink-soft">
                {ago(memory.years_ago)}
                {memory.place && ` · ${memory.place}`}
              </span>
              <span className="text-[0.9375rem] leading-snug">{line(memory)}</span>
            </span>
          </li>
        ))}
      </ul>
      {compared?.lines[0] && (
        <div className="border-line border-t border-dashed pt-2">
          <ComparisonLine line={compared.lines[0]} toDate={compared.to_date} />
        </div>
      )}
    </section>
  )
}
