import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { CatalogueItem, FarmOut } from '../api/types'
import { Button, ErrorText } from '../components/ui'
import { count, withArticle } from '../labels'
import { Sprite } from '../sprites/Sprite'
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
      onToast(`Bought ${withArticle(item.name)}. It is in your shed.`)
      return invalidateCoinsAndQuests(client)
    },
  })
  return (
    <Panel label="Shop" onClose={onClose}>
      <ul className="grid gap-2">
        {farm.catalogue.map((item) => (
          <li key={item.key} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Sprite name={item.sprite} scale={2} />
            <span className="flex-1 font-semibold">{item.name}</span>
            <span className="tabular-nums">{count(item.price, 'coin')}</span>
            <Button
              look="coin"
              aria-label={`Buy ${item.name}`}
              disabled={buy.isPending || farm.coins < item.price}
              onClick={() => buy.mutate(item)}
            >
              Buy
            </Button>
            {buy.variables?.key === item.key && <ErrorText error={buy.error} />}
          </li>
        ))}
      </ul>
    </Panel>
  )
}
