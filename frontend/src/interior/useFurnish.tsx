import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useReducer, useState } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { FarmOut, Piece } from '../api/types'
import { MoveIcon, TurnIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { bridge } from '../farm/bridge'
import { Panel } from '../farm/Panel'
import { nextTurn } from '../farm/turns'
import { furnishStep, IDLE } from './furnishState'
import { isHung, type Spot } from './furniture'
import { PieceThumb } from './PieceThumb'

const HINTS: Record<Piece['spot'], [string, string]> = {
  floor: ['Tap free floor to set it down.', 'No free floor for it right now.'],
  rug: ['Tap the floor to lay it.', 'No free floor for it right now.'],
  wall: ['Tap an open wall to hang it.', 'No open wall left right now.'],
  window: ['Tap a window to hang them.', 'Every window has curtains already.'],
}

const pieceOf = (farm: FarmOut, id: number) => {
  const furniture = farm.furniture.find((owned) => owned.id === id)
  const piece = farm.pieces.find(({ key }) => key === furniture?.item_key)
  return furniture && piece ? { furniture, piece } : null
}

// The furniture's side of the page: placing a bought or stored piece inside the cottage, and arranging what is there.
// It talks to the cottage over the bridge and hands the page one banner for the space above the dock.
export function useFurnish(farm: FarmOut, inside: boolean, onToast: (message: string) => void) {
  const client = useQueryClient()
  const [state, send] = useReducer(furnishStep, IDLE)
  const [aim, setAim] = useState<Spot | null>(null)
  const settled = () => client.invalidateQueries({ queryKey: keys.farm })
  const place = useMutation({
    mutationFn: ({ id, at }: { id: number; at: Spot }) => api.placePiece(id, { interior: 'cottage', ...at }),
    onSuccess: async () => {
      await settled()
      send({ type: 'placed' })
    },
    onError: () => {
      play('deny')
      send({ type: 'refused' })
      settled()
    },
  })
  const turn = useMutation({
    mutationFn: ({ id, at }: { id: number; at: Spot }) => api.placePiece(id, { interior: 'cottage', ...at }),
    onSuccess: () => {
      play('place')
      return settled()
    },
    onError: () => play('deny'),
  })
  const store = useMutation({
    mutationFn: api.storePiece,
    onSuccess: async () => {
      play('remove')
      await settled()
      send({ type: 'pick', id: null })
    },
  })
  const placing = state.kind === 'aim' || state.kind === 'save' ? state : null
  const placeId = placing?.id
  const placeTurns = placing?.turns
  const placeAt = state.kind === 'save' ? state.at : null

  useEffect(() => {
    const offs = [
      bridge.on('furnish-piece', (id) => {
        const found = pieceOf(farm, id)
        if (found) send({ type: 'start', id, turns: found.furniture.turns })
      }),
      bridge.on('furnish-aim', setAim),
      bridge.on('piece-picked', (id) => {
        turn.reset()
        if (id !== null) play('pick')
        send({ type: 'pick', id })
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [farm, turn.reset])
  useEffect(() => {
    if (placeId === undefined || placeTurns === undefined) return void bridge.emit('set-furnish-mode', null)
    bridge.emit('set-furnish-mode', { id: placeId, turns: placeTurns, at: placeAt })
  }, [placeId, placeTurns, placeAt])
  useEffect(() => bridge.emit('set-arranging', state.kind === 'arranging'), [state.kind])
  useEffect(() => {
    if (!inside) send({ type: 'done' })
  }, [inside])
  const { mutate: save } = place
  const aimingId = state.kind === 'aim' ? state.id : null
  useEffect(() => {
    if (aimingId === null) return
    return bridge.on('furnish-tap', (at) => {
      send({ type: 'save', at })
      save({ id: aimingId, at })
    })
  }, [aimingId, save])

  const placingBanner = () => {
    if (!placing) return null
    const found = pieceOf(farm, placing.id)
    if (!found) return null
    const { furniture, piece } = found
    const moving = furniture.interior !== null
    const saving = state.kind === 'save'
    const [hint, none] = HINTS[piece.spot]
    return (
      <Panel label={moving ? 'Move a piece' : 'Place a piece'}>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2.5">
          <PieceThumb item={piece.key} className="size-12" />
          <div className="grid min-w-[12rem] flex-1 gap-0.5 leading-tight">
            <p className="font-extrabold">{moving ? `Move the ${piece.name}` : `Place the ${piece.name}`}</p>
            <p className="text-sm font-bold text-ink-soft">{inside ? (aim ? hint : none) : 'Into the cottage...'}</p>
          </div>
          <div className="flex gap-2">
            {!isHung(piece) && (
              <Button look="ghost" aria-label={`Turn the ${piece.name}`} disabled={saving} onClick={() => send({ type: 'turn' })}>
                <TurnIcon size={18} />
                Turn
              </Button>
            )}
            <Button
              look="ghost"
              disabled={saving}
              onClick={() => {
                send({ type: 'cancel' })
                if (!moving) onToast(`Kept the ${piece.name} for later. Find it in the shop's Cottage tab.`)
              }}
            >
              {moving ? 'Cancel' : 'Keep for later'}
            </Button>
            <Button
              look="primary"
              disabled={saving || !aim || !inside}
              onClick={() => {
                if (!aim) return
                send({ type: 'save', at: aim })
                place.mutate({ id: placing.id, at: aim })
              }}
            >
              Place
            </Button>
          </div>
        </div>
        <ErrorText error={place.error} />
      </Panel>
    )
  }

  const arrangingBanner = () => {
    if (state.kind !== 'arranging') return null
    const found = state.picked === null ? null : pieceOf(farm, state.picked)
    const { x = null, y = null } = found?.furniture ?? {}
    if (!found || x === null || y === null)
      return (
        <Panel label="Arrange the cottage">
          <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2.5">
            <div className="grid min-w-[12rem] flex-1 gap-0.5 leading-tight">
              <p className="font-extrabold">Arranging the cottage</p>
              <p className="text-sm font-bold text-ink-soft">Tap a piece to move it, turn it or put it away.</p>
            </div>
            <Button look="primary" onClick={() => send({ type: 'done' })}>
              Done
            </Button>
          </div>
        </Panel>
      )
    const { furniture, piece } = found
    const at = { x, y, turns: furniture.turns }
    const busy = turn.isPending || store.isPending
    return (
      <Panel label={piece.name}>
        <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2.5">
          <PieceThumb item={piece.key} className="size-12" />
          <p className="min-w-[8rem] flex-1 font-extrabold leading-tight">{piece.name}</p>
          <div className="flex flex-wrap gap-2">
            <Button look="ghost" disabled={busy} onClick={() => send({ type: 'start', id: furniture.id, turns: furniture.turns })}>
              <MoveIcon size={18} />
              Move
            </Button>
            {!isHung(piece) && (
              <Button look="ghost" disabled={busy} onClick={() => turn.mutate({ id: furniture.id, at: { ...at, turns: nextTurn(at.turns) } })}>
                <TurnIcon size={18} />
                Turn
              </Button>
            )}
            <Button look="ghost" disabled={busy} onClick={() => store.mutate(furniture.id)}>
              Put away
            </Button>
            <Button look="primary" onClick={() => send({ type: 'done' })}>
              Done
            </Button>
          </div>
        </div>
        {turn.error && <p className="text-sm font-bold text-berry">No room to turn it there. Move it instead.</p>}
        <ErrorText error={store.error} />
      </Panel>
    )
  }

  return {
    banner: placingBanner() ?? arrangingBanner(),
    busy: state.kind !== 'idle',
    arrange: () => {
      play('tap')
      send({ type: 'arrange' })
    },
  }
}
