import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useReducer, useState } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { FarmOut, Piece } from '../api/types'
import { CheckIcon, CloseIcon, HomeIcon, LeafIcon, ShedIcon, ShopIcon, TurnIcon } from '../components/icons'
import { play } from '../components/sound'
import { ErrorText } from '../components/ui'
import { bridge } from '../farm/bridge'
import { PieceBar, PieceTools, Tool } from '../farm/PieceBar'
import { placeHint, useTurnKey } from '../farm/PlaceBanner'
import { IDLE, placementStep, placingOf } from '../farm/placement'
import { StoredPieces } from '../farm/StoredPieces'
import { nextTurn } from '../farm/turns'
import { isHung, type Spot } from './furniture'
import { PieceThumb } from './PieceThumb'
import type { Place } from './scenes'

const NONE: Record<Piece['spot'], string> = {
  floor: 'No free floor for it right now.',
  rug: 'No free floor for it right now.',
  wall: 'No open wall left right now.',
  window: 'Every window has curtains already.',
}

const pieceOf = (farm: FarmOut, id: number) => {
  const furniture = farm.furniture.find((owned) => owned.id === id)
  const piece = farm.pieces.find(({ key }) => key === furniture?.item_key)
  return furniture && piece ? { furniture, piece } : null
}

const thumb = (key: string) => <PieceThumb item={key} className="size-11" />

// Arrange asked for in the shed or the shop: `asking` while the bar offers the garden or the cottage instead, `going`
// while the gardener walks out and into the cottage to arrange it.
type Trip = 'idle' | 'asking' | 'going'

interface Ways {
  onToast: (message: string) => void
  onFail: (message: string) => void
  onShop: () => void
  onGarden: () => void
}

// The furniture's side of the page: placing a bought or stored piece inside the cottage, and arranging what is there.
// It talks to the cottage over the bridge and hands the page one bar for the space above the dock.
export function useFurnish(farm: FarmOut, here: Place, { onToast, onFail, onShop, onGarden }: Ways) {
  const client = useQueryClient()
  const [state, send] = useReducer(placementStep<Spot>, IDLE)
  const [storedOpen, setStoredOpen] = useState(false)
  const [trip, setTrip] = useState<Trip>('idle')
  const inside = here.kind === 'inside' && here.key === 'cottage'
  const where = here.kind === 'inside' ? here.key : 'farm'
  const settled = () => client.invalidateQueries({ queryKey: keys.farm })
  // A piece dropped from a drag saves at once, so one refused goes back to where it was rather than waiting for Place.
  const place = useMutation({
    mutationFn: ({ id, at }: { id: number; at: Spot; dropped?: boolean }) =>
      api.placePiece(id, { interior: 'cottage', ...at }),
    onSuccess: async () => {
      await settled()
      send({ type: 'placed' })
    },
    onError: (_, { id, dropped }) => {
      play('deny')
      send({ type: 'refused' })
      if (dropped) {
        send({ type: 'cancel' })
        bridge.emit('furnish-refused', id)
        onFail("Couldn't set it down there, so it stayed where it was.")
      }
      void settled()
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
  const placing = placingOf(state)
  const placeId = placing?.id
  const placeTurns = placing?.turns
  const placeAt = placing?.at ?? null
  const picked = state.kind === 'arranging' ? state.picked : null
  const { mutate: save } = place

  useEffect(() => {
    const offs = [
      bridge.on('furnish-piece', ({ id, turns }) => send({ type: 'start', id, turns })),
      bridge.on('furnish-aim', (aim) => send({ type: 'aim', at: aim?.at ?? null, fits: aim?.fits ?? false })),
      bridge.on('piece-picked', (id) => {
        turn.reset()
        if (id !== null) play('pick')
        send({ type: 'pick', id })
      }),
      bridge.on('furnish-drop', ({ id, at }) => {
        send({ type: 'start', id, turns: at.turns })
        send({ type: 'aim', at, fits: true })
        send({ type: 'place' })
        save({ id, at, dropped: true })
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [turn.reset, save])
  useEffect(() => {
    if (placeId === undefined || placeTurns === undefined) return void bridge.emit('set-furnish-mode', null)
    bridge.emit('set-furnish-mode', { id: placeId, turns: placeTurns, at: placeAt })
  }, [placeId, placeTurns, placeAt])
  useEffect(() => {
    if (state.kind !== 'aim' || pieceOf(farm, state.id)) return
    console.warn(`[useFurnish] piece ${state.id} is missing from the farm, so placing it is cancelled`)
    send({ type: 'cancel' })
    onFail("Couldn't find that piece just now. Look for it in Arrange or the shop's Cottage tab.")
  }, [state, farm, onFail])
  useEffect(() => bridge.emit('set-arranging', state.kind === 'arranging'), [state.kind])
  useEffect(() => bridge.emit('piece-shown', picked), [picked])
  useEffect(() => {
    if (!inside) send({ type: 'done' })
  }, [inside])
  useEffect(() => setTrip((now) => (now === 'asking' ? 'idle' : now)), [where])
  useEffect(() => {
    if (trip !== 'going') return
    if (where === 'cottage') {
      setTrip('idle')
      send({ type: 'arrange' })
    } else if (where === 'farm') bridge.emit('enter-building', 'cottage')
  }, [trip, where])
  useTurnKey(useCallback(() => send({ type: 'turn' }), []))

  const done = <Tool look="primary" icon={<CheckIcon size={20} />} label="Done" onClick={() => send({ type: 'done' })} />

  const placingBar = () => {
    if (state.kind !== 'aim' && state.kind !== 'save') return null
    const found = pieceOf(farm, state.id)
    if (!found) return null
    const { furniture, piece } = found
    const moving = furniture.interior !== null
    const saving = state.kind === 'save'
    const { at } = state
    return (
      <PieceBar
        label={moving ? 'Move a piece' : 'Place a piece'}
        thumb={thumb(piece.key)}
        title={moving ? `Move the ${piece.name}` : `Place the ${piece.name}`}
        hint={inside ? placeHint(state, NONE[piece.spot]) : 'Into the cottage...'}
        note={<ErrorText error={place.error} />}
      >
        {!isHung(piece) && (
          <Tool
            icon={<TurnIcon size={20} />}
            label="Turn"
            aria-label={`Turn the ${piece.name}`}
            disabled={saving}
            onClick={() => send({ type: 'turn' })}
          />
        )}
        <Tool
          icon={<CloseIcon size={20} />}
          label="Cancel"
          disabled={saving}
          onClick={() => {
            send({ type: 'cancel' })
            if (!moving && !state.back) onToast(`Kept the ${piece.name} for later. Find it in Arrange or the shop's Cottage tab.`)
          }}
        />
        <Tool
          look="primary"
          icon={<CheckIcon size={20} />}
          label="Place"
          disabled={saving || !at || !state.fits || !inside}
          onClick={() => {
            if (!at) return
            send({ type: 'place' })
            save({ id: state.id, at })
          }}
        />
      </PieceBar>
    )
  }

  const elsewhereBar = () =>
    trip === 'asking' ? (
      <PieceBar
        label="Nothing to arrange here"
        title="Nothing to arrange here"
        hint="Everything here stays where it is. Arrange the garden or the cottage instead."
      >
        <Tool
          icon={<LeafIcon size={20} />}
          label="Garden"
          aria-label="Arrange the garden"
          onClick={() => {
            setTrip('idle')
            onGarden()
          }}
        />
        <Tool
          icon={<HomeIcon size={20} />}
          label="Cottage"
          aria-label="Arrange the cottage"
          onClick={() => {
            setTrip('going')
            bridge.emit('leave-building', null)
          }}
        />
        <Tool icon={<CloseIcon size={20} />} label="Cancel" onClick={() => setTrip('idle')} />
      </PieceBar>
    ) : null

  const arrangingBar = () => {
    if (state.kind !== 'arranging') return null
    const found = picked === null ? null : pieceOf(farm, picked)
    const { x = null, y = null } = found?.furniture ?? {}
    if (!found || x === null || y === null) {
      const stored = farm.furniture.flatMap((furniture) => {
        const piece = furniture.interior === null && farm.pieces.find(({ key }) => key === furniture.item_key)
        return piece ? [{ id: furniture.id, name: piece.name, thumb: thumb(piece.key), turns: furniture.turns }] : []
      })
      const empty = !stored.length && !farm.furniture.some((furniture) => furniture.interior === 'cottage')
      return (
        <PieceBar
          label="Arrange the cottage"
          title="Arranging the cottage"
          hint={empty ? 'Nothing in the cottage yet. Furniture from the Shop is placed here.' : 'Tap a piece to pick it, or drag it somewhere new.'}
          note={
            storedOpen &&
            stored.length > 0 && (
              <StoredPieces
                items={stored}
                onPick={({ id, turns }) => {
                  play('pick')
                  setStoredOpen(false)
                  send({ type: 'start', id, turns })
                }}
              />
            )
          }
        >
          {stored.length > 0 && (
            <Tool
              icon={<ShedIcon size={20} />}
              label={`Stored · ${stored.length}`}
              aria-expanded={storedOpen}
              onClick={() => setStoredOpen((open) => !open)}
            />
          )}
          {empty && (
            <Tool
              icon={<ShopIcon size={20} />}
              label="Visit the Shop"
              onClick={() => {
                send({ type: 'done' })
                onShop()
              }}
            />
          )}
          {done}
        </PieceBar>
      )
    }
    const { furniture, piece } = found
    const at = { x, y, turns: furniture.turns }
    return (
      <PieceBar
        label={piece.name}
        thumb={thumb(piece.key)}
        title={piece.name}
        hint="Drag it, or Move, Turn or Put it away."
        note={
          <>
            {turn.error && <p className="px-1 text-sm font-bold text-berry">No room to turn it there. Move it instead.</p>}
            <ErrorText error={store.error} />
          </>
        }
      >
        <PieceTools
          name={piece.name}
          busy={turn.isPending || store.isPending}
          onMove={() => send({ type: 'start', id: furniture.id, turns: furniture.turns })}
          onTurn={isHung(piece) ? undefined : () => turn.mutate({ id: furniture.id, at: { ...at, turns: nextTurn(at.turns) } })}
          onStore={() => store.mutate(furniture.id)}
        />
        {done}
      </PieceBar>
    )
  }

  return {
    banner: placingBar() ?? arrangingBar() ?? elsewhereBar(),
    busy: state.kind !== 'idle' || trip !== 'idle',
    // Arrange in the cottage arranges it; in the shed or the shop it asks which to arrange instead.
    arrange: () => {
      play('tap')
      if (inside) send({ type: 'arrange' })
      else setTrip('asking')
    },
  }
}
