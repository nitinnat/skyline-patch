import { useQuery } from '@tanstack/react-query'
import type { ReactNode } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { OutlookDay, OutlookNote, OutlookNoteKind } from '../api/types'
import { ConditionIcon, RainIcon, ShelterIcon, SunIcon, WindIcon } from '../components/icons'

const NOTE_MARKS: Record<OutlookNoteKind, { tint: string; icon: ReactNode }> = {
  cold: { tint: 'bg-shield-soft text-shield', icon: <ShelterIcon size={14} /> },
  heat: { tint: 'bg-sun-soft', icon: <SunIcon size={14} /> },
  wind: { tint: 'bg-floor text-wood', icon: <WindIcon size={14} /> },
  rain: { tint: 'bg-water-soft text-water', icon: <RainIcon size={14} /> },
}

const DAY_MS = 86_400_000
const noon = (day: string) => new Date(`${day}T12:00:00Z`)

const dayName = (day: string, today: string | undefined) =>
  today && noon(day).getTime() - noon(today).getTime() === DAY_MS
    ? 'Tomorrow'
    : noon(day).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })

function Note({ note }: { note: OutlookNote }) {
  return (
    <p className="flex items-start gap-2.5 text-[0.8125rem] leading-snug font-semibold text-ink-soft">
      <span className={`mx-1 mt-px grid size-6 shrink-0 place-items-center rounded-full ${NOTE_MARKS[note.kind].tint}`}>
        {NOTE_MARKS[note.kind].icon}
      </span>
      <span className="min-w-0 pt-0.5">{note.text}</span>
    </p>
  )
}

function Day({ day, today }: { day: OutlookDay; today: string | undefined }) {
  const sky = day.sky === 'unknown' ? null : day.sky
  return (
    <li className="grid gap-1.5 py-2.5">
      <div className="flex items-center gap-2.5">
        {/* A day whose sky the forecast did not give has a plain tile, never a guess and never a blue sky. */}
        <span
          className={
            'grid size-8 shrink-0 place-items-center rounded-[0.6rem] ' +
            (sky ? 'bg-linear-to-b from-[#8cc7ee] to-[#d4ebf8]' : 'bg-floor')
          }
        >
          {sky && <ConditionIcon condition={sky} size={24} />}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-extrabold">{dayName(day.day, today)}</span>
        <span className="tabular shrink-0 text-sm font-extrabold">
          <span className="sr-only">High </span>
          {Math.round(day.temp_max_f)}°
          <span className="ml-2 font-bold text-ink-soft">
            <span className="sr-only">low </span>
            {Math.round(day.temp_min_f)}°
          </span>
        </span>
      </div>
      {day.notes.map((note) => (
        <Note key={note.kind} note={note} />
      ))}
    </li>
  )
}

/** The forecast days after today. It is always the real forecast, so under a chosen sky it says so. */
export function DaysAhead({ today, live }: { today: string | undefined; live: boolean }) {
  const outlook = useQuery({ queryKey: keys.outlook, queryFn: api.outlook })
  return (
    <section aria-labelledby="days-ahead" className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <h3 id="days-ahead" className="text-sm font-extrabold">
          The days ahead
        </h3>
        <p className="text-xs font-bold whitespace-nowrap text-ink-soft">
          {live ? 'Forecast, in °F' : 'The real forecast, not the chosen sky'}
        </p>
      </div>
      {outlook.data?.days.length ? (
        <div className="divide-y divide-line rounded-card bg-cream px-3.5 ring-1 ring-line">
          {/* What holds on most of the days is said once here, and the days below leave it out. */}
          {outlook.data.week.length > 0 && (
            <div className="grid gap-1.5 py-2.5">
              {outlook.data.week.map((note) => (
                <Note key={note.text} note={note} />
              ))}
            </div>
          )}
          <ol className="divide-y divide-line">
            {outlook.data.days.map((day) => (
              <Day key={day.day} day={day} today={today} />
            ))}
          </ol>
        </div>
      ) : outlook.isPending ? (
        <div aria-hidden className="skeleton h-78 rounded-card" />
      ) : (
        <p className="rounded-card bg-cream px-3.5 py-2.5 text-sm font-semibold text-ink-soft ring-1 ring-line">
          Forecast unavailable
        </p>
      )}
    </section>
  )
}
