import { Row } from '../components/ui'
import { moonAt, moonTimes, nextPhase, phaseName } from '../world/moon'

// The moon as it looks from his garden: waxing lit on the right north of the equator and on the left south of it.
export function MoonFace({ phase, south, size }: { phase: number; south: boolean; size: number }) {
  const turn = Math.cos(2 * Math.PI * phase)
  const terminator = 10 * Math.abs(turn)
  const mirrored = phase > 0.5 !== south
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="#36406b" />
      <path
        d={`M12 2A10 10 0 0 1 12 22A${terminator} 10 0 0 ${turn < 0 ? 1 : 0} 12 2Z`}
        fill="#f4efd8"
        transform={mirrored ? 'matrix(-1 0 0 1 24 0)' : undefined}
      />
    </svg>
  )
}

export function MoonTonight({
  latitude,
  longitude,
  timeZone,
  now = new Date(),
}: {
  latitude: number
  longitude: number
  timeZone: string
  now?: Date
}) {
  const moon = moonAt(latitude, longitude, now)
  const { rise, set } = moonTimes(latitude, longitude, now)
  const time = (at: Date | null) =>
    at ? at.toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone }) : 'Not in the next two days'
  const date = (at: Date) => at.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone })
  const name = phaseName(moon.phase)
  return (
    <section aria-labelledby="weather-moon" aria-describedby="weather-moon-note" className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-1">
        <h3 id="weather-moon" className="text-sm font-extrabold">
          The moon
        </h3>
        <p id="weather-moon-note" className="text-xs font-bold whitespace-nowrap text-ink-soft">
          The real moon over your garden
        </p>
      </div>
      <div className="rounded-card bg-cream px-3.5 ring-1 ring-line">
        <div className="flex items-center gap-3 border-b border-line py-2.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-[0.8rem] bg-linear-to-b from-[#1d2550] to-[#3b4a7e]">
            <MoonFace phase={moon.phase} south={latitude < 0} size={30} />
          </span>
          <p className="grid leading-tight">
            <span className="font-extrabold">{name}</span>
            <span className="tabular text-xs font-bold text-ink-soft">{Math.round(moon.lit * 100)}% lit</span>
          </p>
        </div>
        <dl className="divide-y divide-line">
          {[
            { label: 'Moonrise', at: rise },
            { label: 'Moonset', at: set },
          ]
            .sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity))
            .map(({ label, at }) => (
              <Row key={label} label={label} value={time(at)} />
            ))}
          {name !== 'Full moon' && <Row label="Next full moon" value={date(nextPhase(0.5, now))} />}
          {name !== 'New moon' && <Row label="Next new moon" value={date(nextPhase(0, now))} />}
        </dl>
      </div>
    </section>
  )
}
