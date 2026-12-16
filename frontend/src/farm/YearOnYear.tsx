import type { ReactNode } from 'react'
import { useYearOnYear } from '../api/queries'
import type { Comparison } from '../api/types'
import { FruitIcon, SnowIcon, StageIcon } from '../components/icons'
import { count } from '../labels'

// Neutral words both ways: a later first or a smaller total is said plainly, never as a loss.
function when(days: number) {
  if (days === 0) return 'on the same day as last year'
  return `${count(Math.abs(days), 'day')} ${days < 0 ? 'earlier' : 'later'} than last year`
}

export function comparisonText({ kind, name, change }: Comparison, toDate: string | null) {
  switch (kind) {
    case 'first_harvest':
      return `First ${name} picked ${when(change)}`
    case 'first_flower':
      return `First ${name} flower ${when(change)}`
    case 'first_frost':
      return `The autumn's first frost came ${when(change)}`
    case 'harvests': {
      const then = toDate ? 'by this day last year' : 'last year'
      const n = Math.abs(change)
      if (n === 0) return `As many harvests as ${then}`
      return `${n} ${change > 0 ? 'more' : 'fewer'} harvest${n === 1 ? '' : 's'} than ${then}`
    }
  }
}

const ICONS: Record<Comparison['kind'], ReactNode> = {
  first_harvest: <FruitIcon size={18} />,
  harvests: <FruitIcon size={18} />,
  first_flower: <StageIcon stage="blooming" size={18} />,
  first_frost: <SnowIcon size={18} />,
}

export function ComparisonLine({ line, toDate }: { line: Comparison; toDate: string | null }) {
  return (
    <span className="flex items-center gap-2 text-sm leading-snug text-ink-soft">
      <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
        {ICONS[line.kind]}
      </span>
      {comparisonText(line, toDate)}
    </span>
  )
}

// A year set beside the one before it, for the year book. Year one, with nothing before it, shows nothing.
export function YearOnYearLines({ year, day }: { year: number; day: string }) {
  const data = useYearOnYear(year, day).data
  if (!data?.lines.length) return null
  return (
    <section aria-label={`${year} beside ${year - 1}`} className="grid gap-2">
      <h4 className="text-[0.6875rem] font-extrabold tracking-wide text-berry uppercase">Beside last year</h4>
      <ul className="grid gap-1.5">
        {data.lines.map((line) => (
          <li key={`${line.kind}-${line.name}`}>
            <ComparisonLine line={line} toDate={data.to_date} />
          </li>
        ))}
      </ul>
    </section>
  )
}
