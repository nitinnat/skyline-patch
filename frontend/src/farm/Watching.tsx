import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { keys, useSketches } from '../api/queries'
import type { Sketch } from '../api/types'
import { buzz, play } from '../components/sound'
import { previewSeason } from '../world/season'
import { ACT_LABELS, type SketchAct } from '../world/sketches'
import { VISITORS } from '../world/visitors'
import { bridge } from './bridge'
import { anchorAt } from './QuickAdd'
import { bookKey } from './watch'

const SHOWN_MS = 3200
const MENU_WIDTH = 200
const RING = 2 * Math.PI * 15

type Menu = { slot: number; name: string; x: number; y: number }
type Sketched = { id: number; key: string; act: SketchAct; plate?: string }

const nameOf = (key: string) => VISITORS.find((visitor) => visitor.key === key)?.name ?? ''

export const withSketch = (list: Sketch[], saved: Sketch) =>
  list.some(({ visitor_key, act }) => visitor_key === saved.visitor_key && act === saved.act) ? list : [...list, saved]

// The farm's side of watching a visitor: Watch offered on a right-click or long press on one, the ring that fills by it
// while it holds still, and each new act drawn as a pencil plate as it is kept.
export function Watching({ show }: { show: (message: string) => void }) {
  const client = useQueryClient()
  const sketches = useSketches().data
  const [menu, setMenu] = useState<Menu | null>(null)
  const [sketched, setSketched] = useState<Sketched | null>(null)
  const ring = useRef<HTMLDivElement>(null)
  const arc = useRef<SVGCircleElement>(null)
  const { mutate: keep } = useMutation({
    mutationFn: api.keepSketch,
    onSuccess: (saved) => client.setQueryData<Sketch[]>(keys.sketches, (list = []) => withSketch(list, saved)),
  })

  useEffect(() => {
    if (sketches) bridge.emit('set-sketched', sketches.map(({ visitor_key, act }) => bookKey(visitor_key, act)))
  }, [sketches])

  useEffect(() => {
    const hide = () => ring.current?.style.setProperty('opacity', '0')
    const offs = [
      bridge.on('visitor-menu', ({ slot, key, x, y }) => {
        play('pick')
        buzz(10)
        setMenu({ slot, name: nameOf(key), x, y })
      }),
      bridge.on('watch-at', ({ x, y, ring: full }) => {
        const shown = ring.current
        if (!shown) return
        shown.style.opacity = '1'
        shown.style.transform = `translate(${x + 18}px, ${y - 34}px)`
        arc.current?.setAttribute('stroke-dashoffset', String(RING * (1 - full)))
      }),
      bridge.on('watch-ended', (why) => {
        hide()
        if (why === 'unreachable') {
          play('deny')
          show("He can't get near enough to watch it from here.")
        }
      }),
      bridge.on('sketched', ({ key, act }) => {
        play('rustle')
        if (!previewSeason()) keep({ visitor_key: key, act })
        const id = performance.now()
        setSketched({ id, key, act })
        void import('../world/portraits')
          .then(({ sketchPlate }) => sketchPlate(key, act))
          .then((plate) => setSketched((now) => (now?.id === id ? { ...now, plate } : now)))
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [keep, show])

  useEffect(() => {
    if (!sketched) return
    const timer = window.setTimeout(() => setSketched(null), SHOWN_MS)
    return () => window.clearTimeout(timer)
  }, [sketched])

  return (
    <>
      <div
        ref={ring}
        aria-hidden
        className="pointer-events-none fixed top-0 left-0 z-30 opacity-0 transition-opacity duration-200 ease-(--ease-out)"
      >
        <svg viewBox="0 0 36 36" className="size-9 -rotate-90 drop-shadow-[0_1px_2px_rgb(0_0_0/0.35)]">
          <circle cx="18" cy="18" r="15" fill="rgb(255 255 255 / 0.55)" stroke="rgb(255 255 255 / 0.7)" strokeWidth="3" />
          <circle
            ref={arc}
            cx="18"
            cy="18"
            r="15"
            fill="none"
            stroke="var(--color-leaf-deep)"
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={RING}
            strokeDashoffset={RING}
          />
        </svg>
      </div>
      {menu && <WatchMenu menu={menu} onClose={() => setMenu(null)} />}
      {sketched && <SketchedCard key={sketched.id} sketched={sketched} />}
    </>
  )
}

function WatchMenu({ menu, onClose }: { menu: Menu; onClose: () => void }) {
  const card = useRef<HTMLDivElement>(null)
  useEffect(() => {
    card.current?.querySelector('button')?.focus({ preventScroll: true })
    const away = (event: PointerEvent) => {
      if (!(event.target instanceof Node && card.current?.contains(event.target))) onClose()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('keydown', escape)
    }
  }, [onClose])
  return (
    <div
      ref={card}
      role="menu"
      aria-label={menu.name}
      style={{ ...anchorAt(menu, { width: window.innerWidth, height: window.innerHeight }), width: MENU_WIDTH }}
      className={
        'glass fixed z-50 grid gap-1 rounded-[1.25rem] p-2 ' +
        'transition-[opacity,transform] duration-180 ease-(--ease-out) starting:scale-96 starting:opacity-0 ' +
        'motion-reduce:starting:scale-100'
      }
    >
      <p className="truncate px-2 pt-1 text-xs font-extrabold text-ink-soft">{menu.name}</p>
      <button
        type="button"
        role="menuitem"
        className="pressable flex min-h-11 w-full items-center rounded-[0.875rem] px-3 text-left font-bold hover:bg-white/70"
        onClick={() => {
          play('tap')
          bridge.emit('watch-visitor', menu.slot)
          onClose()
        }}
      >
        Watch
      </button>
    </div>
  )
}

function SketchedCard({ sketched: { key, act, plate } }: { sketched: Sketched }) {
  return (
    <div
      role="status"
      className={
        'glass pointer-events-none fixed top-[max(5rem,calc(env(safe-area-inset-top)+4.5rem))] left-1/2 z-40 flex w-max max-w-[calc(100vw-2rem)] ' +
        '-translate-x-1/2 items-center gap-3 rounded-[1.25rem] p-2 pr-4 ' +
        'transition-[opacity,transform] duration-220 ease-(--ease-out) starting:-translate-y-2 starting:opacity-0 motion-reduce:starting:translate-y-0'
      }
    >
      <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-[0.8rem] bg-[#f7f1e4] ring-1 ring-line">
        {plate && (
          <img
            src={plate}
            alt=""
            className="size-full animate-[pencil-in_900ms_var(--ease-out)_both] object-contain motion-reduce:animate-none"
          />
        )}
      </span>
      <span className="grid min-w-0">
        <span className="truncate text-xs font-extrabold text-ink-soft">{nameOf(key)}</span>
        <span className="font-display text-[1.0625rem] leading-tight font-semibold">Sketched: {ACT_LABELS[act]}</span>
      </span>
    </div>
  )
}
