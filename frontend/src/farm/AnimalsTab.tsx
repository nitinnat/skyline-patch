import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateCoinsAndQuests, keys, useAnimals } from '../api/queries'
import type { Animal, Animals, FarmOut } from '../api/types'
import { CheckIcon, CoinIcon } from '../components/icons'
import { play } from '../components/sound'
import { PieceThumb } from '../interior/PieceThumb'
import { BuyButton, UPCOMING_THUMB, UpcomingTag, useArmed } from './ShopPanel'

// What each kind of animal does on the farm, under its name.
const JOBS: Record<string, string> = {
  cat: 'Keeps watch over the shed and the larder at night. Nothing stored is ever taken while a cat is on watch, and a second cat catches some of the mice the first one misses.',
}

const percent = (share: number) => `${Math.round(share * 100)}%`

// The past week's nights at the shed, oldest first: a filled mark for a mouse caught, a ring for one that got away.
function MouseWatch({ mice }: { mice: Animals['mice'] }) {
  const nights = [...mice.nights].reverse()
  const came = nights.filter(({ mouse }) => mouse).length
  return (
    <section aria-labelledby="mouse-watch" className="grid gap-2 rounded-panel bg-[#f0eadb] p-3 ring-1 ring-line">
      <h3 id="mouse-watch" className="font-display text-lg leading-tight font-semibold">
        Mouse watch
      </h3>
      <p className="text-sm font-semibold text-ink-soft">
        {mice.caught
          ? `The ${mice.cats > 1 ? 'cats' : 'cat'} caught ${mice.caught === 1 ? 'a mouse' : `${mice.caught} mice`} by the shed this week.`
          : came
            ? 'A mouse came by the shed this week and got away empty-pawed.'
            : 'No mice at the shed this week.'}{' '}
        With {mice.cats} {mice.cats > 1 ? 'cats' : 'cat'} on watch, {percent(mice.catch)} of mice are caught.
      </p>
      <ol aria-label="The last seven nights" className="flex gap-1.5">
        {nights.map(({ night, mouse, caught }) => (
          <li
            key={night}
            aria-label={`${new Date(`${night}T12:00`).toLocaleDateString(undefined, { weekday: 'long' })}: ${
              caught ? 'mouse caught' : mouse ? 'a mouse got away' : 'quiet'
            }`}
            className={`size-3.5 rounded-full ${caught ? 'bg-leaf-deep' : mouse ? 'ring-2 ring-leaf-deep/60 ring-inset' : 'bg-ink/10'}`}
          />
        ))}
      </ol>
    </section>
  )
}

// The farm's animals: how many of each it has, each kind's small job, and one more to adopt while the farm has room.
export function AnimalsTab({ farm }: { farm: FarmOut }) {
  const client = useQueryClient()
  const [armed, setArmed] = useArmed()
  const { data } = useAnimals()
  const adopt = useMutation({
    mutationFn: (animal: Animal) => api.adopt(animal.key),
    onSuccess: (animals) => {
      play('buy')
      client.setQueryData(keys.animals, animals)
      return invalidateCoinsAndQuests(client)
    },
    onError: () => play('deny'),
  })
  if (!data) return null
  return (
    <section aria-labelledby="shop-animals" className="grid gap-2.5">
      <div className="grid gap-0.5 px-1">
        <h3 id="shop-animals" className="font-display text-lg leading-tight font-semibold">
          Farm animals
        </h3>
        <p className="text-sm font-semibold text-ink-soft">Each kind has a small job. Once the farm has enough of one, it has no room for more.</p>
      </div>
      <ul className="grid gap-2.5">
        {data.animals.map((animal) => {
          const full = animal.owned >= animal.cap
          const locked = animal.level > farm.level
          return (
            <li key={animal.key} className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 rounded-card bg-cream/90 p-2.5 shadow-chip ring-1 ring-line">
              <div className="relative">
                <PieceThumb
                  item={`${animal.key}:${Math.min(animal.owned, animal.cap - 1)}`}
                  kind="animal"
                  className={`size-18 ${locked ? UPCOMING_THUMB : ''}`}
                />
                {adopt.variables?.key === animal.key && adopt.error && (
                  <p
                    role="alert"
                    className="absolute inset-0 grid place-items-center rounded-[0.9rem] bg-cream/92 px-1 text-center text-xs leading-tight font-bold text-berry"
                  >
                    {adopt.error.message}
                  </p>
                )}
              </div>
              <div className="grid gap-0.5">
                <span className="flex items-baseline justify-between gap-2 text-sm leading-tight font-extrabold">
                  {animal.name}
                  <span className="tabular text-xs text-ink-soft">
                    {animal.owned} of {animal.cap}
                  </span>
                </span>
                <span className="text-xs leading-snug font-semibold text-ink-soft">{JOBS[animal.key]}</span>
              </div>
              <div className="col-span-2 flex min-h-9 items-center justify-between gap-2 px-0.5">
                <span className="tabular flex items-center gap-0.5 text-sm font-extrabold text-[#7a5408]">
                  {!full && (
                    <>
                      <CoinIcon size={16} />
                      {animal.price}
                    </>
                  )}
                </span>
                {full ? (
                  <span className="flex items-center gap-1 rounded-full bg-leaf-soft px-2.5 py-1 text-sm font-extrabold text-leaf-deep">
                    <CheckIcon size={15} strokeWidth={2.4} />
                    {animal.plenty}
                  </span>
                ) : locked ? (
                  <UpcomingTag level={animal.level} />
                ) : (
                  <BuyButton
                    name={animal.name}
                    price={animal.price}
                    coins={farm.coins}
                    confirming={armed === animal.key}
                    pending={adopt.isPending}
                    onArm={() => {
                      adopt.reset()
                      setArmed(animal.key)
                    }}
                    onBuy={() => {
                      setArmed(undefined)
                      adopt.mutate(animal)
                    }}
                  />
                )}
              </div>
            </li>
          )
        })}
      </ul>
      <MouseWatch mice={data.mice} />
    </section>
  )
}
