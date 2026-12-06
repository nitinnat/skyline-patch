import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { Layout } from '../api/types'
import { DecorationIcon, TurnIcon } from '../components/icons'
import { type Cover, Sheet } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { unless409 } from '../setup/footprint'
import type { Owned, Point } from './grid'
import { whereIs } from './shedLabels'
import { nextTurn } from './turns'

// A placed decoration tapped in Arrange: it turns a quarter where it stands, or goes back to the shed.
export function DecorationSheet({
  entry: { decoration, item },
  name,
  layout,
  onCover,
  onClose,
}: {
  entry: Owned
  name: string
  layout: Layout
  onCover: (cover: Cover) => void
  onClose: () => void
}) {
  const client = useQueryClient()
  const { id, x, y, turns } = decoration
  const turn = useMutation({
    mutationFn: ({ x, y }: Point) => api.placeDecoration(id, x, y, nextTurn(turns)),
    onSuccess: () => {
      play('drop')
      return client.invalidateQueries({ queryKey: keys.farm })
    },
    onError: () => play('deny'),
  })
  const store = useMutation({
    mutationFn: () => api.storeDecoration(id),
    onSuccess: async () => {
      play('remove')
      await client.invalidateQueries({ queryKey: keys.farm })
      onClose()
    },
  })
  if (x === null || y === null) return null
  const busy = turn.isPending || store.isPending
  return (
    <Sheet
      title={name}
      media={
        <span className="grid size-16 place-items-center rounded-[1rem] bg-radial-[at_50%_40%] from-white to-floor">
          <DecorationIcon item={item.key} size={44} />
        </span>
      }
      subtitle={<p className="text-sm font-semibold text-ink-soft">{whereIs(layout, x, y)}</p>}
      compact="15.5rem"
      onClose={onClose}
      onCover={onCover}
    >
      <p className="text-sm font-semibold text-ink-soft">Drag it on the farm to move it.</p>
      <div className="flex flex-wrap gap-2">
        <Button look="primary" disabled={busy} onClick={() => turn.mutate({ x, y })}>
          <TurnIcon size={18} /> Turn
        </Button>
        <Button look="ghost" disabled={busy} onClick={() => store.mutate()}>
          Put away
        </Button>
      </div>
      <ErrorText error={unless409(turn.error, "There isn't room to turn it here. Drag it somewhere roomier first.")} />
      <ErrorText error={store.error} />
    </Sheet>
  )
}
