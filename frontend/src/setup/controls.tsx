import type { ReactNode } from 'react'
import type { Sun } from '../api/types'
import { Button } from '../components/ui'
import { keysOf, SUN_LABELS } from '../labels'

const legend = 'mb-1 text-sm font-semibold'

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0">
      <legend className={legend}>{label}</legend>
      {children}
    </fieldset>
  )
}

export function Chips<T extends string>({
  label,
  options,
  value,
  disabled,
  onChange,
}: {
  label: string
  options: Record<T, string>
  value: T
  disabled?: boolean
  onChange: (value: T) => void
}) {
  return (
    <Group label={label}>
      <div className="flex flex-wrap gap-2">
        {keysOf(options).map((option) => (
          <Button
            key={option}
            look={option === value ? 'primary' : 'quiet'}
            aria-pressed={option === value}
            disabled={disabled}
            className="rounded-full! px-3! text-sm"
            onClick={() => onChange(option)}
          >
            {options[option]}
          </Button>
        ))}
      </div>
    </Group>
  )
}

const round = 'size-11 rounded-full! px-0! text-xl'

export function Stepper({
  label,
  less,
  more,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  less: string
  more: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  return (
    <Group label={label}>
      <div className="flex items-center gap-2">
        <Button aria-label={less} className={round} disabled={value <= min} onClick={() => onChange(value - 1)}>
          −
        </Button>
        <output aria-live="polite" className="min-w-14 text-center text-lg font-semibold tabular-nums">
          {value} ft
        </output>
        <Button aria-label={more} className={round} disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </Button>
      </div>
    </Group>
  )
}

const ROSE: (Sun | null)[] = ['NW', 'N', 'NE', 'W', null, 'E', 'SW', 'S', 'SE']

export function Compass({ value, onChange }: { value: Sun; onChange: (value: Sun) => void }) {
  return (
    <Group label="Faces">
      <div className="grid w-fit grid-cols-3 gap-1 rounded-full bg-wood/5 p-2">
        {ROSE.map((sun) =>
          sun ? (
            <Button
              key={sun}
              aria-label={SUN_LABELS[sun]}
              aria-pressed={sun === value}
              look={sun === value ? 'primary' : 'quiet'}
              className={`size-11 rounded-full! px-0! text-sm ${sun === value ? '' : 'border-transparent!'}`}
              onClick={() => onChange(sun)}
            >
              {sun}
            </Button>
          ) : (
            <span key="centre" aria-hidden className="grid size-11 place-items-center">
              <span className="size-2.5 rounded-full bg-wood" />
            </span>
          ),
        )}
      </div>
    </Group>
  )
}
