import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import { Button, ErrorText } from '../components/ui'
import { bridge } from './bridge'
import type { Owned, Point } from './grid'
import { Panel } from './Panel'

export function PlaceBanner({ chosen: { decoration, item }, onDone }: { chosen: Owned; onDone: () => void }) {
  const client = useQueryClient()
  const { mutate, isPending, error } = useMutation({
    mutationFn: ({ x, y }: Point) => api.placeDecoration(decoration.id, x, y),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.farm })
      onDone()
    },
    onError: () => {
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
    <Panel label="Place a decoration">
      <p>Tap a free spot for the {item.name}.</p>
      <ErrorText error={error} />
      <Button className="justify-self-start" disabled={isPending} onClick={onDone}>
        Cancel
      </Button>
    </Panel>
  )
}
