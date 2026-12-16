import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { actionFor } from '../controls'
import { api } from '../api/client'
import { keys, useWrapUp } from '../api/queries'
import type { WrapUp } from '../api/types'
import { useEased } from '../components/CoinCounter'
import { CoinIcon, FruitIcon, LeafIcon, SkyIcon, StageIcon } from '../components/icons'
import { useModalFocus } from '../components/modalFocus'
import { CloseHint } from '../components/ui'
import { play } from '../components/sound'
import { GREW_WORDS, harvestTally } from '../labels'
import { previewSeason } from '../world/season'

const SETTLE_MS = 1200
const LEAVE_MS = 200
const COUNT_MS = 700

// specs/wrap_up: the card comes up by itself when the day is due, the farm is free and this page has not handed
// today's over; it is marked seen when it was due, so asking for it again never uses up the day's showing. The day
// handed is kept rather than a flag, so a page left open overnight still sums up the next day.
export const handsItself = (wrap: WrapUp | undefined, busy: boolean, handedOn: string | null): wrap is WrapUp =>
  !!wrap?.show && !busy && handedOn !== wrap.day

export const marksSeen = (wrap: WrapUp) => wrap.show && !previewSeason()

// Waits for the farm to be free (no reward moment, coin flight, sheet or arranging), then hands the day's wrap-up to
// the reward queue once and tells the server it was seen, so it never comes back by itself the same day on any device.
// A season preview is a look, not a visit, so it shows the card without using it up. The returned call brings the
// latest tallies back on request, from Today's All done card.
export function useWrapUpCard(enabled: boolean, busy: boolean, show: (wrap: WrapUp) => void) {
  const client = useQueryClient()
  const wrap = useWrapUp(enabled).data
  const [handedOn, setHandedOn] = useState<string | null>(null)
  const { mutate } = useMutation({
    mutationFn: api.markWrapUpSeen,
    onSuccess: () => client.invalidateQueries({ queryKey: keys.wrapUp }),
  })
  const hand = useCallback(
    (wrap: WrapUp) => {
      setHandedOn(wrap.day)
      show(wrap)
      if (marksSeen(wrap)) mutate()
    },
    [show, mutate],
  )
  useEffect(() => {
    if (!handsItself(wrap, busy, handedOn)) return
    const timer = setTimeout(() => hand(wrap), SETTLE_MS)
    return () => clearTimeout(timer)
  }, [handedOn, busy, wrap, hand])
  return wrap && (() => hand(wrap))
}

function Tally({ value, label, delay, icon }: { value: number; label: string; delay: number; icon?: ReactNode }) {
  const [target, setTarget] = useState(0)
  useEffect(() => {
    const timer = setTimeout(() => setTarget(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  const shown = Math.round(useEased(target, COUNT_MS))
  return (
    <span className="grid justify-items-center gap-0.5 rounded-card bg-cream/80 px-2 py-2.5 ring-1 ring-line">
      <span className="tabular flex items-center gap-1 font-display text-2xl leading-none font-semibold">
        {icon}
        {shown}
      </span>
      <span className="text-[0.6875rem] font-extrabold tracking-wide text-ink-soft uppercase">{label}</span>
    </span>
  )
}

const weekday = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { weekday: 'long' })

const RISE = 'animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-[fade-in_200ms_ease_both]'
const after = (ms: number) => ({ animationDelay: `${ms}ms` })

export function WrapUpCard({ wrap, onDone }: { wrap: WrapUp; onDone: () => void }) {
  const title = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(onDone, LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving, onDone])
  useModalFocus(dialog)
  useEffect(() => {
    const key = (event: KeyboardEvent) => (event.key === 'Escape' || actionFor(event) === 'back') && setLeaving(true)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const close = () => {
    play('close')
    setLeaving(true)
  }
  const { answered, coins_earned, xp_earned, grew, picked, tomorrow } = wrap
  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal
      tabIndex={-1}
      aria-labelledby={title}
      className={
        'fixed inset-0 z-50 grid place-items-center bg-[radial-gradient(ellipse_at_50%_60%,rgb(29_21_17/0.18),rgb(29_21_17/0.42))] ' +
        'p-4 outline-none transition-opacity duration-300 ease-(--ease-out) starting:opacity-0 ' +
        (leaving ? 'opacity-0 duration-200' : '')
      }
      onClick={close}
    >
      <div
        className={
          'w-full max-w-[24rem] transition-[opacity,transform] duration-500 ease-(--ease-spring) starting:translate-y-3 ' +
          'starting:scale-[0.96] starting:opacity-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100 ' +
          (leaving ? 'scale-[0.98] opacity-0 duration-200 ease-(--ease-out)' : '')
        }
      >
        <button type="button" className="glass pressable grid w-full gap-4 rounded-panel bg-paper/94! p-5 text-left text-ink">
          <span className="flex items-center gap-3">
            <span
              aria-hidden
              className="grid size-12 shrink-0 animate-pop place-items-center rounded-full bg-leaf-soft text-leaf-deep ring-4 ring-leaf/10 [animation-delay:140ms] motion-reduce:animate-none"
            >
              <LeafIcon size={28} />
            </span>
            <span className="grid">
              <span className="text-[0.6875rem] font-extrabold tracking-wide text-leaf-deep uppercase">
                {weekday(wrap.day)}
              </span>
              <span id={title} className="font-display text-[1.375rem] leading-tight font-semibold">
                {answered ? 'A good day in the garden' : 'A quiet day in the garden'}
              </span>
            </span>
          </span>

          {answered > 0 && (
            <span style={after(120)} className={`grid grid-cols-3 gap-2 ${RISE}`}>
              <Tally value={answered} label={answered === 1 ? 'Quest' : 'Quests'} delay={260} />
              <Tally value={coins_earned} label="Coins" delay={340} icon={<CoinIcon size={22} />} />
              <Tally value={xp_earned} label="Experience" delay={420} />
            </span>
          )}

          {grew.length > 0 && (
            <span style={after(200)} className={`grid gap-1.5 rounded-card bg-leaf-soft p-3 ${RISE}`}>
              <span className="text-[0.6875rem] font-extrabold tracking-wide text-leaf-deep uppercase">Grew today</span>
              {grew.map(({ plant_id, name, stage }) => (
                <span key={plant_id} className="flex items-center gap-2 text-[0.9375rem]">
                  <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-cream text-leaf-deep">
                    <StageIcon stage={stage} size={18} />
                  </span>
                  <span>
                    <span className="font-bold">{name}</span> {GREW_WORDS[stage].toLowerCase()}
                  </span>
                </span>
              ))}
            </span>
          )}

          {picked.length > 0 && (
            <span style={after(240)} className={`grid gap-1.5 rounded-card bg-cream/80 p-3 ring-1 ring-line ${RISE}`}>
              <span className="flex items-center gap-1.5 text-[0.6875rem] font-extrabold tracking-wide text-berry uppercase">
                <FruitIcon size={14} />
                Harvested this season
              </span>
              <span className="flex flex-wrap gap-x-3 gap-y-1 text-[0.9375rem]">
                {picked.map(({ plant_id, name, count, picked: amount }) => (
                  <span key={plant_id}>
                    <span className="font-bold">{name}</span>{' '}
                    <span className="tabular text-ink-soft">{harvestTally(count, amount)}</span>
                  </span>
                ))}
              </span>
            </span>
          )}

          {tomorrow && (
            <span
            style={after(answered ? 280 : 120)}
            className={`flex items-center gap-2 text-sm font-bold text-ink-soft ${RISE}`}
          >
              <SkyIcon size={18} />
              {tomorrow}
            </span>
          )}

          <CloseHint />
        </button>
      </div>
    </div>,
    document.body,
  )
}
