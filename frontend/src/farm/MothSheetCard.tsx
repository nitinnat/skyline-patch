import { useEffect, useMemo } from 'react'
import { useGarden, useMothSheet } from '../api/queries'
import type { FarmOut } from '../api/types'
import { MothIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { count } from '../labels'
import { CATCH_SOURCE, type Caught, catchOf, type Night, nightsOf } from '../world/mothSheet'
import { usePlates } from './usePlates'

export const mothSheetPlaced = ({ decorations }: Pick<FarmOut, 'decorations'>) =>
  decorations.some(({ item_key, x }) => item_key === 'moth_sheet' && x !== null)

const shortDay = (date: string) => new Date(`${date}T12:00Z`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

const conditions = ({ duskF, midnightF, gustMph, moonLit }: Night) =>
  `${Math.round(duskF)}°F at dusk, ${Math.round(midnightF)}°F at midnight, gusts to ${Math.round(gustMph)} mph, the moon ${Math.round(100 * moonLit)}% lit`

const tally = (caught: Caught[]) => caught.reduce((sum, { count }) => sum + count, 0)

function Catch({ caught, plates }: { caught: Caught[]; plates?: Map<string, string> }) {
  if (!caught.length) return <p className="px-1 text-sm font-bold text-ink-soft">No moths came to the light.</p>
  return (
    <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {caught.map(({ visitor, count: many }) => (
        <li key={visitor.key} className="grid content-start gap-1.5 rounded-card bg-cream p-2 shadow-card ring-1 ring-line">
          <div className="relative grid aspect-[4/3] place-items-center overflow-hidden rounded-[0.7rem] bg-radial-[at_50%_40%] from-white to-[#ece6d8]">
            {plates?.has(visitor.key) && (
              <img
                src={plates.get(visitor.key)}
                alt=""
                className="size-full object-contain transition-opacity duration-300 ease-(--ease-out) starting:opacity-0"
              />
            )}
            <span className="tabular absolute top-1.5 right-1.5 rounded-full bg-cream/95 px-1.5 py-0.5 text-xs font-extrabold text-leaf-deep shadow-chip ring-1 ring-line">
              ×{many}
            </span>
          </div>
          <p className="px-0.5 font-display text-[0.95rem] leading-tight font-semibold text-balance">{visitor.name}</p>
        </li>
      ))}
    </ul>
  )
}

// The moth sheet: last night's catch with the night it came from, and the nights before it, each drawn by the game
// from that night's real weather and the moon. Every night it was out stays to be read; nothing is lost by not looking.
export function MothSheetCard({ met, onMet }: { met: string[] | undefined; onMet: (kind: string) => void }) {
  const { data: sheet } = useMothSheet(true)
  const { data: garden } = useGarden()
  const plates = usePlates()
  const nights = useMemo(
    () => (sheet && garden ? nightsOf(sheet.hours, garden, sheet.since, new Date()).map((night) => ({ night, caught: catchOf(night) })) : []),
    [sheet, garden],
  )
  const caught = useMemo(() => [...new Set(nights.flatMap(({ caught }) => caught.map(({ visitor }) => visitor.key)))], [nights])
  useEffect(() => {
    for (const key of caught) if (met && !met.includes(key)) onMet(key)
  }, [caught, met, onMet])
  if (!sheet || !garden) return null
  const [last, ...before] = nights
  return (
    <section aria-label="Moth sheet" className="grid gap-2.5 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line">
      <div className="flex items-center gap-3 px-1">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#efe9dc] text-wood ring-1 ring-line">
          <MothIcon size={26} />
        </span>
        <div className="grid flex-1 gap-0.5">
          <h3 className="font-display text-lg leading-tight font-semibold">
            {last ? `${shortDay(last.night.date)}: ${count(tally(last.caught), 'moth')}` : 'Out from tonight'}
          </h3>
          <p className="text-xs font-bold text-pretty text-ink-soft">
            {last ? conditions(last.night) : 'The light comes on at dusk. Look in the morning to see what came.'}
          </p>
        </div>
      </div>
      {last && <Catch caught={last.caught} plates={plates} />}
      {before.length > 0 && (
        <ul aria-label="Nights before" className="grid gap-1 px-1">
          {before.map(({ night, caught }) => (
            <li key={night.date} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="shrink-0 font-extrabold">{shortDay(night.date)}</span>
              <span className="text-right text-xs text-pretty text-ink-soft">
                {caught.length ? caught.map(({ visitor, count: many }) => `${visitor.name}${many > 1 ? ` ×${many}` : ''}`).join(', ') : 'None came'}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="px-1 text-xs text-pretty text-ink-soft">
        The catch is the game's, drawn from each night's real weather: warm, still nights bring more moths to a light and
        a bright moon fewer. Source:{' '}
        <a className="underline" href={CATCH_SOURCE} target="_blank" rel="noreferrer">
          Yela and Holyoak, 1997
        </a>
        .
      </p>
    </section>
  )
}

// The placed moth sheet tapped on the farm opens its card straight away.
export function MothSheetSheet({ met, onMet, onClose, onCover }: { met: string[] | undefined; onMet: (kind: string) => void; onClose: () => void; onCover?: (cover: Cover) => void }) {
  return (
    <Sheet
      title="Moth sheet"
      media={
        <SheetIcon>
          <MothIcon size={26} />
        </SheetIcon>
      }
      snap
      onClose={onClose}
      onCover={onCover}
    >
      <MothSheetCard met={met} onMet={onMet} />
    </Sheet>
  )
}
