import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { Wood } from '../api/types'
import { DecorationIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { count } from '../labels'

const galeDay = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

export const listDays = (days: string[]) => {
  const named = days.map(galeDay)
  return named.length < 3 ? named.join(' and ') : `${named.slice(0, -1).join(', ')} and ${named.at(-1)}`
}

// The sticks under the trees, tapped on the farm: which gales brought them down and a gather that takes a bundle a gale
// to the shed. They lie until he gathers them, however long that is.
export function FallenWoodSheet({
  wood,
  onGathered,
  onClose,
  onCover,
}: {
  wood: Wood
  onGathered: (bundles: number) => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const client = useQueryClient()
  const gather = useMutation({
    mutationFn: api.gatherWood,
    onSuccess: async ({ gathered }) => {
      play('rustle')
      await client.invalidateQueries({ queryKey: keys.farm })
      onGathered(gathered)
    },
  })
  const gales = wood.lying.length
  return (
    <Sheet
      title="Fallen sticks"
      media={
        <SheetIcon>
          <DecorationIcon item="willow_obelisk" size={26} />
        </SheetIcon>
      }
      snap
      onClose={onClose}
      onCover={onCover}
    >
      <section aria-label="Fallen sticks" className="grid gap-2.5 rounded-card bg-cream/90 p-3 shadow-chip ring-1 ring-line">
        <p className="text-sm font-bold text-pretty">
          {gales
            ? `Gusts of ${wood.gale_mph} mph or more on ${listDays(wood.lying)} brought sticks down under the trees.`
            : `Nothing lies under the trees. Sticks come down after a day with gusts of ${wood.gale_mph} mph or more.`}
        </p>
        <p className="text-xs font-bold text-pretty text-ink-soft">
          Each gale gives a bundle for the shed, where the bundles make a woven obelisk, a bean tepee or a rustic bench.
          {wood.bundles > 0 && ` ${count(wood.bundles, 'bundle')} already in the shed.`}
        </p>
        <div className="flex justify-end">
          <Button look="primary" size="sm" disabled={!gales || gather.isPending} onClick={() => gather.mutate()}>
            Gather {gales ? count(gales, 'bundle') : 'sticks'}
          </Button>
        </div>
        <ErrorText error={gather.error} />
      </section>
    </Sheet>
  )
}
