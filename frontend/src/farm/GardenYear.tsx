import { useGardenYear } from '../api/queries'
import { CheckIcon, DecorationIcon } from '../components/icons'
import { onDay } from '../garden/Journal'
import { SEASON_NAMES, SEASON_TINTS } from './seasonal'

export const PAVILION_STAGES = ['Pavilion footings', 'Pavilion frame', 'Roofed pavilion', 'Garden pavilion']

// The year-long goal: a seasonal project claimed in each season builds the pavilion up a stage. A season not kept
// this year simply waits for the next.
export function GardenYear() {
  const year = useGardenYear().data
  if (!year) return null
  const { stage, seasons } = year
  return (
    <section aria-label="The Garden Year" className="grid gap-2.5 rounded-card bg-cream/90 p-3.5 shadow-chip ring-1 ring-line">
      <div className="flex items-center gap-3">
        <DecorationIcon item={`pavilion_${Math.max(stage, 1)}`} size={52} className={stage ? '' : 'opacity-[0.16] brightness-0'} />
        <div className="grid min-w-0 gap-0.5">
          <h3 className="font-display text-lg leading-tight font-semibold">The Garden Year</h3>
          <p className="text-sm text-pretty text-ink-soft">
            {stage === 4
              ? 'The garden pavilion is finished, a season of your garden in every timber.'
              : 'Finish a seasonal project in each season and a timber pavilion goes up on the farm, a stage at a time.'}
          </p>
        </div>
      </div>
      <p className="text-xs font-extrabold text-ink-soft">
        {stage ? `${PAVILION_STAGES[stage - 1]}, ${stage} of 4` : 'Not started, 0 of 4'}
      </p>
      <ul className="grid grid-cols-4 gap-1.5">
        {seasons.map(({ season, kept_on }) => (
          <li
            key={season}
            className={`grid justify-items-center gap-0.5 rounded-[0.9rem] px-1 py-2 text-center ring-1 ${kept_on ? SEASON_TINTS[season] : 'bg-ink/[0.04] ring-transparent'}`}
          >
            <span className="text-xs font-extrabold">{SEASON_NAMES[season]}</span>
            {kept_on ? (
              <span className="flex items-center gap-0.5 text-[0.7rem] font-bold text-leaf">
                <CheckIcon size={11} strokeWidth={2.6} />
                {onDay(kept_on, { month: 'short', year: 'numeric' })}
              </span>
            ) : (
              <span className="text-[0.7rem] font-bold text-ink-soft">Any year</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
