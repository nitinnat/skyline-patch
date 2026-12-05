import type { TodayOut } from '../api/types'

export function WeatherBar({ weather, headline }: Pick<TodayOut, 'weather' | 'headline'>) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 bg-floor px-4 py-2">
      <p>
        {weather
          ? `High ${Math.round(weather.temp_max_f)}°F, low ${Math.round(weather.temp_min_f)}°F`
          : 'Weather unavailable'}
      </p>
      {headline && <p className="font-semibold">{headline}</p>}
    </div>
  )
}
