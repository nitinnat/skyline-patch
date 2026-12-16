import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys, useHive } from '../api/queries'
import type { FarmOut } from '../api/types'
import { DecorationIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { count } from '../labels'

const jars = (honey: number) => (honey < 10 ? honey.toFixed(1) : Math.floor(honey).toString())

export const hivePlaced = ({ decorations }: Pick<FarmOut, 'decorations'>) =>
  decorations.some(({ item_key, x }) => item_key === 'beehive' && x !== null)

// The placed hive: how full it is, whether the bees are out today and why, and a collect that takes the whole jars.
// Nothing is lost by leaving it; a full hive simply stops filling.
export function HiveCard() {
  const client = useQueryClient()
  const { data: hive } = useHive()
  const collect = useMutation({
    mutationFn: api.collectHoney,
    onSuccess: (collected) => {
      play('collected')
      client.setQueryData(keys.hive, collected)
    },
  })
  if (!hive) return null
  const full = hive.honey >= hive.holds
  return (
    <section aria-label="Beehive" className="grid gap-2.5 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line">
      <div className="flex items-center gap-3 px-1">
        <DecorationIcon item="beehive" size={44} />
        <div className="grid flex-1 gap-0.5">
          <h3 className="font-display text-lg leading-tight font-semibold">Beehive</h3>
          <p className="text-xs font-bold text-ink-soft">
            {hive.flying_today ? 'The bees are out today.' : 'The bees are keeping in today.'}{' '}
            {hive.blooms ? `${count(hive.blooms, 'plant')} in bloom for them.` : 'Nothing of yours is in bloom yet.'}
          </p>
        </div>
      </div>
      <div className="grid gap-1 px-1">
        <div className="flex items-baseline justify-between text-sm font-extrabold">
          <span>Honey</span>
          <span className="tabular">
            {jars(hive.honey)} of {hive.holds} jars{full ? ', full' : ''}
          </span>
        </div>
        <div
          role="meter"
          aria-label="Honey in the hive"
          aria-valuemin={0}
          aria-valuemax={hive.holds}
          aria-valuenow={hive.honey}
          className="h-2.5 overflow-hidden rounded-full bg-ink/8"
        >
          <div
            className="h-full rounded-full bg-linear-to-r from-[#e8a531] to-[#f6cf3a] transition-[width] duration-500 ease-out"
            style={{ width: `${(100 * hive.honey) / hive.holds}%` }}
          />
        </div>
      </div>
      <p className="px-1 text-xs text-pretty text-ink-soft">
        Bees fly from {hive.flight_f}°F and sit out the rain; each flying day adds a tenth of a jar for every plant in bloom,
        up to a jar a day. Source:{' '}
        <a className="underline" href={hive.source} target="_blank" rel="noreferrer">
          University of Maine Extension
        </a>
        .
      </p>
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs font-extrabold text-ink-soft">{count(hive.jars, 'jar')} taken so far</span>
        <Button look="coin" size="sm" disabled={hive.honey < 1 || collect.isPending} onClick={() => collect.mutate()}>
          Collect honey
        </Button>
      </div>
      <ErrorText error={collect.error} />
    </section>
  )
}

// The placed hive tapped on the farm opens its card straight away, as the Collection shows it.
export function HiveSheet({ onClose, onCover }: { onClose: () => void; onCover?: (cover: Cover) => void }) {
  return (
    <Sheet
      title="Beehive"
      media={
        <SheetIcon>
          <DecorationIcon item="beehive" size={26} />
        </SheetIcon>
      }
      snap
      onClose={onClose}
      onCover={onCover}
    >
      <HiveCard />
    </Sheet>
  )
}
