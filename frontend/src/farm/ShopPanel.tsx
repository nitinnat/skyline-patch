import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { CatalogueItem, FarmOut, HomeUpgrade } from '../api/types'
import { ArmchairIcon, CheckIcon, ChevronIcon, CoinIcon, HomeIcon, PawIcon, ShedIcon, ShopIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, canHover, Segmented, useWide } from '../components/ui'
import type { Season } from '../world/season'
import { boughtBed } from '../beds/layout'
import { GreenhouseBuild } from '../greenhouse/GreenhouseBuild'
import { InteriorShop } from '../interior/InteriorShop'
import { PieceThumb } from '../interior/PieceThumb'
import { AnimalsTab } from './AnimalsTab'
import { bridge } from './bridge'
import type { Owned } from './grid'
import { SEASON_NAMES, SEASON_TINTS } from './seasonal'

// A first tap on Buy asks for a second within this long, so a stray tap on a phone never spends coins.
export const CONFIRM_MS = 5000

export type ShopTab = 'shop' | 'home' | 'cottage' | 'animals'

// What each home upgrade adds, under its name in the Home tab.
const UPGRADE_LINES: Record<string, string> = {
  window_boxes: "Painted shutters, and a box of the season's flowers under each window.",
  porch: 'A timber porch with a bench and a lantern that lights at dusk. The cat naps here.',
  chimney: 'A stone chimney that smokes on cold days and at night, and warm windows.',
  loft: 'A loft room under a dormer, its round window lit at night.',
}

function QuestsHint({ onToday }: { onToday: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-card bg-coin-soft/80 p-2.5 pl-3.5 ring-1 ring-coin/30">
      <CoinIcon size={22} />
      <p className="flex-1 text-sm font-bold">Coins come from today's quests.</p>
      <Button size="sm" onClick={onToday}>
        See Today
      </Button>
    </div>
  )
}

export function useArmed() {
  const [armed, setArmed] = useState<string>()
  useEffect(() => {
    if (!armed) return
    const timer = setTimeout(() => setArmed(undefined), CONFIRM_MS)
    return () => clearTimeout(timer)
  }, [armed])
  return [armed, setArmed] as const
}

export function BuyButton({
  name,
  price,
  coins,
  confirming,
  pending,
  onArm,
  onBuy,
}: {
  name: string
  price: number
  coins: number
  confirming: boolean
  pending: boolean
  onArm: () => void
  onBuy: () => void
}) {
  const short = coins < price
  const [touch, setTouch] = useState(() => !canHover())
  return (
    <Button
      look={short ? 'quiet' : confirming ? 'primary' : 'coin'}
      size="sm"
      aria-label={confirming ? `Confirm buying ${name}` : `Buy ${name}`}
      disabled={pending || short}
      className={confirming ? 'relative overflow-hidden animate-breathe motion-reduce:animate-none' : ''}
      onPointerDown={(event) => setTouch(event.pointerType !== 'mouse')}
      onClick={() => {
        if (confirming) return onBuy()
        play('tap')
        onArm()
      }}
    >
      {short ? `Need ${price - coins} more` : confirming ? `${touch ? 'Tap' : 'Click'} again to buy` : 'Buy'}
      {confirming && (
        <span
          data-countdown
          aria-hidden
          style={{ animationDuration: `${CONFIRM_MS}ms` }}
          className="absolute inset-x-0 bottom-0 h-[3px] origin-left animate-drain bg-ink/35 motion-reduce:animate-none"
        />
      )}
    </Button>
  )
}

// A piece above his level is shown as it will be, a touch quieter, with the level it comes at: something to look
// forward to, not a door shut.
export const UPCOMING_THUMB = 'opacity-85 saturate-[0.8]'

export function UpcomingTag({ level }: { level: number }) {
  return (
    <p className="flex min-h-11 items-center justify-center">
      <span className="flex items-center gap-1 rounded-full bg-leaf-soft py-1 pr-3 pl-2 text-sm font-extrabold text-leaf-deep ring-1 ring-leaf/20">
        <ChevronIcon size={14} strokeWidth={2.6} className="-rotate-90" />
        <span>
          <span className="sr-only">Unlocks at </span>Level {level}
        </span>
      </span>
    </p>
  )
}

// Items the shop was opened on, from the level-up card or the level sheet.
const FOCUSED = 'data-focus:bg-coin-soft/70 data-focus:ring-2 data-focus:ring-coin'

// A bought item hands off to the farm to be placed: the page `dismissed` the shop, which then slides away as the item
// lifts off its card.
export function ShopPanel({
  farm,
  season,
  focus = [],
  tab = 'shop',
  dismissed,
  openQuests,
  onBought,
  onBuilt,
  onShed,
  onToday,
  onClose,
  onCover,
}: {
  farm: FarmOut
  season: Season
  focus?: string[]
  tab?: ShopTab
  dismissed: boolean
  openQuests: number
  onBought: (chosen: Owned) => void
  onBuilt: (level: number, upgrade: HomeUpgrade) => void
  onShed: () => void
  onToday: () => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const client = useQueryClient()
  const [armed, setArmed] = useArmed()
  const [view, setView] = useState(tab)
  const wide = useWide()
  const shelves = useRef<HTMLDivElement>(null)
  const buy = useMutation({
    mutationFn: (item: CatalogueItem) => api.buyItem(item.key),
    onSuccess: async ({ decoration }, item) => {
      play('buy')
      await invalidateCoinsAndQuests(client)
      onBought({ decoration, item })
    },
    onError: () => play('deny'),
  })
  const locked = (item: CatalogueItem) => item.level > farm.level
  const rank = (item: CatalogueItem) => (locked(item) ? item.level : 0)
  const tier = (item: CatalogueItem) => (locked(item) ? 2 : item.price > farm.coins ? 1 : 0)
  const order = (a: CatalogueItem, b: CatalogueItem) => tier(a) - tier(b) || rank(a) - rank(b)
  const shelf = farm.catalogue.filter((item) => item.season === season).sort(order)
  const stock = farm.catalogue.filter((item) => !item.season && !boughtBed(item.key)).sort(order)
  const beds = farm.catalogue.filter((item) => boughtBed(item.key)).sort(order)
  const owned = (item: CatalogueItem) => farm.decorations.filter(({ item_key }) => item_key === item.key).length
  const card = (item: CatalogueItem) => {
    const upcoming = locked(item)
    const count = owned(item)
    return (
      <li
        key={item.key}
        data-focus={focus.includes(item.key) || undefined}
        className={`relative grid content-start gap-2 rounded-card p-2.5 ring-1 ring-line ${upcoming ? 'bg-cream/60' : 'bg-cream/90 shadow-chip'} ${FOCUSED}`}
      >
        <div className="relative">
          <PieceThumb
            item={item.key}
            kind="decoration"
            className={
              'h-24 w-full ' +
              (upcoming
                ? UPCOMING_THUMB
                : dismissed && buy.variables?.key === item.key
                  ? 'animate-[lift-off_420ms_var(--ease-out)_both] motion-reduce:animate-none'
                  : '')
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
              className="absolute inset-0 grid place-items-center rounded-[0.9rem] bg-cream/92 px-2 text-center text-sm leading-tight font-bold text-berry animate-[card-in_200ms_var(--ease-out)_both] motion-reduce:animate-none"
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
        {upcoming ? (
          <UpcomingTag level={item.level} />
        ) : (
          <BuyButton
            name={item.name}
            price={item.price}
            coins={farm.coins}
            confirming={armed === item.key}
            pending={buy.isPending}
            onArm={() => {
              buy.reset()
              setArmed(item.key)
            }}
            onBuy={() => {
              setArmed(undefined)
              buy.mutate(item)
            }}
          />
        )}
      </li>
    )
  }
  const stored =
    farm.decorations.filter(({ x }) => x === null).length + farm.furniture.filter(({ interior }) => interior === null).length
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
          aria-label={stored ? `Shed, ${stored} to place` : 'Shed'}
          className={
            'pressable tabular flex min-h-11 w-fit shrink-0 items-center gap-1.5 rounded-full bg-ink/[0.06] py-1 text-sm ' +
            `font-extrabold text-ink-soft ${wide ? 'pr-3 pl-2' : 'min-w-11 justify-center px-3'}`
          }
          onClick={onShed}
        >
          <ShedIcon size={16} />
          {wide ? (stored ? `Shed, ${stored} to place` : 'Shed') : stored || null}
        </button>
      }
      bar={
        <Segmented
          label="Shop view"
          value={view}
          options={{ shop: 'Shop', home: 'Home', cottage: 'Cottage', animals: 'Animals' }}
          icon={
            wide
              ? (option) =>
                  ({
                    shop: <ShopIcon size={18} />,
                    home: <HomeIcon size={18} />,
                    cottage: <ArmchairIcon size={18} />,
                    animals: <PawIcon size={18} />,
                  })[option]
              : undefined
          }
          onChange={(next) => {
            setView(next)
            shelves.current?.scrollIntoView({ block: 'start' })
          }}
        />
      }
      snap
      dismissed={dismissed}
      onClose={onClose}
      onCover={onCover}
    >
      <div ref={shelves} className="grid gap-4">
        {view === 'animals' ? (
          <AnimalsTab farm={farm} />
        ) : view === 'cottage' ? (
          <InteriorShop farm={farm} onPlace={onClose} />
        ) : view === 'home' ? (
          <HomeTab farm={farm} openQuests={openQuests} onBuilt={onBuilt} onToday={onToday} />
        ) : (
          <>
            {openQuests > 0 && [...shelf, ...beds, ...stock].some((item) => !locked(item) && item.price > farm.coins) && (
              <QuestsHint onToday={onToday} />
            )}
            <section aria-labelledby="shop-season" className={`grid gap-0.5 rounded-panel px-3 pb-3 ring-1 ${SEASON_TINTS[season]}`}>
              <ShelfTitle id="shop-season" className={`-mx-3 rounded-t-panel px-4 pt-3 ${SEASON_TINTS[season]}`}>
                This season
              </ShelfTitle>
              <p className="px-1 text-sm font-semibold text-ink-soft">
                {SEASON_NAMES[season]} pieces. They come back to the shelf every {season}.
              </p>
              <ul className="mt-2 grid grid-cols-2 gap-2.5">{shelf.map(card)}</ul>
            </section>
            {beds.length > 0 && (
              <section aria-labelledby="shop-beds" className="grid gap-0.5 rounded-panel bg-[#f0f0df] px-3 pb-3 ring-1 ring-leaf/20">
                <ShelfTitle id="shop-beds" className="-mx-3 rounded-t-panel bg-[#f0f0df] px-4 pt-3">
                  Vegetable beds
                </ShelfTitle>
                <p className="px-1 text-sm font-semibold text-ink-soft">
                  Real beds you plant square by square with what you grow, each with its own watering and harvest quests.
                  The Raised bed under All year is a decoration.
                </p>
                <ul className="mt-2 grid grid-cols-2 gap-2.5">{beds.map(card)}</ul>
              </section>
            )}
            <section aria-labelledby="shop-all-year" className="grid gap-2.5">
              <ShelfTitle id="shop-all-year" className="-mx-5 bg-paper px-6 pt-2">
                All year
              </ShelfTitle>
              <ul className="grid grid-cols-2 gap-2.5">
                {stock.map(card)}
              </ul>
            </section>
          </>
        )}
      </div>
    </Sheet>
  )
}

// A shelf's name stays at the top of the sheet while its pieces scroll under it, so a long shop never loses its place.
export function ShelfTitle({ id, className, children }: { id: string; className: string; children: string }) {
  return (
    <h3 id={id} className={`sticky top-0 z-10 pb-1.5 font-display text-lg leading-tight font-semibold ${className}`}>
      {children}
    </h3>
  )
}

// The cottage's upgrades, bought one after another as his level allows. Each is built for good.
function HomeTab({
  farm,
  openQuests,
  onBuilt,
  onToday,
}: {
  farm: FarmOut
  openQuests: number
  onBuilt: (level: number, upgrade: HomeUpgrade) => void
  onToday: () => void
}) {
  const client = useQueryClient()
  const [armed, setArmed] = useArmed()
  const upgrade = useMutation({
    mutationFn: (step: HomeUpgrade) => api.upgradeHome(step.key),
    onSuccess: ({ home_level }, step) => {
      play('buy')
      bridge.emit('hold-home', null)
      onBuilt(home_level, step)
      return invalidateCoinsAndQuests(client)
    },
    onError: () => play('deny'),
  })
  const next = farm.home.at(farm.home_level)
  return (
    <section aria-labelledby="shop-home" className="grid gap-2.5">
      <div className="grid gap-0.5 px-1">
        <h3 id="shop-home" className="font-display text-lg leading-tight font-semibold">
          Your cottage
        </h3>
        <p className="text-sm font-semibold text-ink-soft">Four improvements, built in turn. Each one stays for good.</p>
      </div>
      {openQuests > 0 && next && next.level <= farm.level && next.price > farm.coins && <QuestsHint onToday={onToday} />}
      <ol className="grid gap-2.5">
        {farm.home.map((step, index) => {
          const built = index < farm.home_level
          const ready = step === next && step.level <= farm.level
          return (
            <li
              key={step.key}
              className={`grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 rounded-card p-2.5 ring-1 ring-line ${
                ready || built ? 'bg-cream/90 shadow-chip' : 'bg-cream/60'
              }`}
            >
              <div className="relative">
                <PieceThumb item={step.key} kind="home" className={`size-18 ${built || ready ? '' : UPCOMING_THUMB}`} />
                {upgrade.variables?.key === step.key && upgrade.error && (
                  <p
                    role="alert"
                    className="absolute inset-0 grid place-items-center rounded-[0.9rem] bg-cream/92 px-1 text-center text-xs leading-tight font-bold text-berry"
                  >
                    {upgrade.error.message}
                  </p>
                )}
              </div>
              <div className="grid gap-0.5">
                <span className="text-sm leading-tight font-extrabold">{step.name}</span>
                <span className="text-xs leading-snug font-semibold text-ink-soft">{UPGRADE_LINES[step.key]}</span>
              </div>
              <div className="col-span-2 flex min-h-9 items-center justify-between gap-2 px-0.5">
                <span className="tabular flex items-center gap-0.5 text-sm font-extrabold text-[#7a5408]">
                  {!built && (
                    <>
                      <CoinIcon size={16} />
                      {step.price}
                    </>
                  )}
                </span>
                {built ? (
                  <span className="flex items-center gap-1 rounded-full bg-leaf-soft px-2.5 py-1 text-sm font-extrabold text-leaf-deep">
                    <CheckIcon size={15} strokeWidth={2.4} />
                    Built
                  </span>
                ) : ready ? (
                  <BuyButton
                    name={step.name}
                    price={step.price}
                    coins={farm.coins}
                    confirming={armed === step.key}
                    pending={upgrade.isPending}
                    onArm={() => {
                      upgrade.reset()
                      setArmed(step.key)
                    }}
                    onBuy={() => {
                      setArmed(undefined)
                      upgrade.mutate(step)
                    }}
                  />
                ) : (
                  <UpcomingTag level={step.level} />
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <GreenhouseBuild farm={farm} />
    </section>
  )
}
