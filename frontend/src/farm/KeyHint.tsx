import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { reachedByTab, useKeyBindings } from '../controls'
import { capOf } from '../controls/bindings'
import { bridge } from './bridge'
import { clearOfHud } from './hudClear'
import { forInteract } from './farmInput'

const EDGE = 12

// Whether the scene itself is under every corner of the box, so no dialog, panel or card would sit over the hint.
const onScene = (left: number, top: number, right: number, bottom: number) =>
  [
    [left + 1, top + 1],
    [right - 1, top + 1],
    [left + 1, bottom - 1],
    [right - 1, bottom - 1],
  ].every(([x, y]) => document.elementFromPoint(x, y) instanceof HTMLCanvasElement)

export function Keycap({ children }: { children: string }) {
  return (
    <kbd
      className={
        'grid h-6 min-w-6 place-items-center rounded-[0.45rem] bg-paper px-1.5 font-sans text-xs font-extrabold text-ink ' +
        'shadow-[inset_0_-2px_0_rgb(47_37_32/0.14)] ring-1 ring-line'
      }
    >
      {children}
    </kbd>
  )
}

// "E · Okra": the interact key and what it acts on, floating over the thing the gardener faces, kept on screen and
// below the HUD. The scene says where every frame, and a thing panned out of view takes its hint with it. The key acts
// only while the hint is up, and the page leaves the hint out while a sheet is open or the farm is being arranged, so
// the key never fires under either; nor does it while a dialog, panel or card covers any of the hint. A button that a click or a closing sheet left focused gives the keyboard back to
// the game when the key acts. It follows keyboard steps, so it only fades, and never moves on its own.
export function KeyHint() {
  const holder = useRef<HTMLDivElement>(null)
  const [label, setLabel] = useState<string | null>(null)
  const [shown, setShown] = useState('')
  const [key] = useKeyBindings().interact
  useEffect(
    () =>
      bridge.on('reach-at', (reach) => {
        const node = holder.current
        const seen = reach && reach.x >= 0 && reach.x <= window.innerWidth && reach.y >= 0 && reach.y <= window.innerHeight
        if (!seen || !node) return setLabel(null)
        setShown(reach.label)
        const half = node.offsetWidth / 2
        const hud = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud-bottom')) || 0
        const left = Math.min(Math.max(reach.x, half + EDGE), window.innerWidth - half - EDGE)
        const bottom = clearOfHud(
          left,
          Math.min(Math.max(reach.y, hud + node.offsetHeight + EDGE), window.innerHeight - EDGE),
          node.offsetWidth,
          node.offsetHeight,
          EDGE,
        )
        node.style.transform = `translate3d(${left}px, ${bottom}px, 0) translate(-50%, -100%)`
        setLabel(onScene(left - half, bottom - node.offsetHeight, left + half, bottom) ? reach.label : null)
      }),
    [],
  )
  useEffect(() => {
    if (!label) return
    const press = (event: KeyboardEvent) => {
      if (!forInteract(event)) return
      event.preventDefault()
      const focused = document.activeElement
      if (focused instanceof HTMLElement && !reachedByTab(focused)) focused.blur()
      bridge.emit('act', null)
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [label])
  return createPortal(
    <div
      ref={holder}
      data-shown={label ? '' : undefined}
      className={
        'pointer-events-none fixed top-0 left-0 z-30 pb-2 opacity-0 transition-opacity duration-150 ease-out ' +
        'data-shown:opacity-100 [@media(hover:none)]:hidden'
      }
    >
      {shown && (
        <p className="glass flex items-center gap-2 rounded-full py-1 pr-3.5 pl-1 text-sm font-extrabold whitespace-nowrap text-ink">
          <Keycap>{capOf(key)}</Keycap>
          {shown}
        </p>
      )}
    </div>,
    document.body,
  )
}
