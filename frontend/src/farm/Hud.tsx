import { useQuery } from '@tanstack/react-query'
import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Condition, TodayOut, WeatherNow } from '../api/types'
import { CheckIcon, ChevronIcon, ConditionIcon, WindIcon } from '../components/icons'
import { Sheet } from '../components/Sheet'
import { keysOf } from '../labels'
import { type SeasonNow, seasonLabel } from '../world/season'
import { sunPhase } from '../world/sun'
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
  const { name, today, now, choice } = props
  const night = isNight(props)
  const condition = now?.condition ?? 'unknown'
  const forecast = today?.weather
  const temperature = now?.temperature_f
  const summary =
    temperature != null
      ? `${Math.round(temperature)}°F, ${conditionLabel(choice, condition).toLowerCase()}`
      : forecast
        ? `High ${Math.round(forecast.temp_max_f)}°F, low ${Math.round(forecast.temp_min_f)}°F`
        : today
          ? 'Weather unavailable'
          : null
  return (
    <div className="glass relative flex min-w-0 items-center gap-2.5 rounded-[1.25rem] py-1.5 pr-3 pl-1.5">
      <span className={`size-10 rounded-[0.9rem] ${skyTile(night)}`}>
        <Sky choice={choice} condition={condition} night={night} size={30} />
      </span>
      <div className="grid min-w-0 leading-tight">
        <h1 className="truncate text-[1.0625rem] font-semibold">{name}</h1>
        <p className="tabular flex min-w-0 items-center gap-1.5 text-[0.8125rem] font-bold text-ink-soft">
          <span className="truncate">{summary ?? <span className="skeleton block h-3 w-28 rounded-full" />}</span>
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
  onChoose,
  onClose,
  ...props
}: ChipProps & { season: SeasonNow; onChoose: (choice: Choice) => void; onClose: () => void }) {
  const { today, now, choice } = props
  const isLive = choice === 'live'
  const night = isNight(props)
  const condition = now?.condition ?? 'unknown'
  const forecast = today?.weather
  const temperature = now?.temperature_f
  return (
    <Sheet
      title={temperature != null ? `${Math.round(temperature)}°F` : 'Weather'}
      media={
        <span className={`size-[5.5rem] rounded-[1.25rem] ${skyTile(night)}`}>
          <Sky choice={choice} condition={condition} night={night} size={60} />
        </span>
      }
      subtitle={
        <p className="text-sm font-semibold text-ink-soft">
          {condition === 'unknown' && choice !== 'windy'
            ? 'Current conditions unavailable'
            : conditionLabel(choice, condition)}
          {choice !== 'live' && ' (not live)'}
        </p>
      }
      onClose={onClose}
    >
      <fieldset className="grid gap-2.5">
        <legend className="mb-2.5 text-[0.8125rem] font-bold text-ink-soft">Weather on the farm</legend>
        <button
          type="button"
          aria-pressed={choice === 'live'}
          className={
            'pressable flex min-h-14 items-center gap-3 rounded-card p-2 pr-4 text-left ring-1 ' +
            (choice === 'live' ? 'bg-leaf-soft ring-leaf/60' : 'bg-cream ring-line shadow-chip')
          }
          onClick={() => onChoose('live')}
        >
          <span className={`size-10 rounded-[0.8rem] ${skyTile(night)}`}>
            <ConditionIcon condition={live(now, choice)} night={night} size={28} />
          </span>
          <span className="grid flex-1 leading-tight">
            <span className="font-extrabold">Live weather</span>
            <span className="text-xs font-semibold text-ink-soft">What the sky is doing at your garden now</span>
          </span>
          {choice === 'live' && <CheckIcon size={20} className="text-leaf-deep" />}
        </button>
        <div className="grid grid-cols-3 gap-2">
          {keysOf(TILE_CONDITIONS).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={option === choice}
              className={
                'pressable grid min-h-22 place-items-center content-center gap-1.5 rounded-card p-2 ring-1 ' +
                (option === choice ? 'bg-leaf-soft ring-2 ring-leaf/70' : 'bg-cream ring-line shadow-chip')
              }
              onClick={() => onChoose(option)}
            >
              <span className={`size-11 rounded-[0.8rem] ${skyTile(false)}`}>
                <Sky choice={option} condition={TILE_CONDITIONS[option]} night={false} size={32} />
              </span>
              <span className="text-[0.8125rem] leading-tight font-extrabold">{CHOICE_LABELS[option]}</span>
            </button>
          ))}
        </div>
      </fieldset>
      <dl className="divide-y divide-line rounded-card bg-cream px-3.5 ring-1 ring-line">
        {now?.wind_mph != null && <Row label="Wind" value={`${Math.round(now.wind_mph)} mph`} />}
        {isLive &&
          (forecast ? (
            <>
              <Row
                label="Today"
                value={`High ${Math.round(forecast.temp_max_f)}°F, low ${Math.round(forecast.temp_min_f)}°F`}
              />
              <Row label="Rain" value={`${forecast.precip_in.toFixed(2)} in`} />
              <Row label="Gusts" value={`${Math.round(forecast.wind_gust_mph)} mph`} />
            </>
          ) : (
            <Row label="Today" value="Forecast unavailable" />
          ))}
        <Row label="Season" value={seasonLabel(season)} />
      </dl>
      {isLive && today?.headline && <p className="rounded-card bg-sun-soft px-3.5 py-2.5 text-sm font-bold">{today.headline}</p>}
    </Sheet>
  )
}

const live = (now: WeatherNow | undefined, choice: Choice) =>
  choice === 'live' ? (now?.condition ?? 'clear') : 'partly_cloudy'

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
  'aria-pressed:text-leaf-deep hover:bg-white/50'

export function DockButton({
  icon,
  label,
  badge,
  className = '',
  ...props
}: ComponentProps<'button'> & { icon: ReactNode; label: string; badge?: number }) {
  return (
    <button type="button" {...props} className={`${dockItem} ${className}`}>
      {icon}
      <span>{label}</span>
      {badge ? (
        <span className="tabular absolute top-1 right-2 grid h-5 min-w-5 place-items-center rounded-full bg-berry px-1 text-[0.6875rem] text-white ring-2 ring-cream">
          {badge}
        </span>
      ) : null}
    </button>
  )
}

export function DockLink({ icon, label, to }: { icon: ReactNode; label: string; to: string }) {
  return (
    <Link to={to} className={dockItem}>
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
  return (
    <div
      role="radiogroup"
      aria-label="Yards"
      className="glass flex w-fit max-w-full gap-1 overflow-x-auto rounded-full p-1 lg:hidden"
      data-base-ui-swipe-ignore="x"
    >
      {yards.map(({ areaId, name }) => (
        <button
          key={areaId}
          type="button"
          role="radio"
          aria-checked={areaId === current}
          className={
            'pressable min-h-9 shrink-0 rounded-full px-3.5 text-[0.8125rem] font-extrabold whitespace-nowrap ' +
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
