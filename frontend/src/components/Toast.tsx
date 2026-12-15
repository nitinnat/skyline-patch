import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertIcon, CheckIcon, CoinIcon } from './icons'
import { useLiveBeat } from './liveRegion'
import type { Cover } from './Sheet'

const SHOWN_MS = 4000
const UNDO_MS = 6000
const LEAVE_MS = 220
const GAP = 8

// A toast drops in below the HUD. Beside a sheet open at the side it is centred over the farm left uncovered, and when a
// phone sheet reaches up into its place it shows at the foot of the screen instead, never over the sheet's title or
// Close. A failure shows its own mark, never the success check. A toast that can be undone stays longer and carries
// the one thing in it that takes a press; the press undoes it and the toast goes at once, so it is pressed once. It
// waits while Undo is hovered or focused, and a Tab pressed after the answer's button went takes focus to Undo first,
// since the toast lies outside the sheet the answer came from.
export function Toast({
  message,
  coins,
  failed,
  cover,
  onUndo,
  onDone,
}: {
  message: string
  coins: number
  failed?: boolean
  cover?: Cover
  onUndo?: () => void
  onDone: () => void
}) {
  const [leaving, setLeaving] = useState(false)
  const [low, setLow] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const node = useRef<HTMLParagraphElement>(null)
  const undo = useRef<HTMLButtonElement>(null)
  const spoken = useLiveBeat()
  const undoable = !!onUndo
  const shown = undoable ? UNDO_MS : SHOWN_MS
  const held = hovered || focused
  useEffect(() => {
    if (held) {
      setLeaving(false)
      return
    }
    const timers = [setTimeout(() => setLeaving(true), shown - LEAVE_MS), setTimeout(onDone, shown)]
    return () => timers.forEach(clearTimeout)
  }, [onDone, shown, held])
  useEffect(() => {
    if (!undoable) return
    const reach = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || document.activeElement !== document.body) return
      event.preventDefault()
      undo.current?.focus()
    }
    document.addEventListener('keydown', reach, true)
    return () => document.removeEventListener('keydown', reach, true)
  }, [undoable])
  useLayoutEffect(() => {
    const hud = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hud-bottom')) || 0
    setLow(!!cover && window.innerHeight - cover.bottom < hud + 2 * GAP + (node.current?.offsetHeight ?? 0))
  }, [cover])
  return createPortal(
    <p
      ref={node}
      role="status"
      data-toast
      data-low={low || undefined}
      data-failed={failed || undefined}
      style={cover?.right ? { right: `calc(1rem + ${cover.right}px)` } : undefined}
      className={
        'glass pointer-events-none fixed inset-x-4 z-50 mx-auto flex w-fit ' +
        'top-[calc(var(--hud-bottom,calc(var(--spacing-safe-t)+4.25rem))+0.5rem)] ' +
        'data-low:top-auto data-low:bottom-[calc(env(safe-area-inset-bottom)+1rem)] ' +
        `max-w-md items-center gap-2.5 rounded-full py-2 pl-2 font-bold text-ink ${onUndo ? 'pr-2' : 'pr-5'} ` +
        'transition-[opacity,transform] duration-[400ms] ease-[ease] starting:-translate-y-3 starting:scale-95 ' +
        'starting:opacity-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100 ' +
        (leaving ? '-translate-y-2 opacity-0 duration-200' : '')
      }
    >
      <span
        aria-hidden
        className={
          'grid size-9 shrink-0 place-items-center rounded-full ' +
          (failed
            ? 'bg-berry/12 text-berry'
            : coins
              ? 'animate-pop bg-coin-soft motion-reduce:animate-none'
              : 'bg-leaf-soft text-leaf-deep')
        }
      >
        {failed ? <AlertIcon size={22} strokeWidth={2.6} /> : coins ? <CoinIcon size={26} /> : <CheckIcon size={20} />}
      </span>
      <span aria-hidden={spoken ? undefined : true}>{message}</span>
      {onUndo && (
        <button
          ref={undo}
          type="button"
          onPointerEnter={() => setHovered(true)}
          onPointerLeave={() => setHovered(false)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className="pressable pointer-events-auto relative min-h-9 shrink-0 rounded-full bg-ink/[0.07] px-3.5 text-sm font-extrabold text-ink after:absolute after:-inset-2 hover:bg-ink/12"
          onClick={() => {
            onUndo()
            onDone()
          }}
        >
          Undo
        </button>
      )}
    </p>,
    document.body,
  )
}

export function useToast() {
  const [toast, setToast] = useState<{ message: string; coins: number; id: number }>()
  const show = useCallback((message: string, coins = 0) => setToast({ message, coins, id: performance.now() }), [])
  const clear = useCallback(() => setToast(undefined), [])
  return { show, toast: toast && <Toast key={toast.id} message={toast.message} coins={toast.coins} onDone={clear} /> }
}
