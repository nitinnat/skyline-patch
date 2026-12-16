import { useQuery } from '@tanstack/react-query'
import { api } from '../api/client'
import type { TrialRecord, TrialVerdict } from '../api/types'
import { Pill } from '../components/ui'
import { count } from '../labels'
import { CropMark } from './CropMark'

export const TRIAL_RECORDS = ['trial-records']

export const VERDICT_LABELS: Record<TrialVerdict, string> = {
  well: 'Grew well here',
  slow: 'Grew slowly here',
  cold: 'Struggled in the cold',
  heat: 'Struggled in the heat',
  wind: 'Struggled in the wind',
  unfinished: 'Ended before harvest',
}

const VERDICT_TONES: Record<TrialVerdict, string> = {
  well: 'bg-leaf/12 text-leaf-deep',
  slow: 'bg-sun-soft text-wood',
  cold: 'bg-shield-soft text-shield',
  heat: 'bg-sun-soft text-wood',
  wind: 'bg-shield-soft text-shield',
  unfinished: 'bg-gem-soft text-gem',
}

const dateLabel = (day: string) => new Date(`${day}T12:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

export const VerdictPill = ({ verdict }: { verdict: TrialVerdict }) => <Pill className={`justify-self-start ${VERDICT_TONES[verdict]}`}>{VERDICT_LABELS[verdict]}</Pill>

export function Reasons({ reasons }: { reasons: string[] }) {
  return (
    <ul className="grid list-disc gap-0.5 pl-4 text-sm text-ink-soft marker:text-ink-soft/50">
      {reasons.map((reason) => (
        <li key={reason} className="tabular">
          {reason}
        </li>
      ))}
    </ul>
  )
}

export function recordDates(record: TrialRecord) {
  const went = record.sown_on ?? record.planted_out_on ?? record.ended_on
  return `${record.sown_on ? 'Sown' : 'Planted out'} ${dateLabel(went)} · ended ${dateLabel(record.ended_on)}`
}

// The trials he ended, each with the verdict its own weather gave it: the farm's, never part of the garden's record.
export function PastTrials() {
  const records = useQuery({ queryKey: TRIAL_RECORDS, queryFn: api.trialRecords })
  if (!records.data?.length) return null
  return (
    <section aria-label="Past trials" className="grid gap-2">
      <p className="font-extrabold">Past trials · the farm's</p>
      {records.data.map((record) => (
        <article key={record.id} aria-label={record.name} className="grid gap-2 rounded-card bg-cream p-3 ring-1 ring-line">
          <div className="flex items-center gap-3">
            {record.look && record.form && (
              <span className="relative size-9 shrink-0 overflow-hidden rounded-[0.5rem] bg-[#7a5638]">
                <CropMark crop={{ name: record.name, model: record.model, form: record.form, look: record.look }} className="absolute inset-0 size-full scale-[1.3]" />
              </span>
            )}
            <div className="grid min-w-0 flex-1 leading-tight">
              <p className="truncate font-extrabold">{record.name}</p>
              <p className="tabular text-sm text-ink-soft">{`${count(record.count, 'plant')} · ${recordDates(record)}`}</p>
            </div>
          </div>
          <VerdictPill verdict={record.verdict} />
          <Reasons reasons={record.reasons} />
        </article>
      ))}
    </section>
  )
}
