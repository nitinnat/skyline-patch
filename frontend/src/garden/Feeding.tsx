import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateHistory, keys } from '../api/queries'
import type { TodayPot } from '../api/types'
import { LeafIcon } from '../components/icons'
import { buzz, play } from '../components/sound'
import { ErrorText } from '../components/ui'
import { lastFed } from '../labels'
import type { CareEvents } from './care'
import { EarlierDay } from './EarlierDay'

// A feed is only recorded: it pays nothing, answers no quest, and the game suggests no feeding interval.
export function Feeding({ pot, day, onToast }: { pot: TodayPot; day: string; onToast: CareEvents['onToast'] }) {
  const client = useQueryClient()
  const feed = useMutation({
    mutationFn: (on?: string) => api.feedPot(pot.id, on),
    onMutate: () => {
      play('tap')
      buzz(10)
    },
    onSuccess: ({ message, log_id, can_undo }) => {
      onToast(message, undefined, can_undo ? { logIds: [log_id], potIds: [pot.id], care: 'fed' } : undefined)
      return Promise.all([
        client.invalidateQueries({ queryKey: keys.today }),
        invalidateHistory(client, pot.id),
        client.invalidateQueries({ queryKey: ['journal'] }),
      ])
    },
    onError: () => play('deny'),
  })
  return (
    <section aria-label="Feeding" className="grid justify-items-start gap-1.5">
      <button
        type="button"
        disabled={feed.isPending}
        className="pressable flex min-h-11 items-center gap-2 rounded-full bg-cream py-1 pr-4 pl-1 text-sm font-bold text-ink shadow-chip ring-1 ring-line disabled:opacity-60"
        onClick={() => feed.mutate(undefined)}
      >
        <span className="grid size-9 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
          <LeafIcon size={18} />
        </span>
        Fed
      </button>
      <p className="px-1 text-[0.8125rem] font-semibold text-ink-soft">{lastFed(pot.last_fed_on, day)}</p>
      <EarlierDay verb="Fed" potIds={[pot.id]} disabled={feed.isPending} onPick={(on) => feed.mutate(on)} />
      <ErrorText error={feed.error} />
    </section>
  )
}
