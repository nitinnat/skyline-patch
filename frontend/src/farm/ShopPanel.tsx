import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { CatalogueItem, FarmOut } from '../api/types'
import { CoinIcon, DecorationIcon, LockIcon, ShedIcon, ShopIcon } from '../components/icons'
import { Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, canHover } from '../components/ui'
import type { Season } from '../world/season'
import type { Owned } from './grid'
import { SEASON_NAMES, SEASON_TINTS } from './seasonal'

// A first tap on Buy asks for a second within this long, so a stray tap on a phone never spends coins.
export const CONFIRM_MS = 3000

// Items the shop was opened on, from the level-up card or the level sheet.
const FOCUSED = 'data-focus:bg-coin-soft/70 data-focus:ring-2 data-focus:ring-coin'

// A bought item hands off to the farm to be placed: the page `dismissed` the shop, which then slides away as the item
// lifts off its card.
export function ShopPanel({
  farm,
  season,
  focus = [],
  dismissed,
  openQuests,
  onBought,
  onShed,
  onToday,
  onClose,
}: {
  farm: FarmOut
  season: Season
  focus?: string[]
  dismissed: boolean
  openQuests: number
  onBought: (chosen: Owned) => void
  onShed: () => void
  onToday: () => void
  onClose: () => void
}) {
  const client = useQueryClient()
  const [armed, setArmed] = useState<string>()
  const buy = useMutation({
    mutationFn: (item: CatalogueItem) => api.buyItem(item.key),
    onSuccess: async ({ decoration }, item) => {
      play('buy')
      await invalidateCoinsAndQuests(client)
      onBought({ decoration, item })
    },
    onError: () => play('deny'),
  })
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(undefined), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [armed])
  const locked = (item: CatalogueItem) => item.level > farm.level
  const rank = (item: CatalogueItem) => (locked(item) ? item.level : 0)
  const tier = (item: CatalogueItem) => (locked(item) ? 2 : item.price > farm.coins ? 1 : 0)
  const order = (a: CatalogueItem, b: CatalogueItem) => tier(a) - tier(b) || rank(a) - rank(b)
  const shelf = farm.catalogue.filter((item) => item.season === season).sort(order)
  const stock = farm.catalogue.filter((item) => !item.season).sort(order)
  const owned = (item: CatalogueItem) => farm.decorations.filter(({ item_key }) => item_key === item.key).length
  const card = (item: CatalogueItem) => {
    if (locked(item)) return <LockedItem key={item.key} item={item} focused={focus.includes(item.key)} />
    const short = farm.coins < item.price
    const confirming = armed === item.key
    const count = owned(item)
    return (
      <li
        key={item.key}
        data-focus={focus.includes(item.key) || undefined}
        className={`grid content-start gap-2 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line ${FOCUSED}`}
      >
        <div className="relative grid h-20 place-items-center overflow-hidden rounded-[0.9rem] bg-radial-[at_50%_40%] from-white to-floor">
          <DecorationIcon
            item={item.key}
            size={52}
            className={
              dismissed && buy.variables?.key === item.key
                ? 'animate-[lift-off_420ms_var(--ease-out)_both] motion-reduce:animate-none'
                : ''
            }
          />
          {count > 0 && (
            <span className="tabular absolute top-1.5 right-1.5 rounded-full bg-cream px-2 py-0.5 text-xs font-extrabold text-ink-soft shadow-chip">
              {count} owned
            </span>
          )}
          {buy.variables?.key === item.key && buy.error && (
            <p
              role="alert"
              className="absolute inset-0 grid place-items-center bg-cream/92 px-2 text-center text-sm leading-tight font-bold text-berry animate-[card-in_200ms_var(--ease-out)_both] motion-reduce:animate-none"
            >
              {buy.error.message}
            </p>
          )}
        </div>
        <div className="grid gap-0.5 px-0.5">
          <span className="line-clamp-2 min-h-[2.5em] text-sm leading-tight font-extrabold">{item.name}</span>
          <span className="tabular flex items-center gap-0.5 text-sm font-extrabold text-[#7a5408]">
            <CoinIcon size={16} />
            {item.price}
          </span>
        </div>
        <Button
          look={short ? 'quiet' : confirming ? 'primary' : 'coin'}
          size="sm"
          aria-label={confirming ? `Confirm buying ${item.name}` : `Buy ${item.name}`}
          disabled={buy.isPending || short}
          className={confirming ? 'relative overflow-hidden animate-breathe motion-reduce:animate-none' : ''}
          onClick={() => {
            if (!confirming) {
              play('tap')
              buy.reset()
              return setArmed(item.key)
            }
            setArmed(undefined)
            buy.mutate(item)
          }}
        >
          {short ? `Need ${item.price - farm.coins} more` : confirming ? `${canHover() ? 'Click' : 'Tap'} again to buy` : 'Buy'}
          {confirming && (
            <span
              data-countdown
              aria-hidden
              style={{ animationDuration: `${CONFIRM_MS}ms` }}
              className="absolute inset-x-0 bottom-0 h-[3px] origin-left animate-drain bg-ink/35 motion-reduce:animate-none"
            />
          )}
        </Button>
      </li>
    )
  }
  const stored = farm.decorations.filter(({ x }) => x === null).length
  return (
    <Sheet
      title="Shop"
      media={
        <SheetIcon>
          <ShopIcon size={24} />
        </SheetIcon>
      }
      subtitle={
        <button
          type="button"
          className="pressable flex min-h-11 w-fit items-center gap-1.5 rounded-full bg-ink/[0.06] py-1 pr-3 pl-2 text-sm font-extrabold text-ink-soft"
          onClick={onShed}
        >
          <ShedIcon size={16} />
          {stored ? `Shed, ${stored} to place` : 'Shed'}
        </button>
      }
      snap
      dismissed={dismissed}
      onClose={onClose}
    >
      {openQuests > 0 && [...shelf, ...stock].some((item) => !locked(item) && item.price > farm.coins) && (
        <div className="flex items-center gap-3 rounded-card bg-coin-soft/80 p-2.5 pl-3.5 ring-1 ring-coin/30">
          <CoinIcon size={22} />
          <p className="flex-1 text-sm font-bold">Coins come from today's quests.</p>
          <Button size="sm" onClick={onToday}>
            See Today
          </Button>
        </div>
      )}
      <section aria-labelledby="shop-season" className={`grid gap-2.5 rounded-panel p-3 ring-1 ${SEASON_TINTS[season]}`}>
        <div className="grid gap-0.5 px-1">
          <h3 id="shop-season" className="font-display text-lg leading-tight font-semibold">
            This season
          </h3>
          <p className="text-sm font-semibold text-ink-soft">
            {SEASON_NAMES[season]} pieces. They come back to the shelf every {season}.
          </p>
        </div>
        <ul className="grid grid-cols-2 gap-2.5">{shelf.map(card)}</ul>
      </section>
      <section aria-labelledby="shop-all-year" className="grid gap-2.5">
        <h3 id="shop-all-year" className="px-1 font-display text-lg leading-tight font-semibold">
          All year
        </h3>
        <ul className="grid grid-cols-2 gap-2.5">
          {stock.map(card)}
        </ul>
      </section>
    </Sheet>
  )
}

function LockedItem({ item, focused }: { item: CatalogueItem; focused: boolean }) {
  return (
    <li
      data-focus={focused || undefined}
      className={`grid content-start gap-2 rounded-card bg-cream/55 p-2.5 ring-1 ring-line ${FOCUSED}`}
    >
      <div className="relative grid h-20 place-items-center rounded-[0.9rem] bg-ink/[0.05]">
        <DecorationIcon item={item.key} size={52} className="opacity-40 grayscale" />
        <span className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-cream text-ink-soft shadow-chip">
          <LockIcon size={14} strokeWidth={2.2} />
        </span>
      </div>
      <div className="grid gap-0.5 px-0.5">
        <span className="line-clamp-2 min-h-[2.5em] text-sm leading-tight font-extrabold text-ink-soft">{item.name}</span>
        <span className="tabular flex items-center gap-0.5 text-sm font-extrabold text-ink-soft/80">
          <CoinIcon size={16} className="opacity-50 grayscale" />
          {item.price}
        </span>
      </div>
      <p className="flex min-h-11 items-center justify-center gap-1.5 text-sm font-extrabold text-ink-soft">
        <LockIcon size={15} strokeWidth={2.2} />
        <span>
          <span className="sr-only">Unlocks at </span>Level {item.level}
        </span>
      </p>
    </li>
  )
}
