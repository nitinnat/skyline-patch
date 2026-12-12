import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { FarmOut } from '../api/types'
import { DecorationIcon, ShedIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText, Segmented } from '../components/ui'
import { PieceThumb } from '../interior/PieceThumb'
import type { Season } from '../world/season'
import { bridge } from './bridge'
import { Collection } from './Collection'
import { type Owned, owned } from './grid'
import { PostcardsLink } from './Postcards'
import { shedNames, whereIs } from './shedLabels'

export function ShedPanel({
  farm,
  season,
  onPlace,
  onPostcards,
  onClose,
  onCover,
}: {
  farm: FarmOut
  season: Season
  onPlace: (chosen: Owned) => void
  onPostcards: () => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const client = useQueryClient()
  const store = useMutation({
    mutationFn: api.storeDecoration,
    onSuccess: () => {
      play('remove')
      return client.invalidateQueries({ queryKey: keys.farm })
    },
  })
  const [view, setView] = useState<'stored' | 'collection'>('stored')
  const items = owned(farm)
  const names = shedNames(items)
  const stored = farm.furniture.filter(({ interior }) => interior === null)
  const pieceNames = new Map(farm.pieces.map(({ key, name }) => [key, name]))
  return (
    <Sheet
      title="Shed"
      media={
        <SheetIcon>
          <ShedIcon size={24} />
        </SheetIcon>
      }
      snap
      onClose={onClose}
      onCover={onCover}
    >
      <Segmented
        label="Shed view"
        value={view}
        options={{ stored: 'Stored', collection: 'Collection' }}
        onChange={setView}
      />
      {view === 'collection' ? (
        <Collection farm={farm} now={season} />
      ) : items.length || stored.length ? (
        <ul className="grid gap-2">
          {items.map((entry, index) => (
            <li
              key={entry.decoration.id}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card bg-cream/90 p-2 pr-2.5 shadow-chip ring-1 ring-line"
            >
              <span className="grid size-12 place-items-center rounded-[0.8rem] bg-radial-[at_50%_40%] from-white to-floor">
                <DecorationIcon item={entry.item.key} size={34} />
              </span>
              <span className="grid flex-1 leading-tight">
                <span className="font-extrabold">{names[index]}</span>
                <span className="text-xs font-bold text-ink-soft">
                  {entry.decoration.x === null || entry.decoration.y === null
                    ? 'In the shed'
                    : whereIs(farm.layout, entry.decoration.x, entry.decoration.y)}
                </span>
              </span>
              {entry.decoration.x === null ? (
                <Button
                  look="primary"
                  size="sm"
                  aria-label={`Place ${names[index]}`}
                  disabled={store.isPending}
                  onClick={() => onPlace(entry)}
                >
                  Place
                </Button>
              ) : (
                <div className="flex gap-1.5">
                  <Button
                    size="sm"
                    aria-label={`Move ${names[index]}`}
                    disabled={store.isPending}
                    onClick={() => onPlace(entry)}
                  >
                    Move
                  </Button>
                  <Button
                    size="sm"
                    look="ghost"
                    aria-label={`Put away ${names[index]}`}
                    disabled={store.isPending}
                    onClick={() => store.mutate(entry.decoration.id)}
                  >
                    Put away
                  </Button>
                </div>
              )}
            </li>
          ))}
          {stored.map((piece) => (
            <li
              key={`piece-${piece.id}`}
              className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card bg-cream/90 p-2 pr-2.5 shadow-chip ring-1 ring-line"
            >
              <PieceThumb item={piece.item_key} className="size-12 rounded-[0.8rem]" />
              <span className="grid flex-1 leading-tight">
                <span className="font-extrabold">{pieceNames.get(piece.item_key)}</span>
                <span className="text-xs font-bold text-ink-soft">In the shed, for the cottage</span>
              </span>
              <Button
                look="primary"
                size="sm"
                aria-label={`Place ${pieceNames.get(piece.item_key)}`}
                onClick={() => {
                  play('tap')
                  onClose()
                  bridge.emit('furnish-piece', { id: piece.id, turns: piece.turns })
                }}
              >
                Place
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-card bg-cream/80 p-4 text-center font-semibold text-ink-soft">
          Your shed is empty. The shop sells decorations.
        </p>
      )}
      <ErrorText error={store.error} />
      <PostcardsLink onOpen={onPostcards} />
    </Sheet>
  )
}
