import { useEffect, useState } from 'react'
import type { FarmOut } from '../api/types'
import { CheckIcon, DecorationIcon } from '../components/icons'
import { play } from '../components/sound'
import type { Season } from '../world/season'
import { HenhouseCard, henhousePlaced } from './HenhouseCard'
import { HiveCard, hivePlaced } from './HiveCard'
import { Landmarks } from './Landmarks'
import { celebrate, collection, SEASON_NAMES, uncelebrated } from './seasonal'

export function Collection({ farm, now }: { farm: FarmOut; now: Season }) {
  const rows = collection(farm)
  const [fresh] = useState(() => uncelebrated(rows.filter((row) => row.complete).map((row) => row.season)))
  useEffect(() => {
    if (!fresh.length) return
    play('collected')
    celebrate(fresh)
  }, [fresh])
  return (
    <div className="grid gap-3">
      {hivePlaced(farm) && <HiveCard />}
      {henhousePlaced(farm) && <HenhouseCard />}
      <Landmarks farm={farm} />
      <p className="text-sm font-semibold text-ink-soft">
        Three pieces for each season. The shop's shelf changes with the seasons, and every piece comes back each year.
      </p>
      <ul className="grid gap-2.5">
        {rows.map(({ season, slots, complete }) => {
          const name = SEASON_NAMES[season]
          const count = slots.filter((slot) => slot.owned).length
          return (
            <li
              key={season}
              aria-label={`${name}, ${count} of ${slots.length}${complete ? ', complete' : ''}`}
              className={
                'relative grid gap-2 overflow-hidden rounded-card bg-cream/90 p-2.5 shadow-chip ' +
                (complete ? 'ring-2 ring-coin shadow-[0_0_0_3px_rgb(244_189_63/0.25)]' : 'ring-1 ring-line')
              }
            >
              {fresh.includes(season) && (
                <span
                  aria-hidden
                  className={
                    'pointer-events-none absolute inset-0 bg-linear-to-r from-transparent via-white/70 to-transparent ' +
                    'bg-size-[200%_100%] animate-[shimmer_1.3s_var(--ease-out)_1_both] motion-reduce:hidden'
                  }
                />
              )}
              <div className="flex items-center justify-between gap-2 px-1">
                <h3 className="font-display text-lg leading-tight font-semibold">{name}</h3>
                {complete ? (
                  <span
                    className={
                      'flex items-center gap-1 rounded-full bg-coin-soft px-2.5 py-0.5 text-xs font-extrabold text-[#7a5408] ' +
                      `ring-1 ring-coin/40 ${fresh.includes(season) ? 'animate-pop motion-reduce:animate-none' : ''}`
                    }
                  >
                    <CheckIcon size={13} strokeWidth={2.6} />
                    Complete
                  </span>
                ) : (
                  <span className="tabular text-xs font-extrabold text-ink-soft">
                    {count} of {slots.length}
                  </span>
                )}
              </div>
              <ul className="grid grid-cols-3 gap-2">
                {slots.map(({ item, owned }) => (
                  <li
                    key={item.key}
                    className={
                      'grid content-start justify-items-center gap-1 rounded-[0.9rem] p-2 text-center ' +
                      (owned ? 'bg-radial-[at_50%_40%] from-white to-floor' : 'bg-ink/[0.04]')
                    }
                  >
                    <DecorationIcon item={item.key} size={48} className={owned ? '' : 'opacity-[0.16] brightness-0'} />
                    <span className={`text-xs leading-tight font-extrabold ${owned ? '' : 'text-ink-soft'}`}>
                      {owned || season === now ? item.name : name}
                    </span>
                    {!owned && <span className="sr-only">Not collected yet, on the shop's shelf each {season}</span>}
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
