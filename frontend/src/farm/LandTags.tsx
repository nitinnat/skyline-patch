import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { Land } from '../api/types'
import { CoinIcon } from '../components/icons'
import { bridge, type ViewInset } from './bridge'
import type { Point } from './grid'

const EDGE = 8
const DOOR_CLEAR = 96
const UNCOVERED: ViewInset = { left: 0, right: 0, top: 0, bottom: 0 }

// A price tag over each plot for sale, floating above its stake. The scene places it every frame (`land-at`), so it
// stays over the plot as the camera moves. It is hidden while the plot is off the canvas, under the HUD, the dock or a
// sheet (the page's cover), or over a building's door (`doors-at`).
export function LandTags({ land }: { land: Land[] }) {
  return createPortal(
    land.filter(({ stake }) => stake).map((plot) => <LandTag key={plot.key} plot={plot} />),
    document.body,
  )
}

function clearOf({ x, y }: Point, cover: ViewInset, doors: Point[]) {
  const seen = x > cover.left && x < window.innerWidth - cover.right && y > cover.top && y < window.innerHeight - cover.bottom
  return seen && doors.every((door) => Math.hypot(door.x - x, door.y - y) >= DOOR_CLEAR)
}

function LandTag({ plot }: { plot: Land }) {
  const node = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let cover = UNCOVERED
    let doors: Point[] = []
    const offs = [
      bridge.on('set-view-inset', (inset) => (cover = inset)),
      bridge.on('doors-at', (spots) => (doors = spots)),
      bridge.on('land-at', ({ key, at }) => {
        const tag = node.current
        if (key !== plot.key || !tag) return
        if (!at) {
          tag.style.visibility = 'hidden'
          return
        }
        const half = tag.offsetWidth / 2
        const x = Math.min(Math.max(at.x, half + EDGE), window.innerWidth - half - EDGE)
        tag.style.transform = `translate3d(${x}px, ${at.y}px, 0) translate(-50%, -100%)`
        tag.style.visibility = clearOf({ x, y: at.y }, cover, doors) ? 'visible' : 'hidden'
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [plot.key])
  return (
    <div
      ref={node}
      className="glass pointer-events-none invisible fixed top-0 left-0 z-20 mb-3 rounded-full px-3 py-1 text-sm font-extrabold whitespace-nowrap text-ink"
    >
      <span>{`${plot.name} · Level ${plot.level}`}</span>
      <span className="ml-2 flex items-center gap-1">
        <CoinIcon size={14} />
        {plot.price}
      </span>
    </div>
  )
}
