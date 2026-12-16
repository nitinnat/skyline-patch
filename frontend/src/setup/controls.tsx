import type { ReactNode } from 'react'
import type { Sun } from '../api/types'
import { MinusIcon, PlusIcon } from '../components/icons'
import { play } from '../components/sound'
import { raised } from '../components/ui'
import { keysOf, SUN_LABELS } from '../labels'

const legend = 'mb-1.5 text-[0.8125rem] font-bold text-ink-soft'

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
      <div className="flex flex-wrap gap-0.5 rounded-[0.875rem] bg-ink/[0.05] p-1">
        {keysOf(options).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === value}
            disabled={disabled}
            className={
              'pressable min-h-10 flex-auto rounded-[0.625rem] px-3 text-sm font-bold disabled:opacity-50 ' +
              'transition-[background-color,color,box-shadow] duration-150 ease-out ' +
              (option === value ? `${raised} text-leaf-deep` : 'text-ink-soft hover:text-ink')
            }
            onClick={() => {
              if (option !== value) play('toggle')
              onChange(option)
            }}
          >
            {options[option]}
          </button>
        ))}
      </div>
    </Group>
  )
}

const round = `pressable grid size-11 place-items-center rounded-full text-ink disabled:opacity-40 ${raised}`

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
      <div className="flex w-fit items-center gap-1 rounded-full bg-ink/[0.05] p-1">
        <button
          type="button"
          aria-label={less}
          className={round}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
        >
          <MinusIcon size={18} />
        </button>
        <output aria-live="polite" className="tabular min-w-16 text-center text-lg font-extrabold">
          {value} ft
        </output>
        <button
          type="button"
          aria-label={more}
          className={round}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
        >
          <PlusIcon size={18} />
        </button>
      </div>
    </Group>
  )
}

const ROSE: (Sun | null)[] = ['NW', 'N', 'NE', 'W', null, 'E', 'SW', 'S', 'SE']

export function Compass({
  label = 'Faces',
  value,
  onChange,
}: {
  label?: string
  value: Sun
  onChange: (value: Sun) => void
}) {
  return (
    <Group label={label}>
      <div className="relative grid w-fit grid-cols-3 gap-1 rounded-full bg-radial from-cream to-floor p-2 ring-1 ring-line">
        {ROSE.map((sun) =>
          sun ? (
            <button
              key={sun}
              type="button"
              aria-label={SUN_LABELS[sun]}
              aria-pressed={sun === value}
              className={
                'pressable grid size-11 place-items-center rounded-full text-[0.8125rem] font-extrabold ' +
                (sun === value ? 'bg-leaf text-white shadow-chip' : 'text-ink-soft hover:bg-white/70')
              }
              onClick={() => {
                if (sun !== value) play('toggle')
                onChange(sun)
              }}
            >
              {sun}
            </button>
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
