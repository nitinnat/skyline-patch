import { type Ref, useEffect, useState } from 'react'
import { SoundControl } from '../audio/SoundControl'
import type { Garden, Progress, TodayOut, WeatherNow } from '../api/types'
import { CoinCounter } from '../components/CoinCounter'
import {
  BuildIcon,
  FindIcon,
  GuideIcon,
  LayoutIcon,
  MinusIcon,
  OverviewIcon,
  PlusIcon,
  QuestsIcon,
  ShopIcon,
  SkyIcon,
} from '../components/icons'
import { IconButton } from '../components/ui'
import { bridge } from './bridge'
import { Dock, DockButton, DockLink, GardenChip, Headline, YardSwitch } from './Hud'
import { LevelBadge } from './Level'
import type { Choice } from './weatherChoice'

const ZOOM = 1.35

export function FarmHeader({
  ref,
  garden,
  coins,
  progress,
  celebrating,
  today,
  now,
  choice,
  yards,
  yard,
  onWeather,
  onYard,
  onLevel,
  onGuide,
  hidden = false,
}: {
  ref: Ref<HTMLElement>
  garden: Garden
  coins: number
  progress: Progress
  celebrating: boolean
  today: TodayOut | undefined
  now: WeatherNow | undefined
  choice: Choice
  yards: { areaId: number; name: string }[]
  yard: number | undefined
  onWeather: () => void
  onYard: (areaId: number) => void
  onLevel: () => void
  onGuide: () => void
  hidden?: boolean
}) {
  return (
    <header
      ref={ref}
      className={`pointer-events-none absolute top-0 right-safe-r left-safe-l z-20 flex items-start justify-between gap-2 px-3 pt-[calc(var(--spacing-safe-t)+0.75rem)] transition-opacity duration-500 lg:px-5 ${hidden ? 'opacity-0' : ''}`}
    >
      <div className="pointer-events-auto grid min-w-0 gap-1.5">
        <GardenChip
          name={garden.name}
          latitude={garden.latitude}
          longitude={garden.longitude}
          today={today}
          now={now}
          choice={choice}
          onOpen={onWeather}
        />
        {today?.headline && <Headline text={today.headline} />}
        {yards.length > 1 && <YardSwitch yards={yards} current={yard} onFocus={onYard} />}
      </div>
      <div className="pointer-events-auto grid shrink-0 grid-cols-[auto_auto] items-center gap-2 sm:grid-cols-[auto_auto_auto_auto]">
        <LevelBadge progress={progress} celebrating={celebrating} onOpen={onLevel} />
        <CoinCounter coins={coins} />
        <IconButton label="Field guide" look="glass" onClick={onGuide}>
          <GuideIcon size={22} />
        </IconButton>
        <SoundControl className="glass text-ink max-sm:col-start-2 max-sm:justify-self-end" />
      </div>
    </header>
  )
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
  open: number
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
      {!wide && <DockButton icon={<QuestsIcon />} label="Today" badge={open} aria-pressed={todayOpen} onClick={onToday} />}
      <DockButton icon={<SkyIcon />} label="Weather" aria-pressed={weatherOpen} onClick={onWeather} />
      <DockButton icon={<ShopIcon />} label="Shop" aria-pressed={shopOpen} onClick={onShop} />
      <DockButton icon={<LayoutIcon />} label="Arrange" onClick={onArrange} />
      <DockLink icon={<BuildIcon />} label="Setup" to="/setup" />
    </Dock>
  )
}

export function ViewControls() {
  const [limit, setLimit] = useState({ nearest: false, farthest: false })
  useEffect(() => bridge.on('zoom-limits', setLimit), [])
  const zoom = (ratio: number) => () => bridge.emit('zoom-by', ratio)
  return (
    <div className="pointer-events-auto absolute top-1/2 right-[calc(var(--spacing-safe-r)+0.75rem)] z-10 grid -translate-y-1/2 gap-2">
      <IconButton label="Zoom in" look="glass" disabled={limit.nearest} onClick={zoom(1 / ZOOM)}>
        <PlusIcon size={22} />
      </IconButton>
      <IconButton label="Zoom out" look="glass" disabled={limit.farthest} onClick={zoom(ZOOM)}>
        <MinusIcon size={22} />
      </IconButton>
      <IconButton label="Overview" look="glass" onClick={() => bridge.emit('overview', null)}>
        <OverviewIcon size={22} />
      </IconButton>
      <IconButton label="Find me" look="glass" onClick={() => bridge.emit('find-hero', null)}>
        <FindIcon size={22} />
      </IconButton>
    </div>
  )
}
