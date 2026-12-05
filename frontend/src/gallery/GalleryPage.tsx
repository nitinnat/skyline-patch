import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { STAGE_LABELS } from '../labels'
import { type Condition, NoWebGL, setWind } from '../world'
import { type Entry, galleryEntries } from './entries'

const STAGES = ['seedling', 'growing', 'blooming', 'dormant'] as const
const ACTIONS: Record<Entry['kind'], string[]> = { plant: ['Pop in', 'Splash'], pots: ['Pop markers', 'Splash'], hero: [] }
const TIMES: Record<string, string> = {
  day: '2026-06-21T18:00:00Z',
  evening: '2026-06-22T02:40:00Z',
  night: '2026-06-22T06:00:00Z',
}

const CONDITIONS: Condition[] = ['clear', 'partly_cloudy', 'cloudy', 'fog', 'drizzle', 'rain', 'heavy_rain', 'snow', 'storm']

function Card({ entry, when, tall, weather, onFail }: { entry: Entry; when: Date; tall: boolean; weather: Condition; onFail: () => void }) {
  const holder = useRef<HTMLDivElement>(null)
  const actions = useRef<Record<string, () => void>>({})
  const [near, setNear] = useState(false)

  useEffect(() => {
    const target = holder.current
    if (!target) return
    const observer = new IntersectionObserver(([seen]) => setNear(seen.isIntersecting), { rootMargin: '300px 0px' })
    observer.observe(target)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!near) return
    let stop: (() => void) | undefined
    let gone = false
    // A fresh canvas for every mount: the last one's context was forced lost when its stage was disposed.
    const canvas = document.createElement('canvas')
    canvas.className = 'absolute inset-0 size-full'
    holder.current?.prepend(canvas)
    import('./galleryScene')
      .then(({ mountCard }) => (gone ? undefined : mountCard(canvas, entry, when, weather)))
      .then(
        (card) => {
          if (gone) return card?.stop()
          stop = card?.stop
          actions.current = card?.actions ?? {}
          requestAnimationFrame(() => requestAnimationFrame(() => (canvas.dataset.drawn = 'yes')))
        },
        (error: unknown) => {
          if (!(error instanceof NoWebGL)) console.error('[gallery] a card could not start', error)
          onFail()
        },
      )
    return () => {
      gone = true
      stop?.()
      actions.current = {}
      canvas.remove()
    }
  }, [near, entry, when, weather, onFail])

  return (
    <section className="@container overflow-hidden rounded-lg border-2 border-wood/30 bg-white/60">
      <div className="flex flex-wrap items-center gap-2 px-3 pt-2">
        <h2 className="mr-auto font-semibold">
          {entry.title} <span className="text-xs font-normal text-wood">{entry.detail}</span>
        </h2>
        {ACTIONS[entry.kind].map((label) => (
          <button key={label} type="button" className="min-h-8 rounded-md border-2 border-wood/40 px-2 text-xs" onClick={() => actions.current[label]?.()}>
            {label}
          </button>
        ))}
      </div>
      <div ref={holder} className={`relative ${tall ? 'h-[520px]' : entry.kind === 'plant' ? 'h-90 @min-[560px]:h-64' : 'h-72'}`}>
        {entry.kind === 'plant' && (
          <ol className="pointer-events-none absolute inset-0 grid grid-cols-2 grid-rows-2 text-xs text-wood @min-[560px]:grid-cols-4 @min-[560px]:grid-rows-1">
            {STAGES.map((stage) => (
              <li key={stage} className="flex items-end justify-center pb-1 text-center">
                <span className="rounded-full bg-paper/80 px-2">{STAGE_LABELS[stage]}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}

export default function GalleryPage() {
  const [params, setParams] = useSearchParams()
  const weather = CONDITIONS.find((condition) => condition === params.get('weather')) ?? 'clear'
  const only = params.get('only')
  const [entries] = useState(() => galleryEntries(only?.split(',')))
  const [when] = useState(() => new Date(TIMES[params.get('time') ?? 'day'] ?? TIMES.day))
  const [failed, setFailed] = useState(false)
  const wind = params.get('wind')
  useEffect(() => setWind(wind === null ? undefined : Number(wind)), [wind])
  const [onFail] = useState(() => () => setFailed(true))

  return (
    <div className="min-h-dvh bg-paper px-4 py-4">
      <h1 className="text-xl font-semibold">Plant gallery</h1>
      <p className="mt-1 text-sm text-wood">
        Every bespoke plant model and every growth form, in all four stages. Drag a picture sideways to turn it.
      </p>
      <label className="mt-3 flex items-center gap-2 text-sm">
        Weather
        <select
          className="min-h-9 rounded-md border-2 border-wood/40 bg-white px-2"
          value={weather}
          onChange={(event) => {
            const next = new URLSearchParams(params)
            next.set('weather', event.target.value)
            setParams(next)
          }}
        >
          {CONDITIONS.map((condition) => (
            <option key={condition} value={condition}>
              {condition.replace('_', ' ')}
            </option>
          ))}
        </select>
      </label>
      {failed ? (
        <p role="alert" className="mt-4">
          This device cannot show the 3D view.
        </p>
      ) : (
        <div className="mt-4 grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {entries.map((entry) => (
            <Card key={entry.id} entry={entry} when={when} tall={params.has('tall')} weather={weather} onFail={onFail} />
          ))}
        </div>
      )}
    </div>
  )
}
