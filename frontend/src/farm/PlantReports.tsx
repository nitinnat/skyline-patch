import { usePlantCards } from '../api/queries'
import type { PlantCard, PlantTiming, Removal, WateringMonth } from '../api/types'
import { LeafIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { ErrorText, Pill } from '../components/ui'
import { onDay } from '../garden/Journal'
import { count, harvestTally } from '../labels'

const day = (on: string) => onDay(on, { month: 'short', day: 'numeric', year: 'numeric' })
const MONTHS = Array.from({ length: 12 }, (_, n) => onDay(`2026-${String(n + 1).padStart(2, '0')}-01`, { month: 'short' }))
const REMOVED: Record<Removal['how'], string> = { harvested: 'harvested whole', cleared: 'cleared', died: 'removed' }
const label = 'text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase'

const range = ([low, high]: [number, number]) => (low === high ? `${low} days` : `${low} to ${high} days`)

// The catalogue gives a season's months in order, so a run of them reads as its first to its last.
const months = (taken: number[]) =>
  taken.length > 1 && taken.every((month, n) => n === 0 || month === (taken[n - 1] % 12) + 1)
    ? `${MONTHS[taken[0] - 1]} to ${MONTHS[taken[taken.length - 1] - 1]}`
    : taken.map((month) => MONTHS[month - 1]).join(', ')

const AGAINST = {
  earlier: ['Earlier than the books', 'bg-leaf/12 text-leaf-deep'],
  within: ['Within the books', 'bg-water-soft text-water'],
  later: ['Logged after the books', 'bg-ink/[0.06] text-ink-soft'],
  in_season: ['In the books’ months', 'bg-leaf/12 text-leaf-deep'],
  out_of_season: ['Outside the books’ months', 'bg-ink/[0.06] text-ink-soft'],
} as const

// What the books say beside his own day, worded no surer than the record: a day counts from sowing only where the
// sowing was logged here, and a stage is logged on or after the day it came.
function booksSay({ on, days, books, months: taken }: PlantTiming, sown: boolean) {
  if (days !== null) return books ? `Day ${days} from sowing; the books say ${range(books)}` : `Day ${days} from sowing`
  if (books && sown) return `The books say ${range(books)} from sowing`
  if (taken) return `The books say ${months(taken)}`
  if (books && on) return `Not sown here, so not counted against the books’ ${range(books)}`
  return null
}

function Milestone({ name, timing, sown }: { name: string; timing: PlantTiming; sown: boolean }) {
  const said = booksSay(timing, sown)
  const verdict = timing.against && AGAINST[timing.against]
  return (
    <div className="grid content-start gap-1">
      <dt className={label}>{name}</dt>
      <dd className="grid content-start gap-1">
        <span className="font-bold">{timing.on ? day(timing.on) : 'Not logged yet'}</span>
        {said && <span className="text-xs text-pretty text-ink-soft">{said}</span>}
        {verdict && <Pill className={`w-fit ${verdict[1]}`}>{verdict[0]}</Pill>}
      </dd>
    </div>
  )
}

const paced = ({ start, waterings, every_days }: WateringMonth) =>
  `${onDay(start, { month: 'short', year: 'numeric' })}: ${
    every_days === null
      ? count(waterings, 'watering')
      : `about every ${every_days === 1 ? 'day' : `${every_days} days`}`
  }`

const host = (source: string) => new URL(source).hostname.replace(/^www\./, '')

function Card({ card }: { card: PlantCard }) {
  const { plant, place, removed, sown_on, flowers, harvest, watering, harvests, picked, frosts_sheltered, sources } = card
  const sown = sown_on !== null
  const empty = !flowers.on && !harvest.on && !watering.length && !harvests && !frosts_sheltered
  return (
    <li aria-label={plant.name} className="grid gap-3 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <div className="flex items-center gap-3">
        <PlantThumb plants={[plant]} className="size-14" />
        <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
          <span className="font-bold">{plant.name}</span>
          <span className="text-xs text-pretty text-ink-soft">
            {place}
            {sown && `, sown ${day(sown_on)}`}
            {removed && `, ${REMOVED[removed.how]} ${day(removed.on)}`}
          </span>
        </span>
        {card.day !== null && (
          <span className="grid shrink-0 justify-items-end gap-0.5">
            <span className="tabular font-display text-xl leading-none font-semibold">{card.day}</span>
            <span className={label}>days from sowing</span>
          </span>
        )}
      </div>
      {empty ? (
        <p className="text-sm text-pretty text-ink-soft">
          Nothing logged yet. Its first flowers, harvests and waterings gather here as you log them.
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-3 border-t border-line pt-3">
            <Milestone name="First flowers" timing={flowers} sown={sown} />
            <Milestone name="First harvest" timing={harvest} sown={sown} />
          </dl>
          {watering.length > 0 && (
            <div className="grid gap-1.5">
              <span className={label}>Watering, month by month</span>
              <span className="flex flex-wrap gap-1.5">
                {watering.map((month) => (
                  <Pill key={month.start} className="tabular bg-water-soft text-water">
                    {paced(month)}
                  </Pill>
                ))}
              </span>
            </div>
          )}
          {(harvests > 0 || frosts_sheltered > 0) && (
            <span className="flex flex-wrap gap-1.5">
              {harvests > 0 && <Pill className="bg-coin-soft text-wood">{harvestTally(harvests, picked)}</Pill>}
              {frosts_sheltered > 0 && (
                <Pill className="bg-ink/[0.06] text-ink-soft">Sheltered through {count(frosts_sheltered, 'frost')}</Pill>
              )}
            </span>
          )}
        </>
      )}
      {sources.length > 0 && (
        <p className="text-xs text-ink-soft">
          Growing times from{' '}
          <a href={sources[0]} target="_blank" rel="noreferrer" className="font-bold underline underline-offset-2">
            {host(sources[0])}
          </a>
          {sources.length > 1 && ` and ${count(sources.length - 1, 'other source')}`}
        </p>
      )}
    </li>
  )
}

// Each plant's own record, set against the catalogue's growing times only as far as the record allows.
export function PlantReports() {
  const cards = usePlantCards()
  const plants = cards.data?.plants ?? []
  return (
    <section aria-label="Your plants" className="grid gap-3">
      <h3 className="flex items-center gap-3 font-display text-lg font-semibold text-wood after:h-px after:flex-1 after:bg-line">
        Your plants
      </h3>
      {cards.isError && <ErrorText error={cards.error} />}
      {cards.isSuccess && !plants.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-leaf-deep ring-1 ring-line">
            <LeafIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">No plants yet</p>
          <p className="text-sm text-pretty text-ink-soft">
            Each plant gets a page here: when it first flowered and cropped against the books, and how often you
            watered it month by month.
          </p>
        </div>
      )}
      <ul className="grid gap-2">
        {plants.map((card) => (
          <Card key={card.plant.id} card={card} />
        ))}
      </ul>
    </section>
  )
}
