import { useState } from 'react'
import { useBroods, useRestoration, useSketches } from '../api/queries'
import type { FarmOut, Sighting, Sketch } from '../api/types'
import { Button } from '../components/ui'
import { firstRaised } from '../world/broods'
import { DIETS, genusOf } from '../world/hosts'
import { gardenDay } from '../world/season'
import { sketchesOf } from '../world/sketches'
import { type Body, drewIt, hint, type Visitor, VISITORS } from '../world/visitors'
import { yardAt } from './edit'
import { meadowHosts } from './meadowPlot'
import { QuietCountCard } from './QuietCount'
import { SeenForRealForm, SeenForRealMark } from './SeenForReal'
import { SketchStrip } from './Sketches'
import { usePlates } from './usePlates'
import { WhenToLook } from './WhenToLook'
import { useVisitorsAbout } from './VisitorHint'
import { woodlandHosts } from './woodland'

const SHELVES: { label: string; bodies: Body[]; noun: [string, string] }[] = [
  { label: 'Birds', bodies: ['bird'], noun: ['bird', 'birds'] },
  { label: 'Butterflies', bodies: ['butterfly'], noun: ['butterfly', 'butterflies'] },
  { label: 'Moths', bodies: ['moth'], noun: ['moth', 'moths'] },
  { label: 'Bees and dragonflies', bodies: ['bee'], noun: ['insect', 'insects'] },
  { label: 'Fireflies', bodies: ['beetle'], noun: ['firefly', 'fireflies'] },
  { label: 'Mammals', bodies: ['mammal'], noun: ['mammal', 'mammals'] },
  { label: 'Frogs and toads', bodies: ['amphibian'], noun: ['frog or toad', 'frogs and toads'] },
  { label: 'Bats', bodies: ['bat'], noun: ['bat', 'bats'] },
]

const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

// "Kale (West balcony)" for each of his plants, "Meadow (North field)" for each sown meadow and "Woodland edge (North
// field)" for each woodland edge, that a visitor's caterpillars eat, by visitor.
export function gardenHosts({ pots, layout }: Pick<FarmOut, 'pots' | 'layout'>, meadow: { latin: string; plant: string }[] = []) {
  const grown = new Map<string, string[]>()
  for (const { key } of VISITORS) {
    const genera = new Set(DIETS[key]?.hosts.map(({ genus }) => genus))
    const eaten = (scientific: string | null) => !!scientific && genera.has(genusOf(scientific) ?? '')
    const names = [
      ...pots.flatMap((pot) => {
        const yard = yardAt({ layout }, { x: pot.tile_x, y: pot.tile_y })
        return pot.plants
          .filter(({ scientific_name }) => eaten(scientific_name))
          .map(({ name }) => (yard ? `${capital(name)} (${yard.name})` : capital(name)))
      }),
      ...meadow.filter(({ latin }) => eaten(latin)).map(({ plant }) => plant),
    ]
    if (names.length) grown.set(key, [...new Set(names)])
  }
  return grown
}

function Diet({ visitor, grown }: { visitor: Visitor; grown?: string[] }) {
  const diet = DIETS[visitor.key]
  if (!diet) return null
  const sources = [...new Set(diet.hosts.map(({ source }) => source))]
  return (
    <>
      <p className="text-xs text-ink-soft text-pretty">
        Caterpillars feed on: {diet.eats}.{' '}
        {sources.map((source, i) => (
          <a
            key={source}
            href={source}
            target="_blank"
            rel="noreferrer"
            className="font-extrabold whitespace-nowrap text-leaf-deep underline decoration-leaf/40 underline-offset-2"
          >
            {sources.length > 1 ? `Source ${i + 1}` : 'Source'}
            {i < sources.length - 1 && ' '}
          </a>
        ))}
      </p>
      {grown && <p className="text-xs font-extrabold text-pretty text-leaf-deep">In your garden: {grown.join(', ')}</p>}
    </>
  )
}

function Plate({
  visitor,
  plate,
  day,
  real,
  raised,
  grown,
  sketches,
  timezone,
}: {
  visitor: Visitor
  plate?: string
  day?: string
  real?: Sighting
  raised?: string
  grown?: string[]
  sketches: Sketch[]
  timezone: string
}) {
  const [open, setOpen] = useState(false)
  const acts = sketchesOf(visitor.key).length
  return (
    <li className={`grid content-start gap-2 rounded-card bg-cream p-2.5 shadow-card ring-1 ring-line ${open ? 'col-span-2' : ''}`}>
      <div className="grid aspect-square place-items-center overflow-hidden rounded-[0.8rem] bg-radial-[at_50%_40%] from-white to-floor">
        {plate && (
          <img src={plate} alt="" className="size-full object-contain transition-opacity duration-300 ease-(--ease-out) starting:opacity-0" />
        )}
      </div>
      <div className="grid gap-0.5 px-1 pb-1">
        <p className="font-display text-[1.0625rem] leading-tight font-semibold text-balance">{visitor.name}</p>
        {day && <p className="text-xs font-extrabold text-leaf-deep">Met {day}</p>}
        {raised && <p className="text-xs font-extrabold text-leaf-deep">Raised here {raised}</p>}
        {day && <p className="text-xs text-ink-soft text-pretty">{drewIt(visitor)}</p>}
        <WhenToLook visitor={visitor.key} />
        {real && <SeenForRealMark sighting={real} />}
        <Diet visitor={visitor} grown={grown} />
        {acts > 0 && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
            className="pressable mt-1 flex min-h-9 items-center justify-between gap-2 rounded-full bg-[#f7f1e4] px-3 text-xs font-extrabold ring-1 ring-line"
          >
            Sketches
            <span className="tabular text-ink-soft">
              {sketches.length} of {acts}
            </span>
          </button>
        )}
      </div>
      {open && <SketchStrip visitorKey={visitor.key} sketches={sketches} timezone={timezone} outline={plate} />}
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
export function FieldGuidePage({
  sightings,
  timezone,
  farm,
}: {
  sightings: Sighting[]
  timezone: string
  farm: FarmOut
}) {
  const plates = usePlates()
  const [logging, setLogging] = useState(false)
  const [logged, setLogged] = useState<string>()
  const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: timezone })
  const met = new Map(
    sightings.flatMap(({ kind, first_seen_at }) => (first_seen_at ? [[kind, date.format(new Date(first_seen_at))]] : [])),
  )
  const real = new Map(sightings.filter(({ real_count }) => real_count > 0).map((sighting) => [sighting.kind, sighting]))
  const found = (key: string) => met.has(key) || real.has(key)
  const count = VISITORS.filter(({ key }) => found(key)).length
  const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })
  const raised = new Map([...firstRaised(useBroods().data ?? [])].map(([kind, on]) => [kind, day.format(new Date(on))]))
  const nearby = useVisitorsAbout().length
  const restoration = useRestoration().data
  const today = gardenDay(timezone, new Date())
  const grown = gardenHosts(
    farm,
    restoration && [
      ...meadowHosts(farm, { plots: restoration.plots, region: restoration.region?.key ?? null, natives: restoration.natives, pondEdge: [], shrubs: [], today }),
      ...woodlandHosts(farm, restoration.plots, restoration.shrubs, today),
    ],
  )
  const sketches = useSketches().data ?? []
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
        {logging ? (
          <SeenForRealForm
            timezone={timezone}
            onClose={(saved) => {
              setLogging(false)
              setLogged(saved && VISITORS.find(({ key }) => key === saved.kind)?.name)
            }}
          />
        ) : (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Button size="sm" onClick={() => setLogging(true)}>
              Seen one for real?
            </Button>
            {logged && (
              <p role="status" className="text-sm font-extrabold text-leaf-deep">
                {logged} saved, seen for real.
              </p>
            )}
          </div>
        )}
        <QuietCountCard onReal={() => setLogging(true)} />
      </div>
      {SHELVES.map(({ label, bodies, noun }) => {
        const shelf = VISITORS.filter(({ body }) => bodies.includes(body))
        const unmet = shelf.filter(({ key }) => !found(key))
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
                .filter(({ key }) => found(key))
                .map((visitor) => (
                  <Plate
                    key={visitor.key}
                    visitor={visitor}
                    day={met.get(visitor.key)}
                    real={real.get(visitor.key)}
                    raised={raised.get(visitor.key)}
                    plate={plates?.get(visitor.key)}
                    grown={grown.get(visitor.key)}
                    sketches={sketches.filter(({ visitor_key }) => visitor_key === visitor.key)}
                    timezone={timezone}
                  />
                ))}
              {unmet.length > 0 && <StillToFind unmet={unmet} noun={noun} plates={plates} />}
            </ul>
          </section>
        )
      })}
    </>
  )
}
