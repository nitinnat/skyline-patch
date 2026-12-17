import { useEffect, useState } from 'react'
import type { Phase } from '../world/sun'
import type { Condition } from '../api/types'
import { ambience, type Scene, type SoundName, SOUNDS, sfx } from '.'
import { measure } from './measure'
import { SoundControl } from './SoundControl'

const VARIANTS: { label: string; name: SoundName; options?: Parameters<typeof sfx.play>[1] }[] = [
  ...SOUNDS.filter((name) => name !== 'step' && name !== 'door').map((name) => ({ label: name, name })),
  { label: 'step (grass)', name: 'step', options: { surface: 'grass' } },
  { label: 'step (path)', name: 'step', options: { surface: 'path' } },
  { label: 'door (shed)', name: 'door' },
  { label: 'door (shop)', name: 'door', options: { bell: true } },
]
const SCENES: (Scene | null)[] = [null, 'garden', 'farm']
const PHASES: Phase[] = ['day', 'dusk', 'night']
const CONDITIONS: Condition[] = [
  'clear',
  'partly_cloudy',
  'cloudy',
  'fog',
  'drizzle',
  'rain',
  'heavy_rain',
  'snow',
  'storm',
  'unknown',
]

type Result = Awaited<ReturnType<typeof measure>>

const chip = (on: boolean) =>
  `min-h-11 rounded-chip px-4 text-sm font-semibold ${on ? 'bg-leaf text-paper' : 'bg-white text-ink shadow-chip'}`

export default function SoundPage() {
  const [scene, setScene] = useState<Scene | null>(null)
  const [phase, setPhase] = useState<Phase>('day')
  const [condition, setCondition] = useState<Condition>('clear')
  const [wind, setWind] = useState(5)
  const [temperature, setTemperature] = useState(70)
  const [results, setResults] = useState<Record<string, Result> | null>(null)

  useEffect(() => ambience.set(scene, phase), [scene, phase])
  useEffect(
    () => ambience.setWeather({ condition, wind_mph: wind, temperature_f: temperature }),
    [condition, wind, temperature],
  )
  useEffect(() => () => ambience.set(null, 'day'), [])

  const check = async () => {
    const entries = await Promise.all(
      VARIANTS.map(async ({ label, name, options }) => [label, await measure(name, options)] as const),
    )
    setResults(Object.fromEntries(entries))
  }

  return (
    <div className="min-h-dvh bg-paper px-4 py-4 text-ink">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-semibold">Sounds</h1>
        <SoundControl className="bg-white text-wood shadow-chip" />
      </div>
      <p className="mt-1 text-sm text-ink-soft">Every sound is made in code. Tap one to hear it.</p>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {VARIANTS.map(({ label, name, options }) => (
          <button
            key={label}
            type="button"
            data-sound={label}
            className="min-h-14 rounded-card bg-white px-3 font-semibold shadow-card active:scale-97"
            onClick={() => sfx.play(name, options)}
          >
            {label}
          </button>
        ))}
      </div>
      <h2 className="mt-6 font-semibold">Ambience</h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {SCENES.map((option) => (
          <button
            key={option ?? 'off'}
            type="button"
            className={chip(scene === option)}
            onClick={() => setScene(option)}
          >
            {option ?? 'off'}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        {PHASES.map((option) => (
          <button key={option} type="button" className={chip(phase === option)} onClick={() => setPhase(option)}>
            {option}
          </button>
        ))}
      </div>
      <h2 className="mt-6 font-semibold">Weather</h2>
      <p className="mt-1 text-sm text-ink-soft">Plays under the ambience, so pick a scene first.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {CONDITIONS.map((option) => (
          <button
            key={option}
            type="button"
            className={chip(condition === option)}
            onClick={() => setCondition(option)}
          >
            {option.replace('_', ' ')}
          </button>
        ))}
      </div>
      <label className="mt-3 grid max-w-sm gap-1 text-sm font-semibold">
        Wind {wind} mph
        <input
          type="range"
          min={0}
          max={40}
          value={wind}
          className="h-11 accent-leaf"
          onChange={(event) => setWind(event.target.valueAsNumber)}
        />
      </label>
      <label className="mt-3 grid max-w-sm gap-1 text-sm font-semibold">
        Temperature {temperature} °F
        <input
          type="range"
          min={20}
          max={95}
          value={temperature}
          className="h-11 accent-leaf"
          onChange={(event) => setTemperature(event.target.valueAsNumber)}
        />
      </label>
      <h2 className="mt-6 font-semibold">Offline check</h2>
      <p className="mt-1 text-sm text-ink-soft">Renders each sound silently at full volume.</p>
      <button type="button" data-check className={`mt-2 ${chip(false)}`} onClick={check}>
        Check every sound
      </button>
      {results && (
        <table className="mt-3 text-sm tabular-nums">
          <thead>
            <tr className="text-left">
              <th className="pr-4">Sound</th>
              <th className="pr-4">Peak</th>
              <th className="pr-4">RMS</th>
              <th>Seconds</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(results).map(([label, { peak, rms, seconds }]) => (
              <tr key={label}>
                <td className="pr-4">{label}</td>
                <td className="pr-4">{peak.toFixed(3)}</td>
                <td className="pr-4">{rms.toFixed(4)}</td>
                <td>{seconds.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}
