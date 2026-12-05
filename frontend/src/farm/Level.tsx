import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CatalogueItem, Progress } from '../api/types'
import { useEased } from '../components/CoinCounter'
import { DecorationIcon } from '../components/icons'
import { Sheet } from '../components/Sheet'

const FILL_MS = 900
const SHOWN_MS = 4000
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

export function LevelBadge({ progress, onOpen }: { progress: Progress; onOpen: () => void }) {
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

function Medallion({ level, size }: { level: number; size: 'md' | 'lg' }) {
  return (
    <span
      aria-hidden
      className={
        'tabular grid shrink-0 place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#7fbf72,#3d7a4c_60%,#2b5c38)] ' +
        'font-display font-bold text-cream shadow-[0_0_0_3px_var(--color-coin-soft),0_0_0_4.5px_var(--color-coin),0_6px_14px_rgb(43_92_56/0.35)] ' +
        (size === 'lg' ? 'size-14 text-2xl' : 'size-11 text-xl')
      }
    >
      {level}
    </span>
  )
}

export function LevelSheet({
  progress,
  unlocks,
  onClose,
}: {
  progress: Progress
  unlocks: CatalogueItem[]
  onClose: () => void
}) {
  const { level, level_xp, next_level_xp } = progress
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
      <div className="grid gap-2 rounded-card bg-leaf-soft p-4">
        <p className="text-xs font-extrabold tracking-wide text-leaf-deep uppercase">Level {level + 1} brings</p>
        {unlocks.length ? (
          <ul aria-label={`New in the shop at level ${level + 1}`} className="flex flex-wrap gap-2">
            {unlocks.map((item) => (
              <li
                key={item.key}
                className="flex items-center gap-2 rounded-full bg-cream/85 py-1 pr-3.5 pl-1 shadow-chip ring-1 ring-leaf/15"
              >
                <span className="grid size-8 place-items-center rounded-full bg-radial-[at_50%_40%] from-white to-floor">
                  <DecorationIcon item={item.key} size={24} />
                </span>
                <span className="font-display text-base font-semibold">{item.name}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="font-display text-lg font-semibold">More coming</p>
        )}
      </div>
    </Sheet>
  )
}

const SPARKS = [
  ['-top-1 -left-1', '0ms'],
  ['-top-2 right-0', '90ms'],
  ['top-1/2 -right-2.5', '160ms'],
  ['-bottom-1.5 right-1', '60ms'],
  ['-bottom-1 -left-2', '130ms'],
  ['top-1/3 -left-3', '200ms'],
]

export function LevelUpCard({ level, unlocked, onDone }: { level: number; unlocked: string[]; onDone: () => void }) {
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setLeaving(true), SHOWN_MS - LEAVE_MS)
    return () => clearTimeout(timer)
  }, [])
  useEffect(() => {
    if (!leaving) return
    const timer = setTimeout(onDone, LEAVE_MS)
    return () => clearTimeout(timer)
  }, [leaving, onDone])
  return createPortal(
    <div
      role="status"
      className={
        'pointer-events-none fixed inset-x-4 top-[calc(var(--spacing-safe-t)+8.5rem)] z-50 mx-auto flex w-fit ' +
        'transition-[opacity,transform] duration-500 ease-(--ease-spring) starting:-translate-y-2 starting:scale-90 ' +
        'starting:opacity-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100 ' +
        (leaving ? '-translate-y-1.5 opacity-0 duration-200 ease-(--ease-out)' : '')
      }
    >
      <button
        type="button"
        aria-label={`Level ${level} reached. ${unlocked.length ? `New in the shop: ${unlocked.join(', ')}. ` : ''}Dismiss`}
        className={
          'glass pressable pointer-events-auto flex items-center gap-3 py-2 pr-6 pl-2 text-left ' +
          (unlocked.length ? 'rounded-[1.875rem]' : 'rounded-full')
        }
        onClick={() => setLeaving(true)}
      >
        <span className="relative">
          <span className="block animate-pop [animation-delay:120ms] motion-reduce:animate-none">
            <Medallion level={level} size="md" />
          </span>
          {SPARKS.map(([place, delay]) => (
            <span
              key={place}
              aria-hidden
              className={`absolute ${place} size-2.5 rotate-45 rounded-[2px] bg-coin animate-[sparkle_1100ms_var(--ease-out)_both] motion-reduce:hidden`}
              style={{ animationDelay: delay }}
            />
          ))}
        </span>
        <span className="grid">
          <span className="text-[0.6875rem] font-extrabold tracking-wide text-leaf-deep uppercase">Level up</span>
          <span className="font-display text-xl leading-tight font-semibold">Level {level}</span>
          {unlocked.length > 0 && (
            <span
              className={
                'text-sm leading-snug font-bold text-ink-soft transition-[opacity,translate] delay-300 duration-300 ' +
                'ease-(--ease-out) starting:translate-y-1 starting:opacity-0 motion-reduce:starting:translate-y-0'
              }
            >
              New in the shop: {unlocked.join(', ')}
            </span>
          )}
        </span>
      </button>
    </div>,
    document.body,
  )
}
