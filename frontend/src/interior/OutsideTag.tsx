import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ChevronIcon } from '../components/icons'
import { bridge } from '../farm/bridge'

const EDGE = 12

// The way out of a building: a tag on its front doorstep, kept on the screen, that walks the gardener out through it.
// The scene places it every frame (`door-at`), and hides it while the door is out of view, under a sheet, or something
// is being placed.
export function OutsideTag() {
  const node = useRef<HTMLButtonElement>(null)
  useEffect(
    () =>
      bridge.on('door-at', (at) => {
        const tag = node.current
        if (!tag) return
        tag.style.visibility = at ? 'visible' : 'hidden'
        if (!at) return
        const half = tag.offsetWidth / 2
        const x = Math.min(Math.max(at.x, half + EDGE), window.innerWidth - half - EDGE)
        tag.style.transform = `translate3d(${x}px, ${at.y}px, 0) translate(-50%, -50%)`
      }),
    [],
  )
  return createPortal(
    <button
      ref={node}
      type="button"
      onClick={() => bridge.emit('walk-out', null)}
      className="glass invisible fixed top-0 left-0 z-20 flex min-h-11 items-center gap-1 rounded-full py-1.5 pr-4 pl-2.5 text-sm font-extrabold whitespace-nowrap text-ink transition-[scale] duration-150 ease-out active:scale-95"
    >
      <ChevronIcon size={16} className="rotate-90" />
      Outside
    </button>,
    document.body,
  )
}
