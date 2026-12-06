import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { Land } from '../api/types'
import { CoinIcon } from '../components/icons'
import { bridge } from './bridge'

const EDGE = 8

// A price tag over each plot for sale, floating above its stake. The scene places it every frame (`land-at`), so it
// stays over the plot as the camera moves and is hidden while the plot is off the canvas or under a sheet.
export function LandTags({ land }: { land: Land[] }) {
  return createPortal(
    land.filter(({ stake }) => stake).map((plot) => <LandTag key={plot.key} plot={plot} />),
    document.body,
  )
}

function LandTag({ plot }: { plot: Land }) {
  const node = useRef<HTMLDivElement>(null)
  useEffect(
    () =>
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
        tag.style.visibility = 'visible'
      }),
    [plot.key],
  )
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
