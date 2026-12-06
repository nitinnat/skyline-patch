import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import { DecorationIcon, TurnIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { bridge } from './bridge'
import type { FarmAction, Placement } from './farmState'
import type { Point } from './grid'
import { Panel } from './Panel'

// Place puts the decoration where it hovers (`aim`, from the farm); a tap on any free spot puts it there. Turn, or the
// R key, turns it a quarter while it is aimed.
export function PlaceBanner({
  placement,
  aim,
  dispatch,
  onKeep,
}: {
  placement: Placement
  aim: Point | null
  dispatch: (action: FarmAction) => void
  onKeep: () => void
}) {
  const { chosen, step, turns } = placement
  const { decoration, item } = chosen
  const client = useQueryClient()
  const moving = decoration.x !== null
  const saving = step === 'save'
  const { mutate, error } = useMutation({
    mutationFn: ({ x, y }: Point) => api.placeDecoration(decoration.id, x, y, turns),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.farm })
      dispatch({ type: 'placed', chosen })
    },
    onError: () => {
      play('deny')
      dispatch({ type: 'refused' })
      client.invalidateQueries({ queryKey: keys.farm })
    },
  })
  const save = useCallback(
    (at: Point) => {
      dispatch({ type: 'save', at })
      mutate(at)
    },
    [dispatch, mutate],
  )
  useEffect(() => {
    if (!saving) return bridge.on('tile-tap', save)
  }, [saving, save])
  useEffect(() => {
    const turn = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'r' || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')) return
      dispatch({ type: 'turn' })
    }
    window.addEventListener('keydown', turn)
    return () => window.removeEventListener('keydown', turn)
  }, [dispatch])
  return (
    <Panel label={moving ? 'Move a decoration' : 'Place a decoration'}>
      <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2.5">
        <span className="grid size-12 shrink-0 place-items-center rounded-[0.8rem] bg-radial-[at_50%_40%] from-white to-floor">
          <DecorationIcon item={item.key} size={34} />
        </span>
        <div className="grid min-w-[12rem] flex-1 gap-0.5 leading-tight">
          <p className="font-extrabold">{moving ? `Move the ${item.name}` : `Place the ${item.name}`}</p>
          <p className="text-sm font-bold text-ink-soft">
            {aim ? 'Tap a free spot on the grass.' : 'No free spot on the grass right now.'}
          </p>
        </div>
        <div className="flex gap-2">
          <Button disabled={saving} onClick={() => dispatch({ type: 'turn' })}>
            <TurnIcon size={18} /> Turn
          </Button>
          <Button
            look="ghost"
            disabled={saving}
            onClick={() => {
              dispatch({ type: 'cancel', chosen })
              onKeep()
            }}
          >
            {moving ? 'Cancel' : 'Keep in shed for later'}
          </Button>
          <Button look="primary" disabled={saving || !aim} onClick={() => aim && save(aim)}>
            Place
          </Button>
        </div>
      </div>
      <ErrorText error={error} />
    </Panel>
  )
}
