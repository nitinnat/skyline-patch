import { useEffect, useState } from 'react'
import { CoinIcon } from '../components/icons'
import type { Spot } from '../farm/beat'
import { reducedMotion } from '../world/motion'

export function centreOf(element: Element | null): Spot | null {
  if (!element) return null
  const { left, top, width, height } = element.getBoundingClientRect()
  return { x: left + width / 2, y: top + height / 2 }
}

const COINS = [0, 1, 2, 3, 4]
const FLY_MS = 700
const STAGGER_MS = 55

// Coins arc from where they were earned to the counter. The lead coin's arrival is when the counter ticks.
export function CoinFlight({
  id,
  from,
  onLand,
  onDone,
}: {
  id: number
  from: Spot
  onLand: (id: number) => void
  onDone: (id: number) => void
}) {
  const [to, setTo] = useState<Spot | null>(null)
  useEffect(() => {
    if (reducedMotion()) {
      onLand(id)
      onDone(id)
      return
    }
    let frame = requestAnimationFrame(
      () => (frame = requestAnimationFrame(() => setTo(centreOf(document.querySelector('[data-coins]'))))),
    )
    const timers = [
      setTimeout(() => onLand(id), FLY_MS),
      setTimeout(() => onDone(id), FLY_MS + STAGGER_MS * COINS.length + 100),
    ]
    return () => {
      cancelAnimationFrame(frame)
      timers.forEach(clearTimeout)
    }
  }, [id, onLand, onDone])
  return (
    <div aria-hidden data-flight className="pointer-events-none fixed inset-0 z-[60] motion-reduce:hidden">
      {COINS.map((k) => {
        const timing = { transitionDelay: `${k * STAGGER_MS}ms` }
        const spread = (k - 2) * 9
        return (
          <span
            key={k}
            className="absolute transition-transform duration-700 ease-(--ease-in-out)"
            style={{
              ...timing,
              left: from.x - 11 + spread,
              top: from.y - 11,
              transform: to ? `translateX(${to.x - from.x - spread}px)` : undefined,
            }}
          >
            <span
              className="block transition-transform duration-700 ease-[cubic-bezier(0.5,-0.6,0.6,1)]"
              style={{ ...timing, transform: to ? `translateY(${to.y - from.y}px) scale(0.75)` : undefined }}
            >
              <CoinIcon size={22} />
            </span>
          </span>
        )
      })}
    </div>
  )
}
