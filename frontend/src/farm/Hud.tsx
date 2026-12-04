import { Popover } from '@base-ui/react/popover'
import { useQuery } from '@tanstack/react-query'
import type { ComponentProps, ReactNode } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Condition, TodayOut } from '../api/types'
import { ConditionIcon } from '../components/icons'
import { sunPhase } from '../world/sun'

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

export function GardenChip({
  name,
  latitude,
  longitude,
  today,
}: {
  name: string
  latitude: number
  longitude: number
  today: TodayOut | undefined
}) {
  const now = useWeatherNow().data
  const night =
    now?.is_day === false || (now?.is_day == null && sunPhase(latitude, longitude, new Date()).phase === 'night')
  const condition = now?.condition ?? 'unknown'
  const forecast = today?.weather
  const temperature = now?.temperature_f
  const summary =
    temperature != null
      ? `${Math.round(temperature)}°F, ${CONDITION_LABELS[condition].toLowerCase()}`
      : forecast
        ? `High ${Math.round(forecast.temp_max_f)}°F, low ${Math.round(forecast.temp_min_f)}°F`
        : today
          ? 'Weather unavailable'
          : null
  return (
    <Popover.Root>
      <div className="glass relative flex min-w-0 items-center gap-2.5 rounded-[1.25rem] py-1.5 pr-4 pl-1.5">
        <span
          className={
            'grid size-10 shrink-0 place-items-center rounded-[0.9rem] bg-linear-to-b ' +
            (night ? 'from-[#2f2c63] to-[#545099]' : 'from-[#8cc7ee] to-[#d4ebf8]')
          }
        >
          <ConditionIcon condition={condition} night={night} size={30} />
        </span>
        <div className="grid min-w-0 leading-tight">
          <h1 className="truncate text-[1.0625rem] font-semibold">{name}</h1>
          <p className="tabular truncate text-[0.8125rem] font-bold text-ink-soft">
            {summary ?? <span className="skeleton block h-3 w-28 rounded-full" />}
          </p>
        </div>
        <Popover.Trigger
          aria-label="Weather details"
          className="pressable absolute inset-0 rounded-[1.25rem] focus-visible:outline-3 focus-visible:outline-coin"
        />
      </div>
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="start" className="z-50">
          <Popover.Popup
            className={
              'glass w-72 origin-(--transform-origin) rounded-[1.25rem] p-4 outline-none transition-[transform,opacity] ' +
              'duration-200 ease-(--ease-out) data-ending-style:scale-95 data-ending-style:opacity-0 ' +
              'data-ending-style:duration-150 data-starting-style:scale-95 data-starting-style:opacity-0'
            }
          >
            <div className="flex items-center gap-3">
              <span
                className={
                  'grid size-14 place-items-center rounded-[1rem] bg-linear-to-b ' +
                  (night ? 'from-[#2f2c63] to-[#545099]' : 'from-[#8cc7ee] to-[#d4ebf8]')
                }
              >
                <ConditionIcon condition={condition} night={night} size={40} />
              </span>
              <div className="leading-tight">
                <Popover.Title className="font-display text-lg font-semibold">
                  {temperature != null ? `${Math.round(temperature)}°F` : 'Weather'}
                </Popover.Title>
                <p className="text-sm font-semibold text-ink-soft">
                  {condition === 'unknown' ? 'Current conditions unavailable' : CONDITION_LABELS[condition]}
                </p>
              </div>
            </div>
            <dl className="mt-3 divide-y divide-line border-t border-line">
              {now?.wind_mph != null && <Row label="Wind now" value={`${Math.round(now.wind_mph)} mph`} />}
              {forecast ? (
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
              )}
            </dl>
            {today?.headline && (
              <p className="mt-2 rounded-[0.75rem] bg-sun-soft px-3 py-2 text-sm font-bold">{today.headline}</p>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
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
  'pressable relative grid min-w-16 place-items-center gap-0.5 rounded-[1.1rem] px-3 pt-2 pb-1.5 text-[0.6875rem] ' +
  'font-extrabold tracking-wide text-ink-soft aria-[current=page]:text-leaf-deep aria-pressed:bg-white/70 ' +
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
