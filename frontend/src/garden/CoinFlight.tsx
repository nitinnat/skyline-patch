import { useEffect, useState } from 'react'
import { CoinIcon } from '../components/icons'

interface Spot {
  x: number
  y: number
}

export interface Flight {
  id: number
  from: Spot
  to: Spot
}

const centre = (element: Element | null) => {
  if (!element) return null
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}

export function flightFromElement(element: Element | null): Flight | undefined {
  const from = centre(element)
  const to = centre(document.querySelector('[data-coins]'))
  return from && to ? { id: performance.now(), from, to } : undefined
}

export const flightFrom = (potId: number) => flightFromElement(document.querySelector(`[data-pot="${potId}"]`))

const COINS = [0, 1, 2, 3, 4]

export function CoinFlight({ from, to, onDone }: Flight & { onDone: () => void }) {
  const [away, setAway] = useState(false)
  useEffect(() => {
    let frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => setAway(true))))
    const timer = setTimeout(onDone, 1100)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
  }, [onDone])
  return (
    <div aria-hidden data-flight className="pointer-events-none fixed inset-0 z-[60] motion-reduce:hidden">
      {COINS.map((k) => {
        const timing = { transitionDelay: `${k * 55}ms` }
        const spread = (k - 2) * 9
        return (
          <span
            key={k}
            className="absolute transition-transform duration-700 ease-(--ease-in-out)"
            style={{
              ...timing,
              left: from.x - 11 + spread,
              top: from.y - 11,
              transform: away ? `translateX(${to.x - from.x - spread}px)` : undefined,
            }}
          >
            <span
              className="block transition-transform duration-700 ease-[cubic-bezier(0.5,-0.6,0.6,1)]"
              style={{ ...timing, transform: away ? `translateY(${to.y - from.y}px) scale(0.75)` : undefined }}
            >
              <CoinIcon size={22} />
            </span>
          </span>
        )
      })}
    </div>
  )
}
