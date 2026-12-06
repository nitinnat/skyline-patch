import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { Layout } from '../api/types'
import { CheckIcon, DecorationIcon } from '../components/icons'
import { play } from '../components/sound'
import { ErrorText } from '../components/ui'
import { unless409 } from '../setup/footprint'
import type { Owned, Point } from './grid'
import { PieceBar, PieceTools, Tool } from './PieceBar'
import { whereIs } from './shedLabels'
import { nextTurn } from './turns'

export const decorationThumb = (key: string) => (
  <span className="grid size-11 shrink-0 place-items-center rounded-[0.8rem] bg-radial-[at_50%_40%] from-white to-floor">
    <DecorationIcon item={key} size={30} />
  </span>
)

// A placed decoration picked in Arrange: Move it by hand or by dragging, turn it a quarter where it stands, or put it
// back in the shed.
export function DecorationBar({
  entry: { decoration, item },
  name,
  layout,
  onMove,
  onStored,
  onDone,
}: {
  entry: Owned
  name: string
  layout: Layout
  onMove: () => void
  onStored: () => void
  onDone: () => void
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
      onStored()
    },
  })
  if (x === null || y === null) return null
  return (
    <PieceBar
      label={name}
      thumb={decorationThumb(item.key)}
      title={name}
      hint={whereIs(layout, x, y)}
      note={
        <>
          <ErrorText error={unless409(turn.error, "There isn't room to turn it here. Move it somewhere roomier first.")} />
          <ErrorText error={store.error} />
        </>
      }
    >
      <PieceTools
        name={item.name}
        busy={turn.isPending || store.isPending}
        onMove={onMove}
        onTurn={() => turn.mutate({ x, y })}
        onStore={() => store.mutate()}
      />
      <Tool look="primary" icon={<CheckIcon size={20} />} label="Done" onClick={onDone} />
    </PieceBar>
  )
}
