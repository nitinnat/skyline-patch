import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys, useCoop, useGarden } from '../api/queries'
import type { FarmOut } from '../api/types'
import { EggIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { count } from '../labels'
import { dayLength } from '../world/sun'

const DAY = 86400000

export const henhousePlaced = ({ decorations }: Pick<FarmOut, 'decorations'>) =>
  decorations.some(({ item_key, x }) => item_key === 'henhouse' && x !== null)

export const hoursAndMinutes = (hours: number) => {
  const minutes = Math.round(hours * 60)
  return `${Math.floor(minutes / 60)} h ${minutes % 60} m`
}

// The next day within a year when the light crosses the hens' steady-laying hours, the way it is going, if it ever does.
export function lightTurn(lat: number, from: Date, steady: number) {
  const steadyOn = (day: number) => dayLength(lat, new Date(from.getTime() + day * DAY)) >= steady
  const now = steadyOn(0)
  for (let day = 1; day <= 366; day++) {
    if (steadyOn(day) !== now) return { on: new Date(from.getTime() + day * DAY), steady: !now }
  }
  return null
}

const shortDay = (on: Date) => on.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })

// The placed henhouse: the eggs in the nest boxes, today's real daylight and what it means for laying, and a collect that
// takes the whole eggs to the larder. Nothing is lost by leaving them; a full coop simply stops filling.
export function HenhouseCard() {
  const client = useQueryClient()
  const { data: coop } = useCoop()
  const { data: garden } = useGarden()
  const collect = useMutation({
    mutationFn: api.collectEggs,
    onSuccess: async (collected) => {
      play('collected')
      client.setQueryData(keys.coop, collected)
      await client.invalidateQueries({ queryKey: keys.larder })
    },
  })
  if (!coop) return null
  const full = coop.eggs >= coop.holds
  const steady = coop.daylight >= coop.steady_hours
  const turn = garden && lightTurn(garden.latitude, new Date(), coop.steady_hours)
  return (
    <section aria-label="Henhouse" className="grid gap-2.5 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line">
      <div className="flex items-center gap-3 px-1">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#f6ecd8] text-wood ring-1 ring-line">
          <EggIcon size={26} />
        </span>
        <div className="grid flex-1 gap-0.5">
          <h3 className="font-display text-lg leading-tight font-semibold">Henhouse</h3>
          <p className="text-xs font-bold text-pretty text-ink-soft">
            {hoursAndMinutes(coop.daylight)} of daylight today, so the {coop.hens} hens{' '}
            {steady ? 'are in full lay.' : `lay about ${coop.daily.toFixed(1)} eggs a day.`}
            {turn && ` ${turn.steady ? 'Full lay again from' : 'Laying slows after'} ${shortDay(turn.on)}.`}
          </p>
        </div>
      </div>
      <div className="grid gap-1 px-1">
        <div className="flex items-baseline justify-between text-sm font-extrabold">
          <span>Eggs</span>
          <span className="tabular">
            {Math.floor(coop.eggs)} of {coop.holds}
            {full ? ', full' : ''}
          </span>
        </div>
        <div
          role="meter"
          aria-label="Eggs in the nest boxes"
          aria-valuemin={0}
          aria-valuemax={coop.holds}
          aria-valuenow={coop.eggs}
          className="h-2.5 overflow-hidden rounded-full bg-ink/8"
        >
          <div
            className="h-full rounded-full bg-linear-to-r from-[#e3cfa6] to-[#f7ead0] ring-1 ring-[#d6bf92] ring-inset transition-[width] duration-500 ease-out"
            style={{ width: `${(100 * coop.eggs) / coop.holds}%` }}
          />
        </div>
      </div>
      <p className="px-1 text-xs text-pretty text-ink-soft">
        Hens stay in lay with at least {coop.steady_hours} hours of light a day, and an egg takes 26 hours to form; on
        shorter days the farm's hens lay less, in step with the light. Source:{' '}
        <a className="underline" href={coop.source} target="_blank" rel="noreferrer">
          Extension Foundation
        </a>
        .
      </p>
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs font-extrabold text-ink-soft">{count(coop.collected, 'egg')} to the larder so far</span>
        <Button look="coin" size="sm" disabled={coop.eggs < 1 || collect.isPending} onClick={() => collect.mutate()}>
          Collect eggs
        </Button>
      </div>
      <ErrorText error={collect.error} />
    </section>
  )
}

// The placed henhouse tapped on the farm opens its card straight away, as the Collection shows it.
export function HenhouseSheet({ onClose, onCover }: { onClose: () => void; onCover?: (cover: Cover) => void }) {
  return (
    <Sheet
      title="Henhouse"
      media={
        <SheetIcon>
          <EggIcon size={26} />
        </SheetIcon>
      }
      snap
      onClose={onClose}
      onCover={onCover}
    >
      <HenhouseCard />
    </Sheet>
  )
}
