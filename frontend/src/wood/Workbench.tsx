import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { FarmOut } from '../api/types'
import { DecorationIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { count } from '../labels'

// The shed's bench, where the bundles gathered after gales are made into pieces for the farm. A made piece goes into
// the shed to place like any other; nothing is sold or paid for.
export function Workbench({ farm }: { farm: Pick<FarmOut, 'made' | 'wood'> }) {
  const client = useQueryClient()
  const make = useMutation({
    mutationFn: api.makeFromWood,
    onSuccess: () => {
      play('hammer')
      return client.invalidateQueries({ queryKey: keys.farm })
    },
  })
  const { bundles } = farm.wood
  return (
    <section aria-label="Gale wood" className="grid gap-2 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line">
      <div className="flex items-baseline justify-between px-1">
        <h3 className="font-display text-base leading-tight font-semibold">Gale wood</h3>
        <span className="text-xs font-extrabold text-ink-soft tabular">{count(bundles, 'bundle')} of sticks</span>
      </div>
      {bundles === 0 && (
        <p className="px-1 text-xs font-bold text-pretty text-ink-soft">
          After a day with gusts of {farm.wood.gale_mph} mph or more, sticks lie under the farm's trees to gather.
        </p>
      )}
      <div className="grid gap-1.5">
        {farm.made.filter((piece) => piece.bundles).map((piece) => (
          <div key={piece.key} className="flex items-center gap-3 rounded-[0.8rem] bg-white/60 p-1.5 pr-2">
            <span className="grid size-10 place-items-center rounded-[0.7rem] bg-radial-[at_50%_40%] from-white to-floor">
              <DecorationIcon item={piece.key} size={28} />
            </span>
            <span className="grid flex-1 leading-tight">
              <span className="font-extrabold">{piece.name}</span>
              <span className="text-xs font-bold text-ink-soft">{count(piece.bundles, 'bundle')}</span>
            </span>
            <Button
              size="sm"
              aria-label={`Make ${piece.name}`}
              disabled={bundles < piece.bundles || make.isPending}
              onClick={() => make.mutate(piece.key)}
            >
              Make
            </Button>
          </div>
        ))}
      </div>
      <ErrorText error={make.error} />
    </section>
  )
}
