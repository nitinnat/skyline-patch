import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckIcon, CoinIcon } from './icons'

const SHOWN_MS = 4000
const LEAVE_MS = 220

export function useToast() {
  const [toast, setToast] = useState<{ message: string; coins: number; id: number }>()
  const [leaving, setLeaving] = useState(false)
  const id = toast?.id
  const show = useCallback((message: string, coins = 0) => setToast({ message, coins, id: performance.now() }), [])
  useEffect(() => {
    if (id === undefined) return
    setLeaving(false)
    const timers = [
      setTimeout(() => setLeaving(true), SHOWN_MS - LEAVE_MS),
      setTimeout(() => setToast(undefined), SHOWN_MS),
    ]
    return () => timers.forEach(clearTimeout)
  }, [id])
  return {
    show,
    toast:
      toast &&
      createPortal(
        <p
          key={toast.id}
          role="status"
          className={
            'glass pointer-events-none fixed inset-x-4 top-[calc(var(--hud-bottom,calc(var(--spacing-safe-t)+4.25rem))+0.5rem)] z-50 mx-auto flex w-fit ' +
            'max-w-md items-center gap-2.5 rounded-full py-2 pr-5 pl-2 font-bold text-ink ' +
            'transition-[opacity,transform] duration-[400ms] ease-[ease] starting:-translate-y-3 starting:scale-95 ' +
            'starting:opacity-0 motion-reduce:starting:translate-y-0 motion-reduce:starting:scale-100 ' +
            (leaving ? '-translate-y-2 opacity-0 duration-200' : '')
          }
        >
          <span
            aria-hidden
            className={
              'grid size-9 shrink-0 place-items-center rounded-full ' +
              (toast.coins ? 'animate-pop bg-coin-soft motion-reduce:animate-none' : 'bg-leaf-soft text-leaf-deep')
            }
          >
            {toast.coins ? <CoinIcon size={26} /> : <CheckIcon size={20} />}
          </span>
          {toast.message}
        </p>,
        document.body,
      ),
  }
}
