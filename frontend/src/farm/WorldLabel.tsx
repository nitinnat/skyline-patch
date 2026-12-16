import { type ReactNode, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { bridge } from './bridge'
import { clearOfHud } from './hudClear'

const SHOWN_MS = 2800
const LEAVE_MS = 300
const EDGE = 12

// A short line floating just above something in the world while its moment plays: "Basil started flowering" over the
// plant, "New visitor: Goldfinch" over the bird. The scene tells it where that is every frame (`follow`), so it stays
// over it as the camera moves; it never runs off the screen or under the HUD.
export function WorldLabel({
  follow,
  icon,
  children,
  detail,
  onDone,
}: {
  follow: 'growth-at' | 'visitor-at' | 'home-at' | 'jar-at'
  icon: ReactNode
  children: string
  detail?: string
  onDone: () => void
}) {
  const holder = useRef<HTMLDivElement>(null)
  const [leaving, setLeaving] = useState(false)
  useEffect(() => {
    const timers = [setTimeout(() => setLeaving(true), SHOWN_MS - LEAVE_MS), setTimeout(onDone, SHOWN_MS)]
    return () => timers.forEach(clearTimeout)
  }, [onDone])
  useEffect(
    () =>
      bridge.on(follow, ({ x, y }) => {
        const node = holder.current
        if (!node) return
        const half = node.offsetWidth / 2
        const hud = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud-bottom')) || 0
        const left = Math.min(Math.max(x, half + EDGE), window.innerWidth - half - EDGE)
        const bottom = clearOfHud(left, Math.max(y, hud + node.offsetHeight + EDGE), node.offsetWidth, node.offsetHeight, EDGE)
        node.style.transform = `translate3d(${left}px, ${bottom}px, 0) translate(-50%, -100%)`
        node.style.visibility = 'visible'
      }),
    [follow],
  )
  return createPortal(
    <div ref={holder} className="pointer-events-none invisible fixed top-0 left-0 z-30 pb-3">
      <p
        role="status"
        className={
          'glass flex items-center gap-2 rounded-full py-1.5 pr-4 pl-1.5 text-sm font-extrabold whitespace-nowrap text-ink ' +
          'transition-[opacity,translate,scale] duration-500 ease-[cubic-bezier(0.2,0.9,0.3,1.2)] ' +
          'starting:translate-y-2 starting:scale-90 starting:opacity-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100 ' +
          (leaving ? '-translate-y-1.5 opacity-0 duration-300 ease-out motion-reduce:translate-y-0' : '')
        }
      >
        <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
          {icon}
        </span>
        {detail ? (
          <span className="grid leading-tight">
            {children}
            <span className="text-xs font-bold text-ink-soft">{detail}</span>
          </span>
        ) : (
          children
        )}
      </p>
    </div>,
    document.body,
  )
}
