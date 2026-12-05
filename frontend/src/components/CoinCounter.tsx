import { useEffect, useRef, useState } from 'react'
import { CoinIcon } from './icons'

const TICK_MS = 650

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

export function useTicker(value: number) {
  const [shown, setShown] = useState(value)
  const from = useRef(value)
  useEffect(() => {
    const start = from.current
    from.current = value
    if (start === value || value < start || reduced()) {
      setShown(value)
      return
    }
    const began = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const t = Math.min(1, (now - began) / TICK_MS)
      setShown(Math.round(start + (value - start) * (1 - (1 - t) ** 3)))
      if (t < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [value])
  return shown
}

export function CoinCounter({ coins }: { coins: number }) {
  const shown = useTicker(coins)
  const [gain, setGain] = useState(0)
  const last = useRef(coins)
  useEffect(() => {
    if (coins > last.current) setGain((n) => n + 1)
    last.current = coins
  }, [coins])
  return (
    <p
      data-coins
      className="glass tabular flex h-11 items-center gap-1.5 rounded-full py-1 pr-4 pl-1.5 text-[1.0625rem] font-extrabold"
    >
      <span key={gain} aria-hidden className={gain ? 'animate-pop motion-reduce:animate-none' : ''}>
        <CoinIcon size={30} />
      </span>
      <span aria-hidden className="min-w-[2ch] text-right">
        {shown}
      </span>
      <span className="sr-only">{coins} coins</span>
    </p>
  )
}
