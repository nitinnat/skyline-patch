import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, useFarm } from '../api/queries'
import { CheckIcon, LandIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button } from '../components/ui'
import { bridge } from './bridge'
import { TRAIL, trailOf } from './landscape'

const TOOL = { kind: TRAIL, group: 'ground' } as const

// Mowing a trail through a sown meadow: one drag lays it, its lookout bench standing on the tile the drag ends on, and
// a new drag mows a new one in its place. Mowing costs nothing.
// `scene` counts the farm scene's starts, so a scene that starts or restarts while the tray is open is handed the tool.
export function TrailTray({ plot, scene, onDone }: { plot: string; scene: number; onDone: () => void }) {
  const client = useQueryClient()
  const land = useFarm().data?.land.find(({ key }) => key === plot)
  const [count, setCount] = useState(0)
  const [notice, setNotice] = useState<string | null>(null)
  const mow = useMutation({
    mutationFn: (tiles: [number, number][]) => api.layTrail(plot, tiles),
    onSettled: () => invalidateGarden(client),
    onSuccess: (_, tiles) => play(tiles.length ? 'place' : 'remove'),
    onError: (error) => {
      bridge.emit('clear-stroke', null)
      setNotice(error.message)
      play('deny')
    },
  })

  useEffect(() => {
    bridge.emit('set-landscape-tool', TOOL)
  }, [scene])
  useEffect(() => () => bridge.emit('set-landscape-tool', null), [])
  useEffect(() => {
    const offs = [
      bridge.on('stroke-preview', (preview) => setCount(preview?.count ?? 0)),
      bridge.on('landscape-stroke', ({ spots }) => {
        setNotice(null)
        mow.mutate(trailOf(spots))
      }),
    ]
    return () => offs.forEach((off) => off())
  })

  const mown = (land?.trail.length ?? 0) > 0
  const status = count
    ? `${count} ${count === 1 ? 'tile' : 'tiles'}`
    : mown
      ? 'Drag again to mow a new one.'
      : 'Drag from where it starts to where the bench stands.'

  return (
    <div className="glass pointer-events-auto grid w-full max-w-xl gap-2.5 rounded-[1.25rem] p-3 animate-[card-in_300ms_var(--ease-out)_both] motion-reduce:animate-none">
      <p aria-live="polite" className="truncate px-1 text-sm font-bold text-berry empty:-mb-2.5">
        {notice}
      </p>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[0.8rem] bg-leaf-soft text-leaf-deep">
          <LandIcon size={22} />
        </span>
        <div className="grid min-w-0 flex-1 leading-tight">
          <p className="truncate font-display text-[1.0625rem] font-semibold">
            Mow a trail <span className="text-ink-soft">· {land?.name}</span>
          </p>
          <p role="status" className="truncate text-[0.8125rem] font-semibold text-ink-soft tabular-nums">
            {status}
          </p>
        </div>
        {mown && (
          <Button look="ghost" size="sm" disabled={mow.isPending} onClick={() => mow.mutate([])}>
            Let it grow
          </Button>
        )}
        <Button look="primary" size="sm" onClick={onDone}>
          <CheckIcon size={16} /> Done
        </Button>
      </div>
    </div>
  )
}
