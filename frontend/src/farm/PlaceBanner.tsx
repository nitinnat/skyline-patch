import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { FarmOut } from '../api/types'
import { CheckIcon, CloseIcon, DecorationIcon, TurnIcon } from '../components/icons'
import { play } from '../components/sound'
import { ErrorText } from '../components/ui'
import type { FarmAction } from './farmState'
import { type Owned, owned, type Point } from './grid'
import { PieceBar, Tool } from './PieceBar'
import type { Placement } from './placement'

export type Placing<S> = Extract<Placement<S>, { kind: 'aim' | 'save' }>

// The hint for a preview that follows the finger: where it is now, and what Place will do.
export function placeHint<S>(placement: Placing<S>, none: string) {
  if (placement.kind === 'save') return 'Setting it down...'
  if (!placement.at) return none
  return placement.fits ? 'Drag it or tap where it should go, then Place.' : "It doesn't fit there. Try a highlighted spot."
}

// The R key turns the piece being placed, unless a field has the keyboard.
export function useTurnKey(turn: () => void) {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== 'r' || event.ctrlKey || event.metaKey || event.altKey) return
      if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable]')) return
      turn()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [turn])
}

// The decoration being placed or moved follows the finger on the farm; only Place saves where it stands.
export function PlaceBanner({
  farm,
  placement,
  dispatch,
  onKeep,
}: {
  farm: FarmOut
  placement: Placing<Point>
  dispatch: (action: FarmAction) => void
  onKeep: (chosen: Owned) => void
}) {
  const client = useQueryClient()
  const chosen = owned(farm).find(({ decoration }) => decoration.id === placement.id)
  const saving = placement.kind === 'save'
  const { mutate, error } = useMutation({
    mutationFn: ({ id, at, turns }: { id: number; at: Point; turns: number }) => api.placeDecoration(id, at.x, at.y, turns),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.farm })
      dispatch({ type: 'placed' })
    },
    onError: () => {
      play('deny')
      dispatch({ type: 'refused' })
      client.invalidateQueries({ queryKey: keys.farm })
    },
  })
  useTurnKey(useCallback(() => dispatch({ type: 'turn' }), [dispatch]))
  if (!chosen) return null
  const { decoration, item } = chosen
  const moving = decoration.x !== null
  const { at } = placement
  return (
    <PieceBar
      label={moving ? 'Move a decoration' : 'Place a decoration'}
      thumb={
        <span className="grid size-11 shrink-0 place-items-center rounded-[0.8rem] bg-radial-[at_50%_40%] from-white to-floor">
          <DecorationIcon item={item.key} size={30} />
        </span>
      }
      title={moving ? `Move the ${item.name}` : `Place the ${item.name}`}
      hint={placeHint(placement, 'No free spot on the grass right now.')}
      note={<ErrorText error={error} />}
    >
      <Tool icon={<TurnIcon size={20} />} label="Turn" disabled={saving} onClick={() => dispatch({ type: 'turn' })} />
      <Tool
        icon={<CloseIcon size={20} />}
        label={moving ? 'Cancel' : 'Later'}
        aria-label={moving ? 'Cancel' : 'Keep in shed for later'}
        disabled={saving}
        onClick={() => {
          dispatch({ type: 'cancel' })
          onKeep(chosen)
        }}
      />
      <Tool
        look="primary"
        icon={<CheckIcon size={20} />}
        label="Place"
        disabled={saving || !at || !placement.fits}
        onClick={() => {
          if (!at) return
          dispatch({ type: 'place' })
          mutate({ id: decoration.id, at, turns: placement.turns })
        }}
      />
    </PieceBar>
  )
}
