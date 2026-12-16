import { useEffect, useState } from 'react'
import type { Sketch } from '../api/types'
import { ACT_LABELS, type SketchAct, sketchesOf } from '../world/sketches'

const capital = (words: string) => words[0].toUpperCase() + words.slice(1)

// "7:12 AM, 41 °F, a rainy day", from what was stored for that hour and day.
export function conditions({ seen_at, temp_f, precip_in }: Sketch, timezone: string) {
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: timezone }).format(new Date(seen_at))
  const temp = temp_f === null ? [] : [`${Math.round(temp_f)} °F`]
  const rain = precip_in === null ? [] : [precip_in >= 0.01 ? 'a rainy day' : 'a dry day']
  return [time, ...temp, ...rain].join(', ')
}

export function usePlates(key: string, acts: SketchAct[]) {
  const [plates, setPlates] = useState<Partial<Record<SketchAct, string>>>({})
  const wanted = acts.join()
  useEffect(() => {
    let gone = false
    void import('../world/portraits').then(async ({ sketchPlate }) => {
      for (const { act } of sketchesOf(key)) {
        if (!wanted.split(',').includes(act)) continue
        const plate = await sketchPlate(key, act)
        if (gone) return
        if (plate) setPlates((made) => ({ ...made, [act]: plate }))
      }
    })
    return () => {
      gone = true
    }
  }, [key, wanted])
  return plates
}

// A visitor's page of sketches: each act he has watched it do as a pencil plate with what it is, where that is
// recorded, and when and in what weather he saw it; the acts still to see as faint outlines.
export function SketchStrip({
  visitorKey,
  sketches,
  timezone,
  outline,
}: {
  visitorKey: string
  sketches: Sketch[]
  timezone: string
  outline?: string
}) {
  const kept = new Map(sketches.map((sketch) => [sketch.act, sketch]))
  const entries = sketchesOf(visitorKey)
  const plates = usePlates(visitorKey, entries.filter(({ act }) => kept.has(act)).map(({ act }) => act))
  const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: timezone })
  return (
    <ul aria-label="Sketches" className="-mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto overscroll-x-contain px-1 pb-1">
      {entries.map(({ act, caption, source, hint }) => {
        const sketch = kept.get(act)
        return (
          <li key={act} className="grid w-40 shrink-0 snap-start content-start gap-1.5 rounded-[0.9rem] bg-[#f7f1e4] p-2 ring-1 ring-line">
            <div className="grid aspect-square place-items-center overflow-hidden rounded-[0.6rem] bg-[#fbf7ee]">
              {sketch
                ? plates[act] && (
                    <img src={plates[act]} alt="" className="size-full object-contain transition-opacity duration-300 starting:opacity-0" />
                  )
                : outline && <img src={outline} alt="" className="size-full object-contain opacity-[0.12] brightness-0" />}
            </div>
            <p className="font-display text-[0.9375rem] leading-tight font-semibold">{capital(ACT_LABELS[act])}</p>
            {sketch ? (
              <>
                <p className="text-xs text-pretty text-ink-soft">
                  {caption}{' '}
                  <a
                    href={source}
                    target="_blank"
                    rel="noreferrer"
                    className="font-extrabold whitespace-nowrap text-leaf-deep underline decoration-leaf/40 underline-offset-2"
                  >
                    Source
                  </a>
                </p>
                <p className="text-xs font-extrabold text-leaf-deep">
                  {day.format(new Date(sketch.seen_at))}, {conditions(sketch, timezone)}
                </p>
              </>
            ) : (
              <p className="text-xs text-pretty text-ink-soft">
                <span className="font-extrabold">Not yet seen</span>
                {hint && `. ${hint}.`}
              </p>
            )}
          </li>
        )
      })}
    </ul>
  )
}
