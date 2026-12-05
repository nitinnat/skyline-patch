import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CatalogueItem, Progress } from '../api/types'
import { useEased } from '../components/CoinCounter'
import { DecorationIcon } from '../components/icons'
import { Sheet } from '../components/Sheet'
import { Button, CloseHint } from '../components/ui'
import { PETALS } from '../world/palette'
import { PostcardsLink } from './Postcards'

const FILL_MS = 900
const SHOWN_MS = 5000
const LEAVE_MS = 200

export const progressValue = ({ level, level_xp, next_level_xp }: Progress) => level + level_xp / next_level_xp

export function levelRing(value: number) {
  const level = Math.floor(value)
  return { level, fraction: value - level }
}

export const toGo = ({ level_xp, next_level_xp }: Progress) => next_level_xp - level_xp

function Ring({ fraction, size, stroke }: { fraction: number; size: number; stroke: number }) {
  const r = (size - stroke) / 2
  return (
    <svg aria-hidden viewBox={`0 0 ${size} ${size}`} className="absolute inset-0 size-full -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeOpacity={0.1} strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        className="stroke-leaf"
        strokeWidth={stroke}
        strokeLinecap="round"
        pathLength={1}
        strokeDasharray={`${fraction} 1`}
        opacity={fraction > 0.004 ? 1 : 0}
      />
    </svg>
  )
}

export function LevelBadge({
  progress,
  celebrating = false,
  onOpen,
}: {
  progress: Progress
  celebrating?: boolean
  onOpen: () => void
}) {
  const { level, fraction } = levelRing(useEased(progressValue(progress), FILL_MS))
  const [first] = useState(level)
  return (
    <button
      type="button"
      data-level
      aria-label={`Level ${progress.level}, ${toGo(progress)} experience to level ${progress.level + 1}`}
      className="glass pressable relative grid size-11 shrink-0 place-items-center rounded-full text-ink"
      onClick={onOpen}
    >
      {celebrating && (
        <span
          aria-hidden
          data-pulse
          className="absolute inset-0 animate-[ring-pulse_1400ms_var(--ease-out)_3] rounded-full ring-3 ring-coin motion-reduce:hidden"
        />
      )}
      <Ring fraction={fraction} size={44} stroke={3.5} />
      <span
        key={level}
        aria-hidden
        className={
          'tabular font-display text-[1.1875rem] leading-none font-bold ' +
          (level > first ? 'animate-pop motion-reduce:animate-none' : '')
        }
      >
        {level}
      </span>
    </button>
  )
}

const MEDALLIONS = { sm: 'size-9 text-base', md: 'size-11 text-xl', lg: 'size-14 text-2xl', xl: 'size-20 text-4xl' }

function Medallion({ level, size }: { level: number; size: keyof typeof MEDALLIONS }) {
  return (
    <span
      aria-hidden
      className={
        'tabular grid shrink-0 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#7fbf72,#3d7a4c_60%,#2b5c38)] ' +
        'font-display font-bold text-cream shadow-[0_0_0_3px_var(--color-coin-soft),0_0_0_4.5px_var(--color-coin),0_6px_14px_rgb(43_92_56/0.35)] ' +
        MEDALLIONS[size]
      }
    >
      {level}
    </span>
  )
}

function ItemFace({ item }: { item: CatalogueItem }) {
  return (
    <>
      <span className="grid size-8 place-items-center rounded-full bg-radial-[at_50%_40%] from-white to-floor">
        <DecorationIcon item={item.key} size={24} />
      </span>
      <span className="font-display text-base font-semibold">{item.name}</span>
    </>
  )
}

function ItemChips({ items, onItem }: { items: CatalogueItem[]; onItem: (key: string) => void }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item) => (
        <li key={item.key}>
          <button
            type="button"
            aria-label={`See ${item.name} in the shop`}
            className="pressable flex min-h-11 items-center gap-2 rounded-full bg-cream py-1 pr-3.5 pl-1 shadow-chip ring-1 ring-leaf/15 hover:bg-white"
            onClick={() => onItem(item.key)}
          >
            <ItemFace item={item} />
          </button>
        </li>
      ))}
    </ul>
  )
}

const LATER_LEVELS = 3

export function LevelSheet({
  progress,
  catalogue,
  onItem,
  onPostcards,
  onClose,
}: {
  progress: Progress
  catalogue: CatalogueItem[]
  onItem: (key: string) => void
  onPostcards: () => void
  onClose: () => void
}) {
  const { level, level_xp, next_level_xp } = progress
  const ahead = new Map<number, CatalogueItem[]>()
  for (const item of [...catalogue].sort((a, b) => a.level - b.level))
    if (item.level > level) ahead.set(item.level, [...(ahead.get(item.level) ?? []), item])
  const next = ahead.get(level + 1) ?? []
  const later = [...ahead].filter(([at]) => at > level + 1).slice(0, LATER_LEVELS)
  return (
    <Sheet
      title={`Level ${level}`}
      media={<Medallion level={level} size="lg" />}
      subtitle={<p className="text-sm font-bold text-ink-soft">{`${toGo(progress)} experience to level ${level + 1}`}</p>}
      onClose={onClose}
    >
      <div className="grid gap-2 rounded-card bg-cream p-4 shadow-card ring-1 ring-line">
        <p className="flex items-baseline justify-between text-sm font-extrabold">
          Toward level {level + 1}
          <span className="tabular text-ink-soft">
            {level_xp} / {next_level_xp}
          </span>
        </p>
        <div className="h-2.5 overflow-hidden rounded-full bg-ink/[0.08]">
          <div
            className="h-full origin-left rounded-full bg-leaf transition-transform duration-500 ease-(--ease-out)"
            style={{ transform: `scaleX(${level_xp / next_level_xp})` }}
          />
        </div>
        <p className="text-sm text-ink-soft">Every quest you answer adds its coins as experience.</p>
      </div>
      <section aria-label={`New in the shop at level ${level + 1}`} className="grid gap-2.5 rounded-card bg-leaf-soft p-4">
        <p className="text-xs font-extrabold tracking-wide text-leaf-deep uppercase">Level {level + 1} brings</p>
        {next.length ? (
          <ItemChips items={next} onItem={onItem} />
        ) : (
          <p className="font-display text-lg font-semibold">More coming</p>
        )}
      </section>
      {later.length > 0 && (
        <section aria-label="Further along" className="grid gap-3 rounded-card bg-cream p-4 ring-1 ring-line">
          <p className="text-xs font-extrabold tracking-wide text-ink-soft uppercase">Further along</p>
          {later.map(([at, items]) => (
            <div key={at} className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
              <span className="pt-1">
                <Medallion level={at} size="sm" />
              </span>
              <div className="grid gap-1.5">
                <p className="text-sm font-extrabold">Level {at}</p>
                <ItemChips items={items} onItem={onItem} />
              </div>
            </div>
          ))}
        </section>
      )}
      <PostcardsLink onOpen={onPostcards} />
    </Sheet>
  )
}

const hex = (color: number) => `#${color.toString(16).padStart(6, '0')}`
const CONFETTI = [...PETALS.map(hex), 'var(--color-coin)', 'var(--color-leaf)', 'var(--color-rest)']
const BURST = 26
const PIECES = Array.from({ length: BURST }, (_, i) => {
  const angle = (i / BURST) * Math.PI * 2 + ((i * 7) % 5) * 0.09
  const reach = 92 + ((i * 37) % 76)
  const x = Math.round(Math.cos(angle) * reach)
  const y = Math.round(Math.sin(angle) * reach * 0.75 - 36)
  const fall = 70 + ((i * 23) % 64)
  const spin = (i % 2 ? 1 : -1) * (180 + ((i * 53) % 200))
  return {
    petal: i % 3 !== 2,
    color: CONFETTI[i % CONFETTI.length],
    frames: [
      { opacity: 0, transform: 'translate(0, 0) rotate(0deg) scale(0.5)', easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
      {
        opacity: 1,
        transform: `translate(${x}px, ${y}px) rotate(${spin * 0.5}deg) scale(1)`,
        offset: 0.36,
        easing: 'cubic-bezier(0.45, 0, 0.55, 1)',
      },
      { opacity: 0, transform: `translate(${Math.round(x * 1.1)}px, ${y + fall}px) rotate(${spin}deg) scale(0.85)` },
    ],
    timing: { duration: 1500 + ((i * 41) % 450), delay: 140 + ((i * 29) % 80), fill: 'both' as const },
  }
})

// Petals and confetti in the world's colours burst from the medallion as it pops, then drift down.
function Confetti() {
  const burst = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const flights = [...(burst.current?.children ?? [])].map((piece, i) => piece.animate(PIECES[i].frames, PIECES[i].timing))
    return () => flights.forEach((flight) => flight.cancel())
  }, [])
  return (
    <span ref={burst} aria-hidden data-confetti className="pointer-events-none absolute top-1/2 left-1/2 motion-reduce:hidden">
      {PIECES.map(({ petal, color }, i) => (
        <span
          key={i}
          className={
            'absolute opacity-0 ' +
            (petal ? '-mt-1.5 -ml-1 h-3 w-2 rounded-[70%_0_70%_0]' : '-mt-1 -ml-0.75 h-2.5 w-1.5 rounded-[1px]')
          }
          style={{ background: color }}
        />
      ))}
    </span>
  )
}

// A celebration over the farm that leaves by itself after a few seconds, or at a tap or Escape.
export function CelebrationCard({
  eyebrow,
  title,
  badge,
  onDone,
  children,
}: {
  eyebrow: string
  title: string
  badge: ReactNode
  onDone: () => void
  children: ReactNode
}) {
  const heading = useId()
  const dialog = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    dialog.current?.focus()
    const key = (event: KeyboardEvent) => event.key === 'Escape' && setLeaving(true)
    window.addEventListener('keydown', key)
    const timer = setTimeout(() => setLeaving(true), SHOWN_MS - LEAVE_MS)
    return () => {
      window.removeEventListener('keydown', key)
      clearTimeout(timer)
    }
  }, [])
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(onDone, LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving, onDone])
  return createPortal(
    <div
      ref={dialog}
      role="dialog"
      aria-modal
      tabIndex={-1}
      aria-labelledby={heading}
      className={
        'fixed inset-0 z-50 grid place-items-center bg-[radial-gradient(ellipse_at_50%_50%,rgb(29_21_17/0.16),rgb(29_21_17/0.42))] ' +
        'p-4 outline-none transition-opacity duration-300 ease-(--ease-out) starting:opacity-0 ' +
        (leaving ? 'opacity-0 duration-200' : '')
      }
      onClick={() => setLeaving(true)}
    >
      <div
        className={
          'glass grid w-full max-w-[22rem] justify-items-center gap-4 rounded-panel bg-paper/94! px-5 pt-7 pb-5 text-center text-ink ' +
          'transition-[opacity,transform] duration-500 ease-(--ease-spring) starting:translate-y-3 starting:scale-[0.94] ' +
          'starting:opacity-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100 ' +
          (leaving ? 'scale-[0.98] opacity-0 duration-200 ease-(--ease-out)' : '')
        }
      >
        <span className="relative">
          <span className="block animate-pop [animation-delay:120ms] motion-reduce:animate-none">{badge}</span>
          <Confetti />
        </span>
        <span className="grid gap-0.5">
          <span className="text-[0.6875rem] font-extrabold tracking-wide text-leaf-deep uppercase">{eyebrow}</span>
          <span id={heading} className="font-display text-[1.75rem] leading-tight font-semibold">
            {title}
          </span>
        </span>
        {children}
        <CloseHint />
      </div>
    </div>,
    document.body,
  )
}

export function LevelUpCard({
  level,
  unlocked,
  onShop,
  onDone,
}: {
  level: number
  unlocked: CatalogueItem[]
  onShop: () => void
  onDone: () => void
}) {
  return (
    <CelebrationCard eyebrow="Level up" title={`Level ${level}`} badge={<Medallion level={level} size="xl" />} onDone={onDone}>
      {unlocked.length > 0 ? (
        <>
          <span className="grid w-full gap-2 rounded-card bg-leaf-soft p-3">
            <span className="text-[0.6875rem] font-extrabold tracking-wide text-leaf-deep uppercase">New in the shop</span>
            <ul className="flex flex-wrap justify-center gap-2">
              {unlocked.map((item) => (
                <li
                  key={item.key}
                  className="flex items-center gap-2 rounded-full bg-cream py-1 pr-3.5 pl-1 shadow-chip ring-1 ring-leaf/15"
                >
                  <ItemFace item={item} />
                </li>
              ))}
            </ul>
          </span>
          <Button
            look="primary"
            size="lg"
            className="w-full"
            onClick={onShop}
          >
            See it in the shop
          </Button>
        </>
      ) : (
        <span className="text-sm font-bold text-ink-soft">Every quest still counts toward the next one.</span>
      )}
    </CelebrationCard>
  )
}

