import type { ReactNode } from 'react'
import { useFirsts } from '../api/queries'
import type { Sighting } from '../api/types'
import { CalendarIcon, FruitIcon, MeteorIcon, SnowIcon, StageIcon, SunIcon, WingIcon } from '../components/icons'
import { ErrorText } from '../components/ui'
import { MoonFace } from '../farm/MoonTonight'
import { onDay } from '../garden/Journal'
import { type Coming, type ComingKind, comingEvents, type FirstKind, pastFirsts } from './events'

const heading =
  'flex items-center gap-3 font-display text-lg font-semibold text-wood after:h-px after:flex-1 after:bg-line'
const tile = 'grid size-11 shrink-0 place-items-center rounded-[0.8rem]'
const NIGHT = 'bg-linear-to-b from-[#1d2550] to-[#3b4a7e] text-cream'

function ComingIcon({ kind, south }: { kind: ComingKind; south: boolean }) {
  switch (kind) {
    case 'full-moon':
    case 'new-moon':
      return (
        <span className={`${tile} ${NIGHT}`}>
          <MoonFace phase={kind === 'full-moon' ? 0.5 : 0} south={south} size={28} />
        </span>
      )
    case 'shower':
      return (
        <span className={`${tile} ${NIGHT}`}>
          <MeteorIcon size={22} />
        </span>
      )
    case 'solstice':
    case 'equinox':
      return (
        <span className={`${tile} bg-sun-soft text-wood`}>
          <SunIcon size={24} />
        </span>
      )
    case 'bloom':
      return (
        <span className={`${tile} bg-leaf/12 text-leaf-deep`}>
          <StageIcon stage="blooming" size={22} />
        </span>
      )
    case 'frost':
      return (
        <span className={`${tile} bg-water-soft text-water`}>
          <SnowIcon size={22} />
        </span>
      )
  }
}

const FIRST_ICONS: Record<FirstKind, [string, ReactNode]> = {
  frost: ['bg-water-soft text-water', <SnowIcon size={20} />],
  snow: ['bg-water-soft text-water', <SnowIcon size={20} />],
  flower: ['bg-leaf/12 text-leaf-deep', <StageIcon stage="blooming" size={20} />],
  harvest: ['bg-coin-soft text-wood', <FruitIcon size={20} />],
  visitor: ['bg-sun-soft text-wood', <WingIcon size={20} />],
}

function ComingRow({ event, south }: { event: Coming; south: boolean }) {
  const known = event.at !== null
  return (
    <li
      aria-label={event.title}
      className={
        'flex items-center gap-3 rounded-card p-3 ' +
        (known ? 'bg-cream shadow-chip ring-1 ring-line' : 'border-2 border-dashed border-line')
      }
    >
      <ComingIcon kind={event.kind} south={south} />
      <p className="grid min-w-0 gap-0.5 leading-tight">
        <span className="font-bold">{event.title}</span>
        <span className={`tabular text-sm font-extrabold ${known ? 'text-leaf-deep' : 'text-ink-soft'}`}>{event.when}</span>
        <span className="text-xs text-pretty text-ink-soft">{event.note}</span>
      </p>
    </li>
  )
}

// What is coming in the real sky and in his garden, and what his garden did first this year.
export function CalendarPage({
  latitude,
  longitude,
  timezone,
  sightings,
  now = new Date(),
}: {
  latitude: number
  longitude: number
  timezone: string
  sightings: Sighting[]
  now?: Date
}) {
  const query = useFirsts()
  const firsts = query.data
  const events = comingEvents({ latitude, longitude, timeZone: timezone, now, firsts })
  const past = pastFirsts(firsts, sightings, timezone, now)
  return (
    <>
      {query.isError && <ErrorText error={query.error} />}
      <section aria-label="Coming up" className="grid gap-3">
        <h3 className={heading}>Coming up</h3>
        <ol className="grid gap-2 lg:grid-cols-2">
          {events.map((event) => (
            <ComingRow key={event.kind} event={event} south={latitude < 0} />
          ))}
        </ol>
      </section>
      {firsts && (
        <section aria-label="Firsts this year" className="grid gap-3">
          <h3 className={heading}>Firsts this year</h3>
          {past.length ? (
            <ol className="grid gap-2">
              {past.map(({ kind, title, on, detail }) => (
                <li
                  key={`${kind}-${on}-${detail}`}
                  aria-label={detail ? `${title}: ${detail}` : title}
                  className="flex items-center gap-3 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line"
                >
                  <span className={`${tile} ${FIRST_ICONS[kind][0]}`}>{FIRST_ICONS[kind][1]}</span>
                  <p className="grid min-w-0 flex-1 gap-0.5 leading-tight">
                    <span className="font-bold">{title}</span>
                    {detail && <span className="text-sm text-ink-soft">{detail}</span>}
                  </p>
                  <span className="tabular shrink-0 font-display text-[1.0625rem] font-semibold text-wood">
                    {onDay(on, { month: 'short', day: 'numeric' })}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
                <CalendarIcon size={24} />
              </span>
              <p className="font-display text-lg font-semibold">Nothing yet this year</p>
              <p className="text-sm text-pretty text-ink-soft">
                Your garden's first frost and snow, its first flower and harvest, and each new visitor land here as
                they happen.
              </p>
            </div>
          )}
        </section>
      )}
      <p className="text-xs text-pretty text-ink-soft">
        The moon, the solstices and the equinoxes are worked out for your garden. Meteor shower peaks come from the
        International Meteor Organization's shower calendar. Bloom and frost come from your garden's own records.
      </p>
    </>
  )
}
