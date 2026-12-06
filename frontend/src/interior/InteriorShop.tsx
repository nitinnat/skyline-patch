import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { FarmOut, Piece } from '../api/types'
import { CoinIcon, LockIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button } from '../components/ui'
import { bridge } from '../farm/bridge'
import { BuyButton, useArmed } from '../farm/ShopPanel'
import { PieceThumb } from './PieceThumb'

const SHELVES: { spot: Piece['spot']; title: string; line: string }[] = [
  { spot: 'floor', title: 'Furniture', line: 'Seats, tables, shelves and lamps. Turn them as you set them down.' },
  { spot: 'rug', title: 'Rugs', line: 'They lie under furniture, and you walk on them.' },
  { spot: 'wall', title: 'For the walls', line: 'Pictures, a mirror and shelves that hang on open wall.' },
  { spot: 'window', title: 'Curtains', line: 'One pair to a window, in place of the plain ones.' },
]

// The cottage's tab of the shop: pieces bought here are placed inside straight away, or kept to place later from the
// list at the top.
export function InteriorShop({ farm, onPlace }: { farm: FarmOut; onPlace: () => void }) {
  const client = useQueryClient()
  const [armed, setArmed] = useArmed()
  const buy = useMutation({
    mutationFn: (piece: Piece) => api.buyPiece(piece.key),
    onSuccess: async ({ furniture }) => {
      play('buy')
      await invalidateCoinsAndQuests(client)
      onPlace()
      bridge.emit('furnish-piece', { id: furniture.id, turns: 0 })
    },
    onError: () => play('deny'),
  })
  const named = (key: string) => farm.pieces.find((piece) => piece.key === key)
  const stored = farm.furniture.filter(({ interior }) => interior === null)
  const owned = (piece: Piece) => farm.furniture.filter(({ item_key }) => item_key === piece.key).length
  const order = (a: Piece, b: Piece) => Number(a.level > farm.level) - Number(b.level > farm.level) || a.level - b.level || a.price - b.price
  const card = (piece: Piece) => {
    const locked = piece.level > farm.level
    const count = owned(piece)
    return (
      <li key={piece.key} className={`grid content-start gap-2 rounded-card p-2.5 ring-1 ring-line ${locked ? 'bg-cream/55' : 'bg-cream/90 shadow-chip'}`}>
        <div className="relative">
          <PieceThumb item={piece.key} className={`h-20 w-full ${locked ? 'opacity-40 grayscale' : ''}`} />
          {count > 0 && (
            <span className="tabular absolute top-1.5 right-1.5 rounded-full bg-cream px-2 py-0.5 text-xs font-extrabold text-ink-soft shadow-chip">
              {count} owned
            </span>
          )}
          {buy.variables?.key === piece.key && buy.error && (
            <p role="alert" className="absolute inset-0 grid place-items-center rounded-[0.9rem] bg-cream/92 px-2 text-center text-sm leading-tight font-bold text-berry">
              {buy.error.message}
            </p>
          )}
        </div>
        <div className="grid gap-0.5 px-0.5">
          <span className={`line-clamp-2 min-h-[2.5em] text-sm leading-tight font-extrabold ${locked ? 'text-ink-soft' : ''}`}>{piece.name}</span>
          <span className={`tabular flex items-center gap-0.5 text-sm font-extrabold ${locked ? 'text-ink-soft/80' : 'text-[#7a5408]'}`}>
            <CoinIcon size={16} className={locked ? 'opacity-50 grayscale' : ''} />
            {piece.price}
          </span>
        </div>
        {locked ? (
          <p className="flex min-h-11 items-center justify-center gap-1.5 text-sm font-extrabold text-ink-soft">
            <LockIcon size={15} strokeWidth={2.2} />
            <span>
              <span className="sr-only">Unlocks at </span>Level {piece.level}
            </span>
          </p>
        ) : (
          <BuyButton
            name={piece.name}
            price={piece.price}
            coins={farm.coins}
            confirming={armed === piece.key}
            pending={buy.isPending}
            onArm={() => {
              buy.reset()
              setArmed(piece.key)
            }}
            onBuy={() => {
              setArmed(undefined)
              buy.mutate(piece)
            }}
          />
        )}
      </li>
    )
  }
  return (
    <>
      {stored.length > 0 && (
        <section aria-labelledby="shop-stored" className="grid gap-2 rounded-panel bg-coin-soft/60 p-3 ring-1 ring-coin/30">
          <h3 id="shop-stored" className="px-1 font-display text-lg leading-tight font-semibold">
            Waiting to be placed
          </h3>
          <ul className="grid gap-2">
            {stored.map((furniture) => {
              const piece = named(furniture.item_key)
              return (
                piece && (
                  <li key={furniture.id} className="flex items-center gap-3 rounded-card bg-cream/90 p-2 pr-2.5 shadow-chip ring-1 ring-line">
                    <PieceThumb item={piece.key} className="size-12" />
                    <span className="flex-1 font-extrabold leading-tight">{piece.name}</span>
                    <Button
                      look="primary"
                      size="sm"
                      aria-label={`Place the ${piece.name}`}
                      onClick={() => {
                        play('tap')
                        onPlace()
                        bridge.emit('furnish-piece', { id: furniture.id, turns: furniture.turns })
                      }}
                    >
                      Place
                    </Button>
                  </li>
                )
              )
            })}
          </ul>
        </section>
      )}
      {SHELVES.map(({ spot, title, line }) => (
        <section key={spot} aria-labelledby={`shop-${spot}`} className="grid gap-2.5">
          <div className="grid gap-0.5 px-1">
            <h3 id={`shop-${spot}`} className="font-display text-lg leading-tight font-semibold">
              {title}
            </h3>
            <p className="text-sm font-semibold text-ink-soft">{line}</p>
          </div>
          <ul className="grid grid-cols-2 gap-2.5">{farm.pieces.filter((piece) => piece.spot === spot).sort(order).map(card)}</ul>
        </section>
      ))}
    </>
  )
}
