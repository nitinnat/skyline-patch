import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ChevronIcon } from '../components/icons'
import { bridge } from '../farm/bridge'

const EDGE = 12

// The way out of a building: a tag on its front doorstep that walks the gardener out through it. With the door out of
// view it is just an arrow at the edge of the view, turned toward the door. The scene places it every frame (`door-at`), and
// hides it while something is being placed. It stays in the part of the view no sheet covers, so it stands above a phone
// sheet's backdrop: one tap closes the sheet and walks him out. It acts on the press: while the camera settles after a
// sheet closes it slides from under the finger, and the click that ends a tap lands on whatever is under it by then.
export function OutsideTag() {
  const node = useRef<HTMLButtonElement>(null)
  const turn = useRef<HTMLSpanElement>(null)
  const label = useRef<HTMLSpanElement>(null)
  useEffect(
    () =>
      bridge.on('door-at', (door) => {
        const tag = node.current
        const arrow = turn.current
        const words = label.current
        if (!tag || !arrow || !words) return
        tag.style.visibility = door ? 'visible' : 'hidden'
        if (!door) return
        tag.toggleAttribute('data-away', door.angle !== null)
        words.hidden = door.angle !== null
        arrow.style.rotate = `${door.angle ?? 90}deg`
        const half = tag.offsetWidth / 2
        const x = Math.min(Math.max(door.x, half + EDGE), window.innerWidth - half - EDGE)
        tag.style.transform = `translate3d(${x}px, ${door.y}px, 0) translate(-50%, -50%)`
      }),
    [],
  )
  return createPortal(
    <button
      ref={node}
      type="button"
      aria-label="Outside"
      onPointerDown={(event) => event.button === 0 && bridge.emit('walk-out', null)}
      onClick={(event) => event.detail === 0 && bridge.emit('walk-out', null)}
      className="glass invisible fixed top-0 left-0 z-[45] flex min-h-11 items-center gap-1 rounded-full py-1.5 pr-4 pl-2.5 text-sm font-extrabold whitespace-nowrap text-ink transition-[scale] duration-150 ease-out active:scale-95 data-[away]:size-11 data-[away]:justify-center data-[away]:p-0"
    >
      <span ref={turn} className="grid place-items-center">
        <ChevronIcon size={16} />
      </span>
      <span ref={label}>Outside</span>
    </button>,
    document.body,
  )
}
