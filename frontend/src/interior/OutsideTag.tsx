import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ChevronIcon } from '../components/icons'
import { bridge } from '../farm/bridge'

const EDGE = 12

// The way out of a building: a tag on its front doorstep that walks the gardener out through it. With the door out of
// view the same tag waits at the edge of the view, its arrow turned toward the door. The scene places it every frame (`door-at`), and
// hides it while something is being placed. It is kept wholly inside the part of the view nothing covers (`clear`), so
// it stands above a phone sheet's backdrop, where one tap closes the sheet and walks him out, and never over a sheet's
// own controls; when a tall sheet leaves too little of the view for it, it hides. It acts on the press: while the camera
// settles after a sheet closes it slides from under the finger, and the click that ends a tap lands on whatever is
// under it by then.
export function OutsideTag() {
  const node = useRef<HTMLButtonElement>(null)
  const turn = useRef<HTMLSpanElement>(null)
  useEffect(
    () =>
      bridge.on('door-at', (door) => {
        const tag = node.current
        const arrow = turn.current
        if (!tag || !arrow) return
        const width = tag.offsetWidth + 2 * EDGE
        const height = tag.offsetHeight + 2 * EDGE
        const fits = door && door.clear.right - door.clear.left >= width && door.clear.bottom - door.clear.top >= height
        tag.style.visibility = fits ? 'visible' : 'hidden'
        if (!door || !fits) return
        arrow.style.rotate = `${door.angle ?? 90}deg`
        const { left, right, top, bottom } = door.clear
        const x = Math.min(Math.max(door.x, left + width / 2), right - width / 2)
        const y = Math.min(Math.max(door.y, top + height / 2), bottom - height / 2)
        tag.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`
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
      className="glass invisible fixed top-0 left-0 z-[45] flex min-h-11 items-center gap-1 rounded-full py-1.5 pr-4 pl-2.5 text-sm font-extrabold whitespace-nowrap text-ink transition-[scale] duration-150 ease-out active:scale-95"
    >
      <span ref={turn} className="grid place-items-center">
        <ChevronIcon size={16} />
      </span>
      <span>Outside</span>
    </button>,
    document.body,
  )
}
