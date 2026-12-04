import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { CatalogueItem, FarmOut } from '../api/types'
import { CoinIcon, DecorationIcon, ShopIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { withArticle } from '../labels'
import { Panel } from './Panel'

export function ShopPanel({
  farm,
  onToast,
  onClose,
}: {
  farm: FarmOut
  onToast: (message: string) => void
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
  return (
    <Panel label="Shop" icon={<ShopIcon size={22} />} onClose={onClose}>
      <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {farm.catalogue.map((item) => {
          const short = farm.coins < item.price
          return (
            <li
              key={item.key}
              className="grid content-start gap-2 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line"
            >
              <div className="grid h-20 place-items-center rounded-[0.9rem] bg-radial-[at_50%_40%] from-white to-floor">
                <DecorationIcon item={item.key} size={52} />
              </div>
              <div className="flex items-center justify-between gap-1 px-0.5">
                <span className="truncate text-sm font-extrabold">{item.name}</span>
                <span className="tabular flex shrink-0 items-center gap-0.5 text-sm font-extrabold text-[#7a5408]">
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
                Buy
              </Button>
              {buy.variables?.key === item.key && <ErrorText error={buy.error} />}
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
