import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { FarmOut } from '../api/types'
import { CheckIcon, CoinIcon } from '../components/icons'
import { play } from '../components/sound'
import { BuyButton, UPCOMING_THUMB, UpcomingTag, useArmed } from '../farm/ShopPanel'
import { PieceThumb } from '../interior/PieceThumb'

// The greenhouse in the Home tab: built once, beside the shed, when his level allows.
export function GreenhouseBuild({ farm }: { farm: FarmOut }) {
  const client = useQueryClient()
  const [armed, setArmed] = useArmed()
  const build = useMutation({
    mutationFn: api.buildGreenhouse,
    onSuccess: () => {
      play('hammer')
      return invalidateCoinsAndQuests(client)
    },
    onError: () => play('deny'),
  })
  const { greenhouse } = farm
  const built = farm.layout.greenhouse !== null
  const ready = !built && greenhouse.level <= farm.level
  return (
    <section aria-labelledby="shop-greenhouse" className="grid gap-2.5">
      <h3 id="shop-greenhouse" className="px-1 font-display text-lg leading-tight font-semibold">
        Greenhouse
      </h3>
      <div className={`grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 rounded-card p-2.5 ring-1 ring-line ${built || ready ? 'bg-cream/90 shadow-chip' : 'bg-cream/60'}`}>
        <div className="relative">
          <PieceThumb item="greenhouse" kind="greenhouse" className={`size-18 ${built || ready ? '' : UPCOMING_THUMB}`} />
          {build.error && (
            <p role="alert" className="absolute inset-0 grid place-items-center rounded-[0.9rem] bg-cream/92 px-1 text-center text-xs leading-tight font-bold text-berry">
              {build.error.message}
            </p>
          )}
        </div>
        <div className="grid gap-0.5">
          <span className="text-sm leading-tight font-extrabold">{greenhouse.name}</span>
          <span className="text-xs leading-snug font-semibold text-ink-soft">
            Glass all round, beside the shed. Start real seeds in trays on its benches, and pot them up when they are ready.
          </span>
        </div>
        <div className="col-span-2 flex min-h-9 items-center justify-between gap-2 px-0.5">
          <span className="tabular flex items-center gap-0.5 text-sm font-extrabold text-[#7a5408]">
            {!built && (
              <>
                <CoinIcon size={16} />
                {greenhouse.price}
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
              name={greenhouse.name}
              price={greenhouse.price}
              coins={farm.coins}
              confirming={armed === greenhouse.key}
              pending={build.isPending}
              onArm={() => {
                build.reset()
                setArmed(greenhouse.key)
              }}
              onBuy={() => {
                setArmed(undefined)
                build.mutate()
              }}
            />
          ) : (
            <UpcomingTag level={greenhouse.level} />
          )}
        </div>
      </div>
    </section>
  )
}
