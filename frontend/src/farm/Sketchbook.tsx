import { Dialog } from '@base-ui/react/dialog'
import { type ReactNode, useEffect, useState } from 'react'
import { useSketches } from '../api/queries'
import type { Sketch } from '../api/types'
import { ChevronIcon, CloseIcon } from '../components/icons'
import { play } from '../components/sound'
import { ErrorText, useWide } from '../components/ui'
import { useBackKey } from '../controls'
import { ACT_LABELS, sketchesOf } from '../world/sketches'
import { VISITORS } from '../world/visitors'
import { conditions, usePlates } from './Sketches'
import { usePlates as usePortraits } from './usePlates'
import { GUTTERS, TURNS, type Turn } from './YearBook'

const nameOf = new Map(VISITORS.map(({ key, name }) => [key, name]))
const capital = (words: string) => words[0].toUpperCase() + words.slice(1)
const label = 'text-[0.6875rem] leading-none font-extrabold tracking-wide text-ink-soft uppercase'

// Each visitor he has sketched with its sketches, in the order he first sketched them, so the book fills as he watched.
export function bookOf(sketches: Sketch[]) {
  const sorted = [...sketches].sort((a, b) => a.seen_at.localeCompare(b.seen_at))
  const visitors = [...new Set(sorted.map(({ visitor_key }) => visitor_key))]
  return visitors.map((key) => ({ key, sketches: sorted.filter(({ visitor_key }) => visitor_key === key) }))
}

function Page({ side, number, turn, children }: { side: 0 | 1; number: number; turn?: Turn; children: ReactNode }) {
  const gutter = useWide() ? GUTTERS[side] : ''
  return (
    <section
      className={`flex flex-col gap-3 bg-[#fbf7ee] px-5 pt-5 pb-3 lg:min-h-[26rem] ${gutter} ${turn ? TURNS[turn] : ''}`}
    >
      <div className="grid flex-1 content-start gap-3">{children}</div>
      <span aria-hidden className="tabular text-center text-[0.6875rem] font-bold text-ink-soft">
        {number}
      </span>
    </section>
  )
}

// A visitor's spread: the left page its drawings, each act he has watched it do as a pencil plate and those still to see
// as faint outlines; the right page his notes, what each act is with its source and when and in what weather he saw it.
function Spread({
  visitorKey,
  sketches,
  timezone,
  outline,
  at,
  turn,
}: {
  visitorKey: string
  sketches: Sketch[]
  timezone: string
  outline?: string
  at: number
  turn?: Turn
}) {
  const kept = new Map(sketches.map((sketch) => [sketch.act, sketch]))
  const entries = sketchesOf(visitorKey)
  const plates = usePlates(visitorKey, entries.filter(({ act }) => kept.has(act)).map(({ act }) => act))
  const day = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: timezone })
  return (
    <>
      <Page side={0} number={at * 2 + 1} turn={turn}>
        <header className="grid gap-1">
          <h3 className="font-display text-[1.5rem] leading-tight font-semibold text-wood">{nameOf.get(visitorKey)}</h3>
          <p className="tabular text-sm font-bold text-ink-soft">
            {kept.size} of {entries.length} sketched, first on {day.format(new Date(sketches[0].seen_at))}
          </p>
        </header>
        <ul aria-label="Drawings" className="grid grid-cols-2 gap-x-3 gap-y-2">
          {entries.map(({ act }) => (
            <li key={act} className="grid gap-1">
              <div className="grid aspect-square place-items-center overflow-hidden rounded-[0.5rem] bg-[#f7f1e4] ring-1 ring-line/70">
                {kept.has(act)
                  ? plates[act] && (
                      <img
                        src={plates[act]}
                        alt=""
                        className="size-full animate-[pencil-in_900ms_var(--ease-out)_both] object-contain motion-reduce:animate-none"
                      />
                    )
                  : outline && <img src={outline} alt="" className="size-full object-contain opacity-[0.12] brightness-0" />}
              </div>
              <span className={`font-display text-sm italic ${kept.has(act) ? 'text-ink' : 'text-ink-soft/70'}`}>
                {capital(ACT_LABELS[act])}
              </span>
            </li>
          ))}
        </ul>
      </Page>
      <Page side={1} number={at * 2 + 2} turn={turn}>
        <h4 className={label}>Field notes</h4>
        <ul aria-label="Field notes" className="grid gap-3">
          {entries.map(({ act, caption, source, hint }) => {
            const sketch = kept.get(act)
            return (
              <li key={act} className="grid gap-1 border-t border-line/70 pt-2.5 first:border-t-0 first:pt-0">
                <span className="font-display text-[1.0625rem] leading-tight font-semibold">{capital(ACT_LABELS[act])}</span>
                {sketch ? (
                  <>
                    <p className="text-sm text-pretty text-ink-soft">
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
                    <p className="text-sm font-extrabold text-leaf-deep">
                      {day.format(new Date(sketch.seen_at))}, {conditions(sketch, timezone)}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-pretty text-ink-soft">
                    <span className="font-extrabold">Not yet seen</span>
                    {hint && `. ${hint}.`}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      </Page>
    </>
  )
}

function Empty() {
  return (
    <>
      <Page side={0} number={1}>
        <div className="grid h-full content-center justify-items-center gap-2 py-8 text-center">
          <span className={label}>Field sketchbook</span>
          <span className="font-display text-[1.75rem] leading-tight font-semibold text-wood">Nothing drawn yet</span>
          <span aria-hidden className="h-px w-16 bg-line" />
        </div>
      </Page>
      <Page side={1} number={2}>
        <p className="pt-8 text-sm text-pretty text-ink-soft">
          Right-click or long-press a visitor on the farm and choose Watch. Each thing you see it do is drawn here, with
          the hour and the weather you saw it in.
        </p>
      </Page>
    </>
  )
}

const turner =
  'pressable grid size-11 place-items-center rounded-full bg-cream text-ink shadow-chip ring-1 ring-line ' +
  'disabled:bg-cream/15 disabled:text-cream/40 disabled:shadow-none disabled:ring-cream/20'

// The field sketchbook from the window seat, opened over the room: a spread for each visitor he has sketched.
export function Sketchbook({ timezone, onClose }: { timezone: string; onClose: () => void }) {
  const sketches = useSketches()
  const book = bookOf(sketches.data ?? [])
  const outlines = usePortraits()
  const wide = useWide()
  const [open, setOpen] = useState(true)
  const close = () => {
    play('close')
    setOpen(false)
  }
  useBackKey(open, close)
  const [at, setAt] = useState(0)
  const [turn, setTurn] = useState<Turn>()
  const shown = book[Math.min(at, book.length - 1)]
  const go = (to: Turn) => {
    const next = at + (to === 'next' ? 1 : -1)
    if (next < 0 || next >= book.length) return
    setTurn(to)
    setAt(next)
  }
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go('next')
      if (event.key === 'ArrowLeft') go('back')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
      onOpenChangeComplete={(next) => {
        if (!next) onClose()
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-[#1d1511]/85 backdrop-blur-[2px] transition-opacity duration-300 ease-(--ease-out) data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-200" />
        <Dialog.Popup
          className={
            'fixed inset-0 z-50 grid items-start justify-items-center overflow-y-auto px-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-6 outline-none lg:items-center lg:p-6 ' +
            'transition-[opacity,transform] duration-300 ease-(--ease-out) data-starting-style:translate-y-3 ' +
            'data-starting-style:scale-[0.97] data-starting-style:opacity-0 data-ending-style:scale-[0.98] ' +
            'data-ending-style:opacity-0 data-ending-style:duration-200 motion-reduce:data-starting-style:translate-y-0 ' +
            'motion-reduce:data-starting-style:scale-100'
          }
        >
          <div className="grid w-full max-w-[56rem] gap-3">
            <header className="flex items-center gap-3 px-1 text-cream">
              <Dialog.Title className="min-w-0 flex-1 font-display text-[1.375rem] leading-tight font-semibold">Sketchbook</Dialog.Title>
              {book.length > 1 && (
                <nav aria-label="Pages" className="flex items-center gap-2">
                  <button type="button" aria-label="Turn back" className={turner} disabled={at === 0} onClick={() => go('back')}>
                    <ChevronIcon size={20} className="rotate-180" />
                  </button>
                  <span className="tabular min-w-[3.25rem] text-center text-sm font-bold text-cream/85">
                    {at + 1} of {book.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Turn the page"
                    className={turner}
                    disabled={at >= book.length - 1}
                    onClick={() => go('next')}
                  >
                    <ChevronIcon size={20} />
                  </button>
                </nav>
              )}
              <Dialog.Close
                aria-label="Close"
                className="pressable grid size-11 shrink-0 place-items-center rounded-full bg-cream/15 text-cream ring-1 ring-cream/25"
              >
                <CloseIcon size={20} />
              </Dialog.Close>
            </header>
            <div className="rounded-[1.1rem] bg-[#a9835a] p-2 shadow-[0_24px_60px_rgb(30_22_18/0.35)] lg:p-2.5">
              <div
                role="group"
                aria-label={shown ? nameOf.get(shown.key) : 'Field sketchbook'}
                className={
                  'relative grid overflow-hidden rounded-[0.7rem] [perspective:1600px] ' +
                  (wide ? 'grid-cols-2 divide-x divide-line/60' : 'divide-y divide-line/60')
                }
              >
                {sketches.isError && <ErrorText error={sketches.error} />}
                {sketches.isSuccess && !shown && <Empty />}
                {shown && (
                  <Spread
                    key={shown.key}
                    visitorKey={shown.key}
                    sketches={shown.sketches}
                    timezone={timezone}
                    outline={outlines?.get(shown.key)}
                    at={at}
                    turn={turn}
                  />
                )}
                {wide && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-3 left-1/2 w-3 -translate-x-1/2 bg-[radial-gradient(circle_at_50%_50%,#6f6a62_0_2.5px,transparent_3px)] bg-size-[12px_16px]"
                  />
                )}
              </div>
            </div>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
