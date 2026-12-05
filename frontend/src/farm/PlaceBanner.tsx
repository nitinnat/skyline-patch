import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import { DecorationIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { bridge } from './bridge'
import type { Owned, Point } from './grid'
import { Panel } from './Panel'

export function PlaceBanner({ chosen: { decoration, item }, onDone }: { chosen: Owned; onDone: () => void }) {
  const client = useQueryClient()
  const moving = decoration.x !== null
  const { mutate, isPending, error } = useMutation({
    mutationFn: ({ x, y }: Point) => api.placeDecoration(decoration.id, x, y),
    onSuccess: async () => {
      play('place')
      await client.invalidateQueries({ queryKey: keys.farm })
      onDone()
    },
    onError: () => {
      play('deny')
      client.invalidateQueries({ queryKey: keys.farm })
    },
  })
  useEffect(() => {
    bridge.emit('set-place-mode', decoration.id)
    return () => bridge.emit('set-place-mode', null)
  }, [decoration.id])
  useEffect(() => {
    if (!isPending) return bridge.on('tile-tap', mutate)
  }, [isPending, mutate])
  return (
    <Panel label={moving ? 'Move a decoration' : 'Place a decoration'}>
      <div className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-[0.8rem] bg-radial-[at_50%_40%] from-white to-floor">
          <DecorationIcon item={item.key} size={34} />
        </span>
        <p className="flex-1 font-bold">
          {moving ? `Tap a new spot for the ${item.name}.` : `Tap a free spot for the ${item.name}.`}
        </p>
        <Button disabled={isPending} onClick={onDone}>
          Cancel
        </Button>
      </div>
      <ErrorText error={error} />
    </Panel>
  )
}
