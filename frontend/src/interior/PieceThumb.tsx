import { useEffect, useRef, useState } from 'react'
import { boughtBed } from '../beds/layout'
import { ArmchairIcon, DecorationIcon, GreenhouseIcon, HomeIcon, PawIcon } from '../components/icons'

export type ThumbKind = 'furniture' | 'decoration' | 'home' | 'greenhouse' | 'animal'

// Thumbs are drawn one a frame, so a page of them scrolling in never stalls a frame or the sheet sliding up. A thumb
// that leaves before its turn gives the turn up.
const waiting = new Set<() => void>()
let drawing = false
function drawNext() {
  const [draw] = waiting
  drawing = draw !== undefined
  if (!draw) return
  waiting.delete(draw)
  requestAnimationFrame(() => {
    drawNext()
    draw()
  })
}
const inTurn = (draw: () => void) => {
  waiting.add(draw)
  if (!drawing) drawNext()
  return () => waiting.delete(draw)
}

// Only once the card is within a screen of the view, so a long shelf draws what is looked at. The margin is measured
// on the list that scrolls, since a card clipped by it never meets the window's.
const NEAR = '100% 0px'

function scrollerOf(node: HTMLElement) {
  for (let parent = node.parentElement; parent; parent = parent.parentElement)
    if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent
  return null
}

// The piece itself, a piece of furniture, a garden decoration, the cottage with an upgrade, the greenhouse or a farm animal, drawn from
// its model on a warm card.
export function PieceThumb({
  item,
  kind = 'furniture',
  className = 'h-20 w-full',
}: {
  item: string
  kind?: ThumbKind
  className?: string
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [url, setUrl] = useState<string | null>()
  useEffect(() => {
    const node = ref.current
    if (!node || near) return
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), {
      root: scrollerOf(node),
      rootMargin: NEAR,
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [near])
  useEffect(() => {
    if (!near) return
    let gone = false
    let leave = () => {}
    import('./pieceThumbs').then(
      (thumbs) => {
        if (!gone) leave = inTurn(() => gone || setUrl(thumbs.thumbOf(kind, item)))
      },
      () => gone || setUrl(null),
    )
    return () => {
      gone = true
      leave()
    }
  }, [near, item, kind])
  return (
    <div
      ref={ref}
      aria-hidden
      className={`relative shrink-0 overflow-hidden rounded-[0.9rem] bg-radial-[at_50%_40%] from-[#fbf0d9] to-[#e6cfa2] ${className}`}
    >
      {url ? (
        <>
          <span
            data-shadow
            aria-hidden
            className={`absolute rounded-full bg-ink/25 ${kind === 'decoration' && boughtBed(item) ? 'right-[12%] bottom-[17%] left-[16%] h-[26%] blur-[8px]' : 'inset-x-[28%] bottom-[10%] h-[8%] blur-[2px]'}`}
          />
          <img src={url} alt="" className="absolute inset-0 size-full object-contain transition-opacity duration-300 starting:opacity-0" />
        </>
      ) : (
        <span className={`absolute inset-0 grid place-items-center text-ink-soft ${url === undefined ? 'opacity-40' : ''}`}>
          {kind === 'decoration' ? (
            <DecorationIcon item={item} size={30} />
          ) : kind === 'home' ? (
            <HomeIcon size={30} />
          ) : kind === 'greenhouse' ? (
            <GreenhouseIcon size={30} />
          ) : kind === 'animal' ? (
            <PawIcon size={30} />
          ) : (
            <ArmchairIcon size={30} />
          )}
        </span>
      )}
    </div>
  )
}
