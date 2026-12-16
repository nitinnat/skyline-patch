import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useRestoration } from '../api/queries'
import type { Land, PlotFuture } from '../api/types'
import { CoinIcon, LeafIcon } from '../components/icons'
import { bridge, type ScreenBox, type ViewInset } from './bridge'
import type { Point } from './grid'
import { overlapsOutline } from './outline'

const EDGE = 8
const DOOR_CLEAR = 96

// What the page and the scene last said, kept while the tags are gone inside a building, since they come back with the
// farm before its fade has lifted.
const heard: { cover: ViewInset; doors: Point[]; yards: Point[][]; veiled: boolean } = {
  cover: { left: 0, right: 0, top: 0, bottom: 0 },
  doors: [],
  yards: [],
  veiled: false,
}
bridge.on('set-view-inset', (inset) => (heard.cover = inset))
bridge.on('doors-at', (spots) => (heard.doors = spots))
bridge.on('yards-at', (outlines) => (heard.yards = outlines))
bridge.on('veiled', (on) => (heard.veiled = on))

// A tag over each plot for sale, floating above its stake: the price for a plot his level unlocks, and only a quiet
// name-and-level sign for one above it. The scene places it every frame (`land-at`), so it stays over the plot as the
// camera moves. It is hidden while the plot is off the canvas, while any part of it would be under the HUD or the dock
// (the page's cover), an open sheet, a visible button floating over the farm or a yard's outline (`yards-at`), over a
// building's door (`doors-at`), and while a fade veils the scene. It fades in and out rather than blinking. Each plot
// he owns has a small tag over its middle that opens the plot, saying what it is becoming.
export function LandTags({ land, level, onOpen }: { land: Land[]; level: number; onOpen: (key: string) => void }) {
  const owned = land.filter((plot) => plot.owned)
  return createPortal(
    <>
      {land
        .filter(({ stake }) => stake)
        .map((plot) => (
          <LandTag key={plot.key} plot={plot} within={plot.level <= level} />
        ))}
      {owned.length > 0 && <OwnedTags owned={owned} onOpen={onOpen} />}
    </>,
    document.body,
  )
}

function OwnedTags({ owned, onOpen }: { owned: Land[]; onOpen: (key: string) => void }) {
  const plots = useRestoration().data?.plots
  return plots
    ? owned.map((plot) => (
        <OwnedTag
          key={plot.key}
          plot={plot}
          future={plots.find(({ plot_key }) => plot_key === plot.key)}
          onOpen={() => onOpen(plot.key)}
        />
      ))
    : null
}

const overlaps = (a: ScreenBox, b: ScreenBox) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

// Safari before 17.4 has no checkVisibility, so there the same answer comes from the computed styles: visibility is
// inherited, while display and opacity have to be read up the ancestors.
function visible(node: Element) {
  if ('checkVisibility' in Element.prototype) return node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  if (getComputedStyle(node).visibility === 'hidden') return false
  for (let at: Element | null = node; at; at = at.parentElement) {
    const { display, opacity } = getComputedStyle(at)
    if (display === 'none' || opacity === '0') return false
  }
  return true
}

function clearOf(tag: ScreenBox, self?: Element) {
  const { cover, doors, yards } = heard
  const seen = tag.left > cover.left && tag.right < window.innerWidth - cover.right && tag.top > cover.top && tag.bottom < window.innerHeight - cover.bottom
  const x = (tag.left + tag.right) / 2
  return (
    seen &&
    [...document.querySelectorAll('[role="dialog"], button')].every(
      (node) => node === self || !overlaps(tag, node.getBoundingClientRect()) || !visible(node),
    ) &&
    yards.every((yard) => !overlapsOutline(tag, yard)) &&
    doors.every((door) => Math.hypot(door.x - x, door.y - tag.bottom) >= DOOR_CLEAR)
  )
}

function show(tag: HTMLElement, on: boolean) {
  tag.style.visibility = on ? 'visible' : 'hidden'
  tag.style.opacity = on ? '1' : '0'
}

function useFollow<T extends HTMLElement>(plotKey: string) {
  const node = useRef<T>(null)
  useEffect(
    () =>
      bridge.on('land-at', ({ key, at }) => {
        const tag = node.current
        if (key !== plotKey || !tag) return
        if (!at || heard.veiled) return show(tag, false)
        const half = tag.offsetWidth / 2
        const x = Math.min(Math.max(at.x, half + EDGE), window.innerWidth - half - EDGE)
        tag.style.transform = `translate3d(${x}px, ${at.y}px, 0) translate(-50%, -100%)`
        show(tag, clearOf({ left: x - half, right: x + half, top: at.y - tag.offsetHeight, bottom: at.y }, tag))
      }),
    [plotKey],
  )
  return node
}

const becoming = (future: PlotFuture | undefined) => {
  if (future?.future === 'pond') return 'Dug pond'
  if (future?.future === 'woodland') return 'Woodland edge'
  return future?.future !== 'meadow' ? 'Choose its future' : future.sown_on ? 'Native meadow' : 'Meadow to sow'
}

function OwnedTag({ plot, future, onOpen }: { plot: Land; future: PlotFuture | undefined; onOpen: () => void }) {
  const node = useFollow<HTMLButtonElement>(plot.key)
  return (
    <button
      ref={node}
      type="button"
      onClick={onOpen}
      aria-label={`${plot.name}: ${becoming(future)}`}
      className="glass invisible fixed top-0 left-0 z-20 flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold whitespace-nowrap text-ink opacity-0 transition-[opacity,visibility,scale] duration-200 ease-(--ease-out) active:scale-[0.96] motion-reduce:transition-none"
    >
      <LeafIcon size={13} className="text-leaf-deep" />
      <span>{plot.name}</span>
      <span className="font-bold text-ink-soft">{becoming(future)}</span>
    </button>
  )
}

function LandTag({ plot, within }: { plot: Land; within: boolean }) {
  const node = useFollow<HTMLDivElement>(plot.key)
  return (
    <div
      ref={node}
      className={`glass pointer-events-none invisible fixed top-0 left-0 z-20 mb-3 opacity-0 transition-[opacity,visibility] duration-200 ease-(--ease-out) motion-reduce:transition-none rounded-full whitespace-nowrap ${within ? 'px-3 py-1 text-sm font-extrabold text-ink' : 'px-2.5 py-0.5 text-xs font-bold text-ink-soft'}`}
    >
      <span>{`${plot.name} · Level ${plot.level}`}</span>
      {within && (
        <span className="ml-2 flex items-center gap-1">
          <CoinIcon size={14} />
          {plot.price}
        </span>
      )}
    </div>
  )
}
