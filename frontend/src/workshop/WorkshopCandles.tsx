import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys, useCandles, useFarm } from '../api/queries'
import type { Candle } from '../api/types'
import { DecorationIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { dayWords } from '../garden/Journal'

const heading =
  'flex items-center gap-3 text-xs font-extrabold tracking-wide text-ink-soft uppercase after:h-px after:flex-1 after:bg-line'
const row = 'flex min-h-[4.5rem] items-center gap-3 rounded-card bg-cream p-2 pr-3 shadow-chip ring-1 ring-line'
const ounces = (oz: number) => `${oz.toFixed(1)} oz`

function Poured({ candle, placed, onSetOut, busy }: { candle: Candle; placed: boolean; onSetOut: () => void; busy: boolean }) {
  return (
    <li className={row}>
      <span className="grid size-14 shrink-0 place-items-center rounded-[0.6rem] bg-radial-[at_50%_40%] from-white to-floor ring-1 ring-line">
        <DecorationIcon item="beeswax_candles" size={36} />
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
        <span className="font-bold">Beeswax candles</span>
        <span className="text-xs font-bold text-ink-soft">Poured {dayWords(candle.poured_on)}</span>
      </span>
      {!candle.ready ? (
        <span className="shrink-0 text-sm font-extrabold text-ink-soft">Curing, ready tomorrow</span>
      ) : candle.decoration_id === null ? (
        <Button look="primary" size="sm" className="shrink-0" disabled={busy} onClick={onSetOut}>
          Set out
        </Button>
      ) : (
        <span className="shrink-0 text-sm font-extrabold text-ink-soft">{placed ? 'On the farm' : 'In the shed to place'}</span>
      )}
    </li>
  )
}

// The candle moulds on the bench: the wax the hive's collected honey gave, a Pour while there is enough for one, and
// each poured candle curing a day before it goes to the shed to place on the farm, where it lights at dusk.
export function WorkshopCandles() {
  const client = useQueryClient()
  const candles = useCandles()
  const farm = useFarm()
  const settle = () => Promise.all([client.invalidateQueries({ queryKey: keys.candles }), client.invalidateQueries({ queryKey: keys.farm })])
  const pour = useMutation({
    mutationFn: api.pourCandle,
    onSuccess: () => {
      play('drop')
      return settle()
    },
    onError: () => play('deny'),
  })
  const setOut = useMutation({
    mutationFn: api.setOutCandle,
    onSuccess: () => {
      play('place')
      return settle()
    },
    onError: () => play('deny'),
  })
  if (!candles.isSuccess) return candles.isError ? <ErrorText error={candles.error} /> : null
  const { jars, wax_oz, candle_oz, wax_per_pound, source } = candles.data
  const placed = new Set(farm.data?.decorations.filter(({ x }) => x !== null).map(({ id }) => id))
  return (
    <section aria-label="Candles" className="grid gap-2">
      <h3 className={heading}>Candles</h3>
      <div className={row}>
        <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
          <span className="font-bold">Beeswax {ounces(wax_oz)}</span>
          <span className="text-xs font-bold text-pretty text-ink-soft">
            {jars
              ? `From ${jars} ${jars === 1 ? 'jar' : 'jars'} of honey collected. A candle takes ${candle_oz} oz.`
              : 'Collect honey from the hive and its wax comes here.'}
          </span>
        </span>
        <Button look="primary" size="sm" className="shrink-0" disabled={wax_oz < candle_oz || pour.isPending} onClick={() => pour.mutate()}>
          Pour
        </Button>
      </div>
      {pour.isError && <ErrorText error={pour.error} />}
      {setOut.isError && <ErrorText error={setOut.error} />}
      {!!candles.data.candles.length && (
        <ul className="grid gap-2">
          {candles.data.candles.map((candle) => (
            <Poured
              key={candle.id}
              candle={candle}
              placed={candle.decoration_id !== null && placed.has(candle.decoration_id)}
              busy={setOut.isPending}
              onSetOut={() => setOut.mutate(candle.id)}
            />
          ))}
        </ul>
      )}
      <p className="text-xs text-pretty text-ink-soft">
        A hive gives about 1 to 2 lb of wax for every 100 lb of honey, and a poured candle cures for at least a day; the farm
        takes {wax_per_pound * 100} lb, counting each jar as a pound.{' '}
        <a className="font-bold underline" href={source} target="_blank" rel="noreferrer">
          USU Extension
        </a>
      </p>
    </section>
  )
}
