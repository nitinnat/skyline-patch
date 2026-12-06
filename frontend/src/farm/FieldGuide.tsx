import { useEffect, useState } from 'react'
import type { Sighting } from '../api/types'
import { type Body, drewIt, hint, type Visitor, VISITORS } from '../world/visitors'
import { useVisitorsAbout } from './VisitorHint'

// After the sheet has slid up, so drawing the plates never stutters its opening. They load with three.js, which the
// page itself does not need.
const PLATES_AFTER_MS = 480

const SHELVES: { label: string; bodies: Body[] }[] = [
  { label: 'Birds', bodies: ['bird'] },
  { label: 'Butterflies', bodies: ['butterfly'] },
  { label: 'Moths', bodies: ['moth'] },
  { label: 'Bees and dragonflies', bodies: ['bee'] },
]

function Plate({ visitor, met, plate, day }: { visitor: Visitor; met: boolean; plate?: string; day?: string }) {
  return (
    <li className="grid content-start gap-2 rounded-card bg-cream p-2.5 shadow-card ring-1 ring-line">
      <div
        className={
          'grid aspect-square place-items-center overflow-hidden rounded-[0.8rem] ' +
          (met ? 'bg-radial-[at_50%_40%] from-white to-floor' : 'bg-ink/[0.04]')
        }
      >
        {plate && (
          <img
            src={plate}
            alt=""
            className={
              'size-full object-contain transition-opacity duration-300 ease-(--ease-out) starting:opacity-0 ' +
              (met ? '' : 'opacity-[0.13] brightness-0')
            }
          />
        )}
      </div>
      {met ? (
        <div className="grid gap-0.5 px-1 pb-1">
          <p className="font-display text-[1.0625rem] leading-tight font-semibold text-balance">{visitor.name}</p>
          <p className="text-xs font-extrabold text-leaf-deep">Met {day}</p>
          <p className="text-xs text-ink-soft text-pretty">{drewIt(visitor)}</p>
        </div>
      ) : (
        <p className="px-1 pb-1 text-[0.8125rem] leading-snug text-ink-soft text-pretty">{hint(visitor)}</p>
      )}
    </li>
  )
}

// Every visitor the farm can draw, as a page of plates: those met with their picture, the day of the first meeting and
// what drew them; the rest as a silhouette and a hint of when and where they come.
export function FieldGuidePage({ sightings, timezone }: { sightings: Sighting[]; timezone: string }) {
  const [plates, setPlates] = useState<Map<string, string>>()
  useEffect(() => {
    let gone = false
    const timer = setTimeout(
      () => import('../world/portraits').then(({ portraits }) => gone || setPlates(portraits())),
      PLATES_AFTER_MS,
    )
    return () => {
      gone = true
      clearTimeout(timer)
    }
  }, [])
  const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: timezone })
  const met = new Map(sightings.map(({ kind, first_seen_at }) => [kind, date.format(new Date(first_seen_at))]))
  const count = VISITORS.filter(({ key }) => met.has(key)).length
  const nearby = useVisitorsAbout().length
  return (
    <>
      <div className="grid gap-2">
        <p className="flex items-baseline justify-between text-sm font-extrabold">
          Visitors met
          <span className="tabular text-ink-soft">
            {count} of {VISITORS.length}
          </span>
        </p>
        <div className="h-1.5 overflow-hidden rounded-full bg-ink/[0.08]">
          <div className="h-full origin-left rounded-full bg-leaf" style={{ transform: `scaleX(${count / VISITORS.length})` }} />
        </div>
        {nearby > 0 && (
          <p role="status" className="text-sm font-extrabold text-leaf-deep">
            {nearby === 1 ? '1 visitor nearby' : `${nearby} visitors nearby`}
          </p>
        )}
        <p className="text-sm text-pretty text-ink-soft">
          Visitors come with the seasons, the weather and the hour, and more come as the garden fills out. Walk up to one,
          or tap it, to add it here.
        </p>
      </div>
      {SHELVES.map(({ label, bodies }) => {
        const shelf = VISITORS.filter(({ body }) => bodies.includes(body))
        return (
          <section key={label} aria-label={label} className="grid gap-2.5">
            <h3 className="flex items-baseline justify-between text-xs font-extrabold tracking-wide text-ink-soft uppercase">
              {label}
              <span className="tabular">
                {shelf.filter(({ key }) => met.has(key)).length} of {shelf.length}
              </span>
            </h3>
            <ul className="grid grid-cols-2 gap-2.5">
              {shelf.map((visitor) => (
                <Plate
                  key={visitor.key}
                  visitor={visitor}
                  met={met.has(visitor.key)}
                  day={met.get(visitor.key)}
                  plate={plates?.get(visitor.key)}
                />
              ))}
            </ul>
          </section>
        )
      })}
    </>
  )
}
