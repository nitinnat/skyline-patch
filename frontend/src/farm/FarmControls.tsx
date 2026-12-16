import { type CSSProperties, type Ref, useEffect, useRef, useState } from 'react'
import { SoundControl } from '../audio/SoundControl'
import type { Garden, Progress, TodayOut, WeatherNow } from '../api/types'
import { CoinCounter } from '../components/CoinCounter'
import {
  BuildIcon,
  FindIcon,
  LayoutIcon,
  MinusIcon,
  OverviewIcon,
  PlusIcon,
  QuestsIcon,
  ShopIcon,
  SkyIcon,
} from '../components/icons'
import { IconButton } from '../components/ui'
import { AlbumButton } from './Album'
import { bridge } from './bridge'
import { Dock, DockButton, DockLink, GardenChip, Headline, YardSwitch } from './Hud'
import { gardenPlace } from './LocationPrompt'
import type { Choice } from './weatherChoice'

const ZOOM = 1.35

export function FarmHeader({
  ref,
  garden,
  coins,
  coinsSettled,
  progress,
  celebrating,
  today,
  now,
  choice,
  yards,
  yard,
  onWeather,
  onYard,
  ready,
  onAlbum,
  hidden = false,
}: {
  ref: Ref<HTMLElement>
  garden: Garden
  coins: number
  // Changes when the coins in flight are settled at once, so the counter shows the balance without counting up.
  coinsSettled: number
  progress: Progress
  celebrating: boolean
  today: TodayOut | undefined
  now: WeatherNow | undefined
  choice: Choice
  yards: { areaId: number; name: string }[]
  yard: number | undefined
  onWeather: () => void
  onYard: (areaId: number) => void
  ready: boolean
  onAlbum: () => void
  hidden?: boolean
}) {
  return (
    <header
      ref={ref}
      className={`pointer-events-none absolute top-0 right-safe-r left-safe-l z-20 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2 px-3 pt-[calc(var(--spacing-safe-t)+0.75rem)] transition-opacity duration-500 lg:px-5 ${hidden ? 'opacity-0' : ''}`}
    >
      <div className="pointer-events-auto grid min-w-0 justify-self-start gap-1.5">
        <GardenChip
          name={garden.name}
          place={gardenPlace(garden)}
          latitude={garden.latitude}
          longitude={garden.longitude}
          today={today}
          now={now}
          choice={choice}
          onOpen={onWeather}
        />
        {today?.headline && <Headline text={today.headline} />}
      </div>
      <div className="pointer-events-auto grid shrink-0 grid-cols-[auto_auto] items-center justify-self-end gap-2 sm:grid-cols-[auto_auto_auto]">
        <AlbumButton progress={progress} celebrating={celebrating} ready={ready} onOpen={onAlbum} />
        <CoinCounter key={coinsSettled} coins={coins} />
        <SoundControl className="glass text-ink max-sm:col-start-2 max-sm:justify-self-end" />
      </div>
      {yards.length > 1 && (
        <div className="pointer-events-auto col-span-2 lg:hidden">
          <YardSwitch yards={yards} current={yard} onFocus={onYard} />
        </div>
      )}
    </header>
  )
}

// The gap between the header's two clusters, open from the top of the screen down to the yard switch under them, when
// it shows.
export function headerGap(header: HTMLElement) {
  const [west, east, below] = Array.from(header.children, (child) => child.getBoundingClientRect())
  return { left: west.right, right: east.left, bottom: below?.height ? below.top : window.innerHeight }
}

// The bottom of the header's buttons in the column of its rightmost one, where the map controls stand under it.
export function headerEnd(header: HTMLElement) {
  const boxes = Array.from(header.querySelectorAll('button'), (button) => button.getBoundingClientRect())
  const column = Math.max(...boxes.map(({ left }) => left))
  return Math.max(0, ...boxes.filter(({ right }) => right > column).map(({ bottom }) => bottom))
}

export function FarmDock({
  wide,
  open,
  todayOpen,
  weatherOpen,
  shopOpen,
  onToday,
  onWeather,
  onShop,
  onArrange,
}: {
  wide: boolean
  open: number | undefined
  todayOpen: boolean
  weatherOpen: boolean
  shopOpen: boolean
  onToday: () => void
  onWeather: () => void
  onShop: () => void
  onArrange: () => void
}) {
  return (
    <Dock>
      {!wide && <DockButton icon={<QuestsIcon />} label="Today" badge={open === 0 ? 'done' : open} aria-pressed={todayOpen} onClick={onToday} />}
      <DockButton icon={<SkyIcon />} label="Weather" aria-pressed={weatherOpen} onClick={onWeather} />
      <DockButton icon={<ShopIcon />} label="Shop" aria-pressed={shopOpen} onClick={onShop} />
      <DockButton icon={<LayoutIcon />} label="Arrange" onClick={onArrange} />
      <DockLink icon={<BuildIcon />} label="Setup" to="/setup" />
    </Dock>
  )
}

const HOLD_MS = 450
const hoverOnly = 'hidden [@media(hover:hover)_and_(pointer:fine)]:grid'
const swap = '[grid-area:1/1] transition-[opacity,scale,filter] duration-200 ease-(--ease-out) motion-reduce:transition-opacity'

// One button frames the gardener; a second tap, or a long press, pulls back to the whole farm. Any touch on the world
// frees the view again, so the next tap finds him. Zoom is pinch and the wheel; +/- show only where a pointer hovers.
export function MapControls({ className = '', style }: { className?: string; style?: CSSProperties }) {
  const [limit, setLimit] = useState({ nearest: false, farthest: false })
  const [found, setFound] = useState(false)
  const self = useRef<HTMLDivElement>(null)
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined)
  const held = useRef(false)
  useEffect(() => bridge.on('zoom-limits', setLimit), [])
  useEffect(() => {
    const free = (event: Event) => {
      if (!(event.target instanceof Node && self.current?.contains(event.target))) setFound(false)
    }
    window.addEventListener('pointerdown', free)
    window.addEventListener('wheel', free)
    return () => {
      window.removeEventListener('pointerdown', free)
      window.removeEventListener('wheel', free)
      clearTimeout(hold.current)
    }
  }, [])
  const zoom = (ratio: number) => () => bridge.emit('zoom-by', ratio)
  const overview = () => {
    bridge.emit('overview', null)
    setFound(false)
  }
  return (
    <div ref={self} style={style} className={`pointer-events-auto grid justify-items-end gap-2 ${className}`}>
      <div className={`${hoverOnly} glass overflow-hidden rounded-full`}>
        <IconButton label="Zoom in" look="ghost" className="rounded-none" disabled={limit.nearest} onClick={zoom(1 / ZOOM)}>
          <PlusIcon size={22} />
        </IconButton>
        <span aria-hidden className="mx-2.5 h-px bg-ink/10" />
        <IconButton label="Zoom out" look="ghost" className="rounded-none" disabled={limit.farthest} onClick={zoom(ZOOM)}>
          <MinusIcon size={22} />
        </IconButton>
      </div>
      <IconButton
        label={found ? 'Whole farm' : 'Find me'}
        look="glass"
        onPointerDown={() => {
          held.current = false
          hold.current = setTimeout(() => {
            held.current = true
            overview()
          }, HOLD_MS)
        }}
        onPointerUp={() => clearTimeout(hold.current)}
        onPointerLeave={() => clearTimeout(hold.current)}
        onContextMenu={(event) => event.preventDefault()}
        onClick={() => {
          if (held.current) {
            held.current = false
            return
          }
          if (found) return overview()
          bridge.emit('find-hero', null)
          setFound(true)
        }}
      >
        <FindIcon size={22} className={`${swap} ${found ? 'scale-75 opacity-0 blur-[2px]' : ''}`} />
        <OverviewIcon size={22} className={`${swap} ${found ? '' : 'scale-75 opacity-0 blur-[2px]'}`} />
      </IconButton>
    </div>
  )
}
