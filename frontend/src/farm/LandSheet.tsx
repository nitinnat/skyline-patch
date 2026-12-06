import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { FarmOut, Land } from '../api/types'
import { CoinIcon, LandIcon, LockIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button } from '../components/ui'
import { CelebrationCard } from './Level'
import { CONFIRM_MS } from './ShopPanel'

// Land for sale, opened from its stake. Like a shop item it is locked below its level and asks for a second tap.
export function LandSheet({
  farm,
  land,
  onBought,
  onToday,
  onClose,
  onCover,
}: {
  farm: FarmOut
  land: Land
  onBought: (land: Land) => void
  onToday: () => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const client = useQueryClient()
  const [armed, setArmed] = useState(false)
  const buy = useMutation({
    mutationFn: () => api.buyLand(land.key),
    onSuccess: async () => {
      play('buy')
      onBought(land)
      await invalidateCoinsAndQuests(client)
    },
    onError: () => play('deny'),
  })
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(false), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [armed])
  const locked = land.level > farm.level
  const short = farm.coins < land.price
  return (
    <Sheet
      title={land.name}
      media={
        <SheetIcon>
          <LandIcon size={24} />
        </SheetIcon>
      }
      subtitle={<span className="text-sm font-bold text-ink-soft">{land.blurb}</span>}
      onClose={onClose}
      onCover={onCover}
    >
      <div className="grid gap-3">
        <div className="flex items-center gap-3 rounded-card bg-cream/90 p-3 pl-3.5 shadow-chip ring-1 ring-line">
          <span className="tabular flex flex-1 items-center gap-1 text-lg font-extrabold text-[#7a5408]">
            <CoinIcon size={20} />
            {land.price}
          </span>
          <span
            className={
              'flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-extrabold ' +
              (locked ? 'bg-ink/[0.06] text-ink-soft' : 'bg-leaf-soft text-leaf-deep')
            }
          >
            {locked && <LockIcon size={14} strokeWidth={2.2} />}
            Level {land.level}
          </span>
        </div>
        <p className="text-sm text-ink-soft">
          Once it is yours the trees step back and it joins the farm, ready for decorations.
        </p>
        {buy.error && (
          <p role="alert" className="text-sm font-bold text-berry">
            {buy.error.message}
          </p>
        )}
        {locked ? (
          <Button size="lg" disabled aria-label={`Unlocks at level ${land.level}`}>
            <LockIcon size={16} strokeWidth={2.2} />
            Level {land.level}
          </Button>
        ) : short ? (
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <Button size="lg" disabled>
              Need {land.price - farm.coins} more
            </Button>
            <Button size="lg" onClick={onToday}>
              See Today
            </Button>
          </div>
        ) : (
          <Button
            look="coin"
            size="lg"
            aria-label={armed ? `Confirm buying ${land.name}` : `Buy ${land.name}`}
            disabled={buy.isPending}
            className={armed ? 'ring-2 ring-coin-deep animate-pop motion-reduce:animate-none' : ''}
            onClick={() => {
              if (!armed) {
                play('tap')
                buy.reset()
                return setArmed(true)
              }
              setArmed(false)
              buy.mutate()
            }}
          >
            {armed ? 'Tap to buy' : 'Buy land'}
          </Button>
        )}
      </div>
    </Sheet>
  )
}

export function LandCard({ land, onDone }: { land: Land; onDone: () => void }) {
  return (
    <CelebrationCard
      eyebrow="New land"
      title={land.name}
      badge={
        <span className="grid size-20 place-items-center rounded-full bg-leaf-soft text-leaf-deep shadow-chip ring-4 ring-cream">
          <LandIcon size={44} strokeWidth={1.6} />
        </span>
      }
      onDone={onDone}
    >
      <span className="text-sm font-bold text-ink-soft">The farm reaches past the old tree line now.</span>
    </CelebrationCard>
  )
}
