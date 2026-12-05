import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { CatalogueItem, FarmOut } from '../api/types'
import { CoinIcon, DecorationIcon, LockIcon, ShopIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { withArticle } from '../labels'
import { Panel } from './Panel'

export function ShopPanel({
  farm,
  onToast,
  onToday,
  onClose,
}: {
  farm: FarmOut
  onToast: (message: string) => void
  onToday: () => void
  onClose: () => void
}) {
  const client = useQueryClient()
  const buy = useMutation({
    mutationFn: (item: CatalogueItem) => api.buyItem(item.key),
    onSuccess: (_, item) => {
      play('buy')
      onToast(`Bought ${withArticle(item.name)}. It is in your shed.`)
      return invalidateCoinsAndQuests(client)
    },
    onError: () => play('deny'),
  })
  const locked = (item: CatalogueItem) => item.level > farm.level
  const rank = (item: CatalogueItem) => (locked(item) ? item.level : 0)
  const stock = [...farm.catalogue].sort((a, b) => rank(a) - rank(b))
  return (
    <Panel label="Shop" icon={<ShopIcon size={22} />} onClose={onClose}>
      {farm.catalogue.some((item) => !locked(item) && item.price > farm.coins) && (
        <div className="flex items-center gap-3 rounded-card bg-coin-soft/80 p-2.5 pl-3.5 ring-1 ring-coin/30">
          <CoinIcon size={22} />
          <p className="flex-1 text-sm font-bold">Coins come from today's quests.</p>
          <Button size="sm" onClick={onToday}>
            See Today
          </Button>
        </div>
      )}
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {stock.map((item) => {
          if (locked(item)) return <LockedItem key={item.key} item={item} />
          const short = farm.coins < item.price
          return (
            <li
              key={item.key}
              className="grid content-start gap-2 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line"
            >
              <div className="grid h-20 place-items-center rounded-[0.9rem] bg-radial-[at_50%_40%] from-white to-floor">
                <DecorationIcon item={item.key} size={52} />
              </div>
              <div className="grid gap-0.5 px-0.5">
                <span className="line-clamp-2 min-h-[2.5em] text-sm leading-tight font-extrabold">{item.name}</span>
                <span className="tabular flex items-center gap-0.5 text-sm font-extrabold text-[#7a5408]">
                  <CoinIcon size={16} />
                  {item.price}
                </span>
              </div>
              <Button
                look={short ? 'quiet' : 'coin'}
                size="sm"
                aria-label={`Buy ${item.name}`}
                disabled={buy.isPending || short}
                onClick={() => buy.mutate(item)}
              >
                {short ? `Need ${item.price - farm.coins} more` : 'Buy'}
              </Button>
              {buy.variables?.key === item.key && <ErrorText error={buy.error} />}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

function LockedItem({ item }: { item: CatalogueItem }) {
  return (
    <li className="grid content-start gap-2 rounded-card bg-cream/55 p-2.5 ring-1 ring-line">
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
      <p className="flex min-h-9 items-center justify-center gap-1.5 text-sm font-extrabold text-ink-soft">
        <LockIcon size={15} strokeWidth={2.2} />
        <span>
          <span className="sr-only">Unlocks at </span>Level {item.level}
        </span>
      </p>
    </li>
  )
}
