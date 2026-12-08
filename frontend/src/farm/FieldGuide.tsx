import { useEffect, useState } from 'react'
import type { Sighting } from '../api/types'
import { type Body, drewIt, hint, type Visitor, VISITORS } from '../world/visitors'
import { useVisitorsAbout } from './VisitorHint'

// After the sheet has slid up, so drawing the plates never stutters its opening. They load with three.js, which the
// page itself does not need.
const PLATES_AFTER_MS = 480

const SHELVES: { label: string; bodies: Body[]; noun: [string, string] }[] = [
  { label: 'Birds', bodies: ['bird'], noun: ['bird', 'birds'] },
  { label: 'Butterflies', bodies: ['butterfly'], noun: ['butterfly', 'butterflies'] },
  { label: 'Moths', bodies: ['moth'], noun: ['moth', 'moths'] },
  { label: 'Bees and dragonflies', bodies: ['bee'], noun: ['insect', 'insects'] },
]

function Plate({ visitor, plate, day }: { visitor: Visitor; plate?: string; day?: string }) {
  return (
    <li className="grid content-start gap-2 rounded-card bg-cream p-2.5 shadow-card ring-1 ring-line">
      <div className="grid aspect-square place-items-center overflow-hidden rounded-[0.8rem] bg-radial-[at_50%_40%] from-white to-floor">
        {plate && (
          <img src={plate} alt="" className="size-full object-contain transition-opacity duration-300 ease-(--ease-out) starting:opacity-0" />
        )}
      </div>
      <div className="grid gap-0.5 px-1 pb-1">
        <p className="font-display text-[1.0625rem] leading-tight font-semibold text-balance">{visitor.name}</p>
        <p className="text-xs font-extrabold text-leaf-deep">Met {day}</p>
        <p className="text-xs text-ink-soft text-pretty">{drewIt(visitor)}</p>
      </div>
    </li>
  )
}

// The visitors of a shelf still to come, as one card: a silhouette and where and when to look, never their names.
function StillToFind({ unmet, noun, plates }: { unmet: Visitor[]; noun: [string, string]; plates?: Map<string, string> }) {
  return (
    <li className="col-span-2 flex items-start gap-3.5 rounded-card bg-cream/70 p-3 ring-1 ring-line ring-inset">
      <span aria-hidden className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-[0.8rem] bg-ink/[0.05]">
        {plates?.has(unmet[0].key) && (
          <img
            src={plates.get(unmet[0].key)}
            alt=""
            className="size-full object-contain opacity-[0.16] brightness-0 transition-opacity duration-300 starting:opacity-0"
          />
        )}
      </span>
      <div className="grid min-w-0 gap-1">
        <p className="font-display text-[1.0625rem] leading-tight font-semibold">
          {unmet.length} more {noun[unmet.length === 1 ? 0 : 1]} to find
        </p>
        <ul aria-label="Where to look" className="grid gap-0.5 text-[0.8125rem] leading-snug text-ink-soft">
          {[...new Set(unmet.map(hint))].map((where) => (
            <li key={where} className="flex gap-1.5 text-pretty">
              <span aria-hidden className="mt-[0.45em] size-1 shrink-0 rounded-full bg-leaf/60" />
              {where}
            </li>
          ))}
        </ul>
      </div>
    </li>
  )
}

// Every visitor the farm can draw, shelf by shelf: those met as plates with their picture, the day of the first meeting
// and what drew them; the rest as one card of hints of when and where they come.
export function FieldGuidePage({ sightings, timezone }: { sightings: Sighting[]; timezone: string }) {
  const [plates, setPlates] = useState<Map<string, string>>()
  useEffect(() => {
    let gone = false
    const timer = setTimeout(
      () => import('../world/portraits').then(async ({ portraits }) => {
        if (gone) return
        const images = await portraits()
        if (!gone) setPlates(images)
      }),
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
      {SHELVES.map(({ label, bodies, noun }) => {
        const shelf = VISITORS.filter(({ body }) => bodies.includes(body))
        const unmet = shelf.filter(({ key }) => !met.has(key))
        return (
          <section key={label} aria-label={label} className="grid gap-2.5">
            <h3 className="flex items-baseline justify-between text-xs font-extrabold tracking-wide text-ink-soft uppercase">
              {label}
              <span className="tabular">
                {shelf.length - unmet.length} of {shelf.length}
              </span>
            </h3>
            <ul className="grid grid-cols-2 gap-2.5">
              {shelf
                .filter(({ key }) => met.has(key))
                .map((visitor) => (
                  <Plate key={visitor.key} visitor={visitor} day={met.get(visitor.key)} plate={plates?.get(visitor.key)} />
                ))}
              {unmet.length > 0 && <StillToFind unmet={unmet} noun={noun} plates={plates} />}
            </ul>
          </section>
        )
      })}
    </>
  )
}
