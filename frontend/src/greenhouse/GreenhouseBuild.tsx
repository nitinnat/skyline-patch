import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests } from '../api/queries'
import type { FarmOut } from '../api/types'
import { CheckIcon, CoinIcon, GreenhouseIcon, LockIcon } from '../components/icons'
import { play } from '../components/sound'
import { BuyButton, useArmed } from '../farm/ShopPanel'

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
      <div className={`grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 rounded-card p-2.5 ring-1 ring-line ${built || ready ? 'bg-cream/90 shadow-chip' : 'bg-cream/55'}`}>
        <div className="relative grid size-16 place-items-center rounded-[0.9rem] bg-radial-[at_50%_40%] from-white to-floor text-leaf-deep">
          <GreenhouseIcon size={40} className={built || ready ? '' : 'opacity-40'} />
          {build.error && (
            <p role="alert" className="absolute inset-0 grid place-items-center rounded-[0.9rem] bg-cream/92 px-1 text-center text-xs leading-tight font-bold text-berry">
              {build.error.message}
            </p>
          )}
        </div>
        <div className="grid gap-0.5">
          <span className={`text-sm leading-tight font-extrabold ${built || ready ? '' : 'text-ink-soft'}`}>{greenhouse.name}</span>
          <span className="text-xs leading-snug font-semibold text-ink-soft">
            Glass all round, beside the shed. Start real seeds in trays on its benches, and pot them up when they are ready.
          </span>
        </div>
        <div className="col-span-2 flex min-h-9 items-center justify-between gap-2 px-0.5">
          <span className={`tabular flex items-center gap-0.5 text-sm font-extrabold ${ready ? 'text-[#7a5408]' : 'text-ink-soft/80'}`}>
            {!built && (
              <>
                <CoinIcon size={16} className={ready ? '' : 'opacity-50 grayscale'} />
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
            <span className="flex items-center gap-1.5 text-sm font-extrabold text-ink-soft">
              <LockIcon size={15} strokeWidth={2.2} />
              <span>
                <span className="sr-only">Unlocks at </span>Level {greenhouse.level}
              </span>
            </span>
          )}
        </div>
      </div>
    </section>
  )
}
