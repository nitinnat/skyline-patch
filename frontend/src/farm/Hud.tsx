import { useQuery } from '@tanstack/react-query'
import { type ComponentProps, type MouseEvent, type ReactNode, useRef } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Condition, TodayOut, WeatherNow } from '../api/types'
import { CheckIcon, ChevronIcon, ConditionIcon, PinIcon, WindIcon } from '../components/icons'
import { type Cover, Sheet } from '../components/Sheet'
import { arrowKeys, tabStop } from '../components/ui'
import { count, keysOf } from '../labels'
import { type SeasonNow, seasonLabel } from '../world/season'
import { sunPhase } from '../world/sun'
import { DaysAhead } from './DaysAhead'
import { type Choice, CHOICE_LABELS } from './weatherChoice'

const CONDITION_LABELS: Record<Condition, string> = {
  clear: 'Clear',
  partly_cloudy: 'Partly cloudy',
  cloudy: 'Cloudy',
  fog: 'Fog',
  drizzle: 'Drizzle',
  rain: 'Rain',
  heavy_rain: 'Heavy rain',
  snow: 'Snow',
  storm: 'Storm',
  unknown: 'Weather',
}

const TEN_MINUTES = 600_000

export const useWeatherNow = () =>
  useQuery({ queryKey: ['weather-now'], queryFn: api.weatherNow, refetchInterval: TEN_MINUTES, staleTime: TEN_MINUTES })

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-sm font-semibold text-ink-soft">{label}</dt>
      <dd className="tabular text-sm font-extrabold">{value}</dd>
    </div>
  )
}

const TILE_CONDITIONS: Record<Exclude<Choice, 'live'>, string> = {
  clear: 'clear',
  cloudy: 'cloudy',
  fog: 'fog',
  drizzle: 'drizzle',
  rain: 'rain',
  heavy_rain: 'heavy_rain',
  snow: 'snow',
  storm: 'storm',
  windy: 'windy',
}

// Tall enough for the header and the way back from a chosen sky, so the farm stays in view under it.
const WEATHER_COMPACT = '17rem'

const skyTile = (night: boolean) =>
  'grid shrink-0 place-items-center bg-linear-to-b ' +
  (night ? 'from-[#2f2c63] to-[#545099]' : 'from-[#8cc7ee] to-[#d4ebf8]')

function Sky({ choice, condition, night, size }: { choice: Choice; condition: string; night: boolean; size: number }) {
  return choice === 'windy' ? (
    <WindIcon size={size * 0.8} className="text-[#3f6f9a]" />
  ) : (
    <ConditionIcon condition={condition} night={night} size={size} />
  )
}

interface ChipProps {
  name: string
  place: string | null
  latitude: number
  longitude: number
  today: TodayOut | undefined
  now: WeatherNow | undefined
  choice: Choice
}

const isNight = ({ now, latitude, longitude }: Pick<ChipProps, 'now' | 'latitude' | 'longitude'>) =>
  now?.is_day === false || (now?.is_day == null && sunPhase(latitude, longitude, new Date()).phase === 'night')

const conditionLabel = (choice: Choice, condition: Condition) =>
  choice === 'windy' ? 'Windy' : CONDITION_LABELS[condition]

export function GardenChip({ onOpen, ...props }: ChipProps & { onOpen: () => void }) {
  const { name, place, today, now, choice } = props
  const night = isNight(props)
  const condition = now?.condition ?? 'unknown'
  const forecast = today?.weather
  const temperature = now?.temperature_f
  // A chosen sky is not the town's weather, and the Not live badge needs the room.
  const town = choice === 'live' ? place?.split(',')[0] : undefined
  const sky = conditionLabel(choice, condition).toLowerCase()
  const summary =
    choice !== 'live' && now ? (
      conditionLabel(choice, condition)
    ) : temperature != null ? (
      town ? (
        <>
          {Math.round(temperature)}°F
          {/* The sky tile already shows the condition, so a narrow chip gives its room to the town. */}
          <span className="max-sm:hidden">, {sky}</span>
        </>
      ) : (
        `${Math.round(temperature)}°F, ${sky}`
      )
    ) : forecast ? (
      `High ${Math.round(forecast.temp_max_f)}°F, low ${Math.round(forecast.temp_min_f)}°F`
    ) : today ? (
      'Weather unavailable'
    ) : null
  return (
    <div className="glass relative flex min-w-0 items-center gap-2.5 rounded-[1.25rem] py-1.5 pr-3 pl-1.5">
      <span className={`size-10 rounded-[0.9rem] ${skyTile(night)}`}>
        <Sky choice={choice} condition={condition} night={night} size={30} />
      </span>
      <div className="grid min-w-0 leading-tight">
        <h1 className="truncate text-[1.0625rem] font-semibold">{name}</h1>
        <p className="tabular flex min-w-0 items-center gap-1.5 text-[0.8125rem] font-bold text-ink-soft">
          <span className="truncate">
            {summary ? (
              <>
                {summary}
                {town && ` · ${town}`}
              </>
            ) : (
              <span className="skeleton block h-3 w-28 rounded-full" />
            )}
          </span>
          {choice !== 'live' && (
            <span className="shrink-0 rounded-full bg-coin px-1.5 py-0.5 text-[0.625rem] leading-none font-extrabold tracking-wide text-ink uppercase">
              Not live
            </span>
          )}
        </p>
      </div>
      <ChevronIcon size={16} className="shrink-0 rotate-90 text-ink-soft" />
      <button
        type="button"
        aria-label="Weather details"
        className="pressable absolute inset-0 rounded-[1.25rem] focus-visible:outline-3 focus-visible:outline-coin"
        onClick={onOpen}
      />
    </div>
  )
}

export function WeatherSheet({
  season,
  place,
  onChoose,
  onLocation,
  onClose,
  onCover,
  live,
  ...props
}: ChipProps & {
  live: WeatherNow | undefined
  season: SeasonNow
  onChoose: (choice: Choice) => void
  onLocation: () => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const { today, now, choice } = props
  const isLive = choice === 'live'
  const night = isNight(props)
  const condition = now?.condition ?? 'unknown'
  const forecast = today?.weather
  const temperature = now?.temperature_f
  const liveTile = useRef<HTMLButtonElement>(null)
  return (
    <Sheet
      title={temperature != null ? `${Math.round(temperature)}°F` : 'Weather'}
      media={
        <span className={`size-14 rounded-[1rem] ${skyTile(night)}`}>
          <Sky choice={choice} condition={condition} night={night} size={40} />
        </span>
      }
      subtitle={
        <div className="grid gap-0.5 text-sm font-semibold text-ink-soft">
          <p>
            {condition === 'unknown' && choice !== 'windy'
              ? 'Current conditions unavailable'
              : conditionLabel(choice, condition)}
            {choice !== 'live' && ' (not live)'}
          </p>
          {place && (
            <p className="flex min-w-0 items-center gap-1">
              <PinIcon size={14} className="shrink-0" />
              <span className="truncate">
                <span className="max-sm:hidden">Weather for </span>
                {place}
              </span>
            </p>
          )}
        </div>
      }
      snap
      compact={WEATHER_COMPACT}
      onClose={onClose}
      onCover={onCover}
    >
      {!isLive && (
        <div className="flex items-center justify-between gap-3 rounded-card bg-coin-soft py-1.5 pr-1.5 pl-3.5 ring-1 ring-coin/40">
          <p className="min-w-0 text-sm font-bold">
            Sky preview: <span className="font-extrabold">{CHOICE_LABELS[choice]}</span>
          </p>
          <button
            type="button"
            className="pressable min-h-11 shrink-0 rounded-[0.8rem] bg-cream px-3.5 text-sm font-extrabold shadow-chip ring-1 ring-line"
            onClick={() => {
              onChoose('live')
              liveTile.current?.focus()
            }}
          >
            Back to live weather
          </button>
        </div>
      )}
      <section aria-labelledby="weather-today" aria-describedby="weather-today-note" className="grid gap-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
          <h3 id="weather-today" className="text-sm font-extrabold">
            Today
          </h3>
          <p id="weather-today-note" className="text-xs font-bold whitespace-nowrap text-ink-soft">
            {isLive ? 'The real weather' : 'The real weather, not the chosen sky'}
          </p>
        </div>
        <dl className="divide-y divide-line rounded-card bg-cream px-3.5 ring-1 ring-line">
          {live?.wind_mph != null && <Row label="Wind now" value={`${Math.round(live.wind_mph)} mph`} />}
          {forecast ? (
            <>
              <Row
                label="Forecast high and low"
                value={`High ${Math.round(forecast.temp_max_f)}°F, low tonight ${Math.round(today?.tonight_low_f ?? forecast.temp_min_f)}°F`}
              />
              <Row label="Forecast rain" value={`${forecast.precip_in.toFixed(2)} in`} />
              <Row label="Forecast gusts" value={`${Math.round(forecast.wind_gust_mph)} mph`} />
            </>
          ) : (
            <Row label="Forecast" value="Unavailable" />
          )}
          <Row label="Season" value={seasonLabel(season)} />
        </dl>
        {today?.headline && <p className="rounded-card bg-sun-soft px-3.5 py-2.5 text-sm font-bold">{today.headline}</p>}
      </section>
      <DaysAhead today={today?.day} live={isLive} />
      {/* A scrolling row as a grid item of its own collapses while the compact sheet clips the content. */}
      <div role="group" aria-labelledby="weather-sky" aria-describedby="weather-sky-note" className="min-w-0">
        <div className="mb-2 grid gap-0.5 px-1">
          <h3 id="weather-sky" className="text-sm font-extrabold">
            Sky on the farm
          </h3>
          <p id="weather-sky-note" className="text-xs font-bold text-ink-soft">
            Only changes how the farm looks and records nothing. Your quests still follow the real weather.
          </p>
        </div>
        <div
          className={
            '-mx-5 flex snap-x scroll-px-5 gap-2 overflow-x-auto px-5 pt-0.5 pb-1 [scrollbar-width:none] ' +
            'lg:mx-0 lg:grid lg:grid-cols-3 lg:overflow-visible lg:px-0'
          }
        >
          {keysOf(CHOICE_LABELS).map((option) => (
            <button
              key={option}
              ref={option === 'live' ? liveTile : undefined}
              type="button"
              aria-pressed={option === choice}
              aria-label={option === 'live' ? 'Live weather' : undefined}
              className={
                'pressable grid min-h-22 w-21 shrink-0 snap-start place-items-center content-center gap-1.5 ' +
                'rounded-card py-2.5 ring-1 lg:w-auto ' +
                (option === 'live' ? 'lg:col-span-3 lg:flex lg:min-h-0 lg:items-center lg:justify-center lg:py-2 ' : '') +
                (option === choice ? 'bg-leaf-soft ring-2 ring-leaf/70' : 'bg-cream shadow-chip ring-line')
              }
              onClick={() => onChoose(option)}
            >
              <span className={`size-11 rounded-[0.8rem] ${skyTile(option === 'live' && night)}`}>
                {option === 'live' ? (
                  <ConditionIcon condition={live?.condition ?? 'clear'} night={night} size={32} />
                ) : (
                  <Sky choice={option} condition={TILE_CONDITIONS[option]} night={false} size={32} />
                )}
              </span>
              <span className="text-[0.8125rem] leading-tight font-extrabold whitespace-nowrap">
                {CHOICE_LABELS[option]}
              </span>
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="pressable flex min-h-11 items-center gap-3 rounded-card bg-cream p-3 text-left shadow-chip ring-1 ring-line"
        onClick={onLocation}
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-[0.8rem] bg-floor text-wood">
          <PinIcon size={22} />
        </span>
        <span className="grid flex-1 leading-tight">
          <span className="font-extrabold">{place ?? 'Set location'}</span>
          <span className="text-xs font-bold text-ink-soft">
            {place ? 'Change location' : 'So the weather and seasons match your garden'}
          </span>
        </span>
        <ChevronIcon size={18} className="text-ink-soft" />
      </button>
    </Sheet>
  )
}

export function Headline({ text }: { text: string }) {
  return (
    <p className="glass-dark w-fit max-w-full truncate rounded-full px-3 py-1.5 text-[0.8125rem] font-bold text-white">
      {text}
    </p>
  )
}

const dockItem =
  'pressable relative grid min-w-16 place-items-center gap-0.5 rounded-[1.1rem] px-3 pt-2 pb-1.5 text-[0.8125rem] ' +
  'font-extrabold text-ink-soft aria-[current=page]:text-leaf-deep aria-pressed:bg-white/70 ' +
  'aria-pressed:text-leaf-deep [@media(hover:hover)_and_(pointer:fine)]:hover:bg-white/50'

// A press never leaves the focus ring on a dock item: the farm under it takes no focus, so a ring would stay put.
const noFocus = (event: MouseEvent) => event.preventDefault()

export function DockButton({
  icon,
  label,
  badge,
  className = '',
  ...props
}: ComponentProps<'button'> & { icon: ReactNode; label: string; badge?: number | 'done' }) {
  return (
    <button type="button" {...props} onMouseDown={noFocus} className={`${dockItem} ${className}`}>
      {icon}
      <span>{label}</span>
      {badge === 'done' ? (
        <span className="absolute top-1 right-2 grid size-5 place-items-center rounded-full bg-leaf-soft text-leaf-deep ring-2 ring-cream">
          <CheckIcon size={12} strokeWidth={3} />
          <span className="sr-only">, all done</span>
        </span>
      ) : badge ? (
        <span className="tabular absolute top-1 right-2 grid h-5 min-w-5 place-items-center rounded-full bg-leaf-soft px-1 text-[0.6875rem] text-ink ring-2 ring-cream">
          <span aria-hidden>{badge}</span>
          <span className="sr-only">, {count(badge, 'job')}</span>
        </span>
      ) : null}
    </button>
  )
}

export function DockLink({ icon, label, to }: { icon: ReactNode; label: string; to: string }) {
  return (
    <Link to={to} onMouseDown={noFocus} className={dockItem}>
      {icon}
      <span>{label}</span>
    </Link>
  )
}

export function Dock({ children }: { children: ReactNode }) {
  return (
    <nav aria-label="Game" className="glass pointer-events-auto flex items-stretch gap-1 rounded-[1.5rem] p-1.5">
      {children}
    </nav>
  )
}

export function YardSwitch({
  yards,
  current,
  onFocus,
}: {
  yards: { areaId: number; name: string }[]
  current: number | undefined
  onFocus: (areaId: number) => void
}) {
  const chosen = yards.findIndex(({ areaId }) => areaId === current)
  return (
    <div
      role="radiogroup"
      aria-label="Yards"
      className="glass flex w-fit max-w-full gap-1 overflow-x-auto rounded-full p-1 lg:hidden"
      data-base-ui-swipe-ignore="x"
      onKeyDown={arrowKeys('radio')}
    >
      {yards.map(({ areaId, name }, at) => (
        <button
          key={areaId}
          type="button"
          role="radio"
          aria-checked={areaId === current}
          tabIndex={tabStop(chosen, at)}
          className={
            'pressable min-h-11 shrink-0 rounded-full px-3.5 text-[0.8125rem] font-extrabold whitespace-nowrap ' +
            (areaId === current ? 'bg-leaf text-white shadow-chip' : 'text-ink-soft hover:bg-white/60')
          }
          onClick={() => onFocus(areaId)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
