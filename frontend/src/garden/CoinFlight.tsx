import { useEffect, useState } from 'react'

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

export function flightFrom(potId: number): Flight | undefined {
  const from = centre(document.querySelector(`[data-pot="${potId}"]`))
  const to = centre(document.querySelector('[data-coins]'))
  return from && to ? { id: performance.now(), from, to } : undefined
}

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
    <div aria-hidden className="pointer-events-none fixed inset-0 z-30 motion-reduce:hidden">
      {COINS.map((k) => {
        const timing = { transitionDelay: `${k * 60}ms` }
        const spread = (k - 2) * 7
        return (
          <span
            key={k}
            className="absolute transition-transform duration-700 ease-in"
            style={{
              ...timing,
              left: from.x - 8 + spread,
              top: from.y - 8,
              transform: away ? `translateX(${to.x - from.x - spread}px)` : undefined,
            }}
          >
            <span
              className="block size-4 rounded-full bg-coin ring-1 ring-ink transition-transform duration-700 ease-out"
              style={{ ...timing, transform: away ? `translateY(${to.y - from.y}px) scale(0.7)` : undefined }}
            />
          </span>
        )
      })}
    </div>
  )
}
