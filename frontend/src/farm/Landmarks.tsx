import type { FarmOut } from '../api/types'
import { DecorationIcon } from '../components/icons'

// The Garden Projects' reward pieces: each one earned stands lit with its name, the rest wait as silhouettes. The
// pavilion is one piece at whichever stage it stands, so it takes one slot, finished while it waits.
export function Landmarks({ farm }: { farm: Pick<FarmOut, 'landmarks' | 'decorations'> }) {
  const owned = new Set(farm.decorations.map(({ item_key }) => item_key))
  const stages = farm.landmarks.filter(({ project }) => project === 'garden_year')
  const pavilion = stages.find(({ key }) => owned.has(key)) ?? stages.at(-1)
  const landmarks = farm.landmarks.filter((landmark) => !stages.includes(landmark) || landmark === pavilion)
  const earned = landmarks.filter(({ key }) => owned.has(key)).length
  return (
    <section
      aria-label={`Landmarks, ${earned} of ${landmarks.length}`}
      className="grid gap-2 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line"
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <h3 className="font-display text-lg leading-tight font-semibold">Landmarks</h3>
        <span className="tabular text-xs font-extrabold text-ink-soft">
          {earned} of {landmarks.length}
        </span>
      </div>
      <p className="px-1 text-xs font-bold text-ink-soft">Each Garden Project you finish leaves one on the farm. They are never sold.</p>
      <ul className="grid grid-cols-3 gap-2">
        {landmarks.map(({ key, name }) => {
          const has = owned.has(key)
          return (
            <li
              key={key}
              className={
                'grid content-start justify-items-center gap-1 rounded-[0.9rem] p-2 text-center ' +
                (has ? 'bg-radial-[at_50%_40%] from-white to-floor' : 'bg-ink/[0.04]')
              }
            >
              <DecorationIcon item={key} size={48} className={has ? '' : 'opacity-[0.16] brightness-0'} />
              <span className={`text-xs leading-tight font-extrabold ${has ? '' : 'text-ink-soft'}`}>{name}</span>
              {!has && <span className="sr-only">Not earned yet, from a Garden Project</span>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
