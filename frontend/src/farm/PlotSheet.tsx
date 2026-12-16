import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys, useRestoration } from '../api/queries'
import type { Land, LandFuture, Native, NativeRegion, PlotFuture, Shrub } from '../api/types'
import { CheckIcon, LandIcon, LeafIcon } from '../components/icons'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { onDay } from '../garden/Journal'

const INITIALS = 'JFMAMJJASOND'
const monthName = (month: number) => new Date(2000, month - 1, 1).toLocaleString('en-US', { month: 'long' })
const label = 'text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase'

export const BLOOM: Record<string, string> = {
  yellow: '#e8b923',
  orange: '#e57a2e',
  red: '#c8413a',
  pink: '#de7fa8',
  purple: '#8a5bb0',
  blue: '#4f7fc4',
  white: '#ece6d6',
  green: '#8db369',
  brown: '#8a5a32',
}
const tint = (colour: string) => BLOOM[colour] ?? BLOOM.yellow

// The months after `from`, round the year, until the first one he can sow in.
export const opensIn = (sow: number[], from: number) =>
  Array.from({ length: 12 }, (_, k) => ((from + k) % 12) + 1).find((month) => sow.includes(month))

const FUTURES: { key: LandFuture | null; name: string; blurb: string }[] = [
  {
    key: 'meadow',
    name: 'Native meadow',
    blurb: 'Sown with wildflowers native to your region. It greens, flowers and sets seed over the real seasons.',
  },
  {
    key: 'pond',
    name: 'Dug pond',
    blurb: 'Dug beside the brook and fed from it, edged with plants native to pond sides in your region.',
  },
  {
    key: 'woodland',
    name: 'Woodland edge',
    blurb: 'Native shrubs and small trees grading out from the tree line. They flower, fruit and colour on real timing.',
  },
  { key: null, name: 'Open grass', blurb: 'Kept as mown grass, ready for decorations.' },
]
// Only the clearing has a brook to feed a pond.
const POND_LAND = 'brook_clearing'
const SUBTITLE: Record<LandFuture, [string, string]> = {
  meadow: ['Native meadow', 'mix'],
  pond: ['Dug pond', 'edge'],
  woodland: ['Woodland edge', 'natives'],
}

function BloomStrip({ native }: { native: Native }) {
  const colour = tint(native.colours[0])
  return (
    <span className="flex gap-0.5" role="img" aria-label={`Blooms ${native.bloom.map(monthName).join(', ')}`}>
      {[...INITIALS].map((initial, k) => {
        const on = native.bloom.includes(k + 1)
        return (
          <span
            key={`${initial}${k}`}
            className={`grid h-5 w-4 place-items-center rounded-[0.3rem] text-[0.5625rem] font-extrabold ${on ? 'text-ink/70' : 'bg-ink/[0.05] text-ink-soft/60'}`}
            style={on ? { background: colour } : undefined}
          >
            {initial}
          </span>
        )
      })}
    </span>
  )
}

function Mix({ natives }: { natives: Native[] }) {
  return (
    <ul className="grid gap-1.5">
      {natives.map((native) => (
        <li key={native.symbol} className="grid gap-1.5 rounded-card bg-cream/90 px-3 py-2.5 shadow-chip ring-1 ring-line">
          <span className="flex items-baseline gap-2">
            <span className="flex shrink-0 -space-x-1 self-center" role="img" aria-label={native.colours.join(', ')}>
              {native.colours.map((colour) => (
                <span key={colour} className="size-2.5 rounded-full ring-1 ring-cream" style={{ background: tint(colour) }} />
              ))}
            </span>
            <span className="font-extrabold text-ink">{native.name}</span>
            <span className="truncate text-xs text-ink-soft italic">{native.latin}</span>
            <a
              href={native.source}
              target="_blank"
              rel="noopener noreferrer"
              className="ml-auto shrink-0 text-xs font-bold text-leaf-deep underline-offset-2 hover:underline"
            >
              Source
            </a>
          </span>
          <BloomStrip native={native} />
        </li>
      ))}
    </ul>
  )
}

const months = (list: number[]) => list.map(monthName).join(', ')

// A shrub's year: its flowering months in its flower colour, and a berry in its fruit colour on each fruiting month.
function YearStrip({ shrub }: { shrub: Shrub }) {
  const flower = tint(shrub.colours[0])
  const fruit = tint(shrub.fruit_colour)
  return (
    <span className="flex gap-0.5" role="img" aria-label={`Flowers ${months(shrub.bloom)}; fruit ${months(shrub.fruit)}`}>
      {[...INITIALS].map((initial, k) => {
        const on = shrub.bloom.includes(k + 1)
        return (
          <span
            key={`${initial}${k}`}
            className={`relative grid h-5 w-4 place-items-center rounded-[0.3rem] text-[0.5625rem] font-extrabold ${on ? 'text-ink/70' : 'bg-ink/[0.05] text-ink-soft/60'}`}
            style={on ? { background: flower } : undefined}
          >
            {initial}
            {shrub.fruit.includes(k + 1) && (
              <span className="absolute -bottom-1 size-2 rounded-full ring-1 ring-cream" style={{ background: fruit }} />
            )}
          </span>
        )
      })}
    </span>
  )
}

function Shrubs({ shrubs }: { shrubs: Shrub[] }) {
  return (
    <ul className="grid gap-1.5">
      {shrubs.map((shrub) => (
        <li key={shrub.symbol} className="grid gap-2 rounded-card bg-cream/90 px-3 py-2.5 shadow-chip ring-1 ring-line">
          <span className="flex items-baseline gap-2">
            <span className="font-extrabold text-ink">{shrub.name}</span>
            <span className="truncate text-xs text-ink-soft italic">{shrub.latin}</span>
          </span>
          <YearStrip shrub={shrub} />
          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-ink-soft">
            <span>{shrub.evergreen ? 'Evergreen' : shrub.autumn ? `Turns ${shrub.autumn} in autumn` : 'Bare in winter'}</span>
            <span className="ml-auto flex gap-3 font-bold">
              {shrub.sources.map((href) => (
                <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="text-leaf-deep underline-offset-2 hover:underline">
                  {new URL(href).hostname.replace(/^(www|plants\.ces)\./, '')}
                </a>
              ))}
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}

function Sowing({
  plot,
  region,
  sowNow,
  onSow,
  pending,
}: {
  plot: PlotFuture
  region: NativeRegion
  sowNow: boolean
  onSow: () => void
  pending: boolean
}) {
  const opens = opensIn(region.sow, new Date().getMonth() + 1)
  return (
    <div className="grid gap-2 rounded-card bg-leaf-soft/60 p-3 ring-1 ring-leaf/20">
      <p className="text-sm text-ink">
        {region.summary}{' '}
        <a href={region.source} target="_blank" rel="noopener noreferrer" className="font-bold text-leaf-deep underline underline-offset-2">
          Source
        </a>
      </p>
      {plot.sown_on ? (
        <p className="flex items-center gap-2 text-sm font-extrabold text-leaf-deep">
          <CheckIcon size={16} strokeWidth={2.4} />
          Sown {onDay(plot.sown_on, { month: 'long', day: 'numeric', year: 'numeric' })}
        </p>
      ) : sowNow ? (
        <Button look="primary" size="lg" disabled={pending} onClick={onSow}>
          <LeafIcon size={18} />
          Sow the meadow
        </Button>
      ) : (
        <Button size="lg" disabled>
          Sowing opens in {opens ? monthName(opens) : 'its season'}
        </Button>
      )}
    </div>
  )
}

// A plot he owns, opened from its tag: what it is to become, and for a meadow the native mix of his region and when
// to sow it.
export function PlotSheet({
  land,
  onMow,
  onClose,
  onCover,
}: {
  land: Land
  onMow: () => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const client = useQueryClient()
  const restoration = useRestoration()
  const plot = restoration.data?.plots.find(({ plot_key }) => plot_key === land.key)
  const settle = (next: PlotFuture) =>
    client.setQueryData(keys.restoration, (data: typeof restoration.data) =>
      data && { ...data, plots: data.plots.map((each) => (each.plot_key === next.plot_key ? next : each)) },
    )
  const choose = useMutation({
    mutationFn: (future: LandFuture | null) => api.chooseFuture(land.key, future),
    onSuccess: (next) => {
      play('tap')
      settle(next)
    },
    onError: () => play('deny'),
  })
  const sow = useMutation({
    mutationFn: () => api.sowMeadow(land.key),
    onSuccess: (next) => {
      play('buy')
      settle(next)
    },
    onError: () => play('deny'),
  })
  const error = restoration.error ?? choose.error ?? sow.error
  const region = restoration.data?.region
  const futures = FUTURES.filter(({ key }) => key !== 'pond' || land.key === POND_LAND)
  return (
    <Sheet
      title={land.name}
      media={
        <SheetIcon>
          <LandIcon size={24} />
        </SheetIcon>
      }
      subtitle={
        <span className="text-sm font-bold text-ink-soft">
          {plot?.future ? SUBTITLE[plot.future][0] + (region ? `, ${region.name} ${SUBTITLE[plot.future][1]}` : '') : 'Open grass'}
        </span>
      }
      onClose={onClose}
      onCover={onCover}
    >
      <div className="grid gap-4">
        <ErrorText error={error} />
        {plot && (
          <section aria-label="Its future" className="grid gap-2">
            <span className={label}>Its future</span>
            <div role="radiogroup" aria-label="Its future" className={`grid gap-2 ${futures.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
              {futures.map((future) => {
                const chosen = plot.future === future.key
                return (
                  <button
                    key={future.name}
                    type="button"
                    role="radio"
                    aria-checked={chosen}
                    disabled={choose.isPending}
                    onClick={() => !chosen && choose.mutate(future.key)}
                    className={`grid content-start gap-1 rounded-card p-3 text-left transition-[background-color,box-shadow] duration-150 ease-(--ease-out) ${chosen ? 'bg-leaf-soft shadow-chip ring-2 ring-leaf-deep' : 'bg-cream shadow-chip ring-1 ring-line hover:bg-white'}`}
                  >
                    <span className="flex items-center gap-1.5 font-extrabold text-ink">
                      {chosen && <CheckIcon size={15} strokeWidth={2.6} className="text-leaf-deep" />}
                      {future.name}
                    </span>
                    <span className="text-xs text-pretty text-ink-soft">{future.blurb}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )}
        {plot?.future === 'pond' && restoration.data && (
          <section aria-label="The pond edge" className="grid gap-2">
            {region ? (
              <>
                <span className={label}>{`${region.name} pond-edge natives`}</span>
                <Mix natives={restoration.data.pond_edge} />
                <p className="text-sm text-ink-soft">The still water freezes over on hard-frost days.</p>
              </>
            ) : (
              <p className="text-sm text-ink-soft">Pond-edge natives cover gardens in the lower 48 states.</p>
            )}
          </section>
        )}
        {plot?.future === 'woodland' && restoration.data && (
          <section aria-label="The woodland edge" className="grid gap-2">
            {region ? (
              <>
                <span className={label}>{`${region.name} woodland-edge natives`}</span>
                <Shrubs shrubs={restoration.data.shrubs} />
              </>
            ) : (
              <p className="text-sm text-ink-soft">Woodland-edge natives cover gardens in the lower 48 states.</p>
            )}
          </section>
        )}
        {plot?.future === 'meadow' && restoration.data && (
          <section aria-label="The mix" className="grid gap-2">
            {region ? (
              <>
                <span className={label}>{`${region.name} native mix`}</span>
                <Mix natives={restoration.data.natives} />
                <Sowing
                  plot={plot}
                  region={region}
                  sowNow={restoration.data.sow_now}
                  onSow={() => sow.mutate()}
                  pending={sow.isPending}
                />
                {plot.sown_on && (
                  <Button size="lg" onClick={onMow}>
                    <LandIcon size={18} />
                    {land.trail.length ? 'Mow a new trail' : 'Mow a trail to a lookout bench'}
                  </Button>
                )}
              </>
            ) : (
              <p className="text-sm text-ink-soft">Native meadow mixes cover gardens in the lower 48 states.</p>
            )}
          </section>
        )}
      </div>
    </Sheet>
  )
}
