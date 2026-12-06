import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { Land } from '../api/types'
import { CoinIcon } from '../components/icons'
import { bridge, type ViewInset } from './bridge'
import type { Point } from './grid'

const EDGE = 8
const DOOR_CLEAR = 96

// What the page and the scene last said, kept while the tags are gone inside a building, since they come back with the
// farm before its fade has lifted.
const heard: { cover: ViewInset; doors: Point[]; veiled: boolean } = { cover: { left: 0, right: 0, top: 0, bottom: 0 }, doors: [], veiled: false }
bridge.on('set-view-inset', (inset) => (heard.cover = inset))
bridge.on('doors-at', (spots) => (heard.doors = spots))
bridge.on('veiled', (on) => (heard.veiled = on))

// A price tag over each plot for sale, floating above its stake. The scene places it every frame (`land-at`), so it
// stays over the plot as the camera moves. It is hidden while the plot is off the canvas, while any part of it would
// be under the HUD or the dock (the page's cover) or an open sheet, over a building's door (`doors-at`), and while a
// fade veils the scene.
export function LandTags({ land }: { land: Land[] }) {
  return createPortal(
    land.filter(({ stake }) => stake).map((plot) => <LandTag key={plot.key} plot={plot} />),
    document.body,
  )
}

type Box = { left: number; right: number; top: number; bottom: number }

const overlaps = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

function clearOf(tag: Box) {
  const { cover, doors } = heard
  const seen = tag.left > cover.left && tag.right < window.innerWidth - cover.right && tag.top > cover.top && tag.bottom < window.innerHeight - cover.bottom
  const x = (tag.left + tag.right) / 2
  return (
    seen &&
    [...document.querySelectorAll('[role="dialog"]')].every((sheet) => !overlaps(tag, sheet.getBoundingClientRect())) &&
    doors.every((door) => Math.hypot(door.x - x, door.y - tag.bottom) >= DOOR_CLEAR)
  )
}

function LandTag({ plot }: { plot: Land }) {
  const node = useRef<HTMLDivElement>(null)
  useEffect(
    () =>
      bridge.on('land-at', ({ key, at }) => {
        const tag = node.current
        if (key !== plot.key || !tag) return
        if (!at || heard.veiled) {
          tag.style.visibility = 'hidden'
          return
        }
        const half = tag.offsetWidth / 2
        const x = Math.min(Math.max(at.x, half + EDGE), window.innerWidth - half - EDGE)
        tag.style.transform = `translate3d(${x}px, ${at.y}px, 0) translate(-50%, -100%)`
        const box = { left: x - half, right: x + half, top: at.y - tag.offsetHeight, bottom: at.y }
        tag.style.visibility = clearOf(box) ? 'visible' : 'hidden'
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
