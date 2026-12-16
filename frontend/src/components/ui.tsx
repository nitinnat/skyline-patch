import { type ComponentProps, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { keysOf } from '../labels'
import { useGardenMutation } from '../setup/useGardenMutation'
import { ChevronIcon, SearchIcon } from './icons'
import { play } from './sound'

export const NOT_BLANK = '.*\\S.*'

export const looks = {
  quiet: 'bg-cream text-ink shadow-chip ring-1 ring-line hover:bg-white',
  primary:
    'bg-linear-to-b from-[#4f9562] to-leaf-deep text-white ring-1 ring-leaf-deep/60 ' +
    'shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_2px_0_#21452a,0_6px_14px_rgb(43_92_56/0.28)] ' +
    'active:shadow-[inset_0_1px_0_rgb(255_255_255/0.2),0_1px_0_#21452a,0_2px_6px_rgb(43_92_56/0.24)]',
  coin:
    'bg-linear-to-b from-[#ffd76a] to-[#eba92b] text-[#4a3205] ring-1 ring-coin-deep/50 ' +
    'shadow-[inset_0_1px_0_rgb(255_255_255/0.55),0_2px_0_#a8730f,0_6px_14px_rgb(185_129_26/0.28)]',
  ghost: 'text-ink-soft hover:bg-line',
  danger: 'bg-cream text-berry shadow-chip ring-1 ring-berry/25 hover:bg-white',
}

const sizes = {
  md: 'min-h-11 rounded-[0.875rem] px-4 text-[0.9375rem]',
  lg: 'min-h-14 rounded-[1.125rem] px-5 text-[1.0625rem]',
  sm: 'min-h-11 rounded-[0.75rem] px-3 text-sm',
}

export type Look = keyof typeof looks

export function Button({
  look = 'quiet',
  size = 'md',
  className = '',
  ...props
}: ComponentProps<'button'> & { look?: Look; size?: keyof typeof sizes }) {
  return (
    <button
      type="button"
      {...props}
      className={
        'pressable inline-flex items-center justify-center gap-2 font-bold whitespace-nowrap ' +
        `disabled:pointer-events-none disabled:opacity-45 ${sizes[size]} ${looks[look]} ${className}`
      }
    />
  )
}

export function IconButton({
  label,
  look = 'quiet',
  className = '',
  children,
  ...props
}: ComponentProps<'button'> & { label: string; look?: 'quiet' | 'glass' | 'ghost' }) {
  const skin = {
    quiet: 'bg-cream text-ink shadow-chip ring-1 ring-line',
    glass: 'glass text-ink',
    ghost: 'text-ink-soft hover:bg-line',
  }[look]
  return (
    <button
      type="button"
      aria-label={label}
      {...props}
      className={`pressable grid size-11 shrink-0 place-items-center rounded-full disabled:opacity-45 ${skin} ${className}`}
    >
      {children}
    </button>
  )
}

const labelClass = 'grid gap-1.5 text-[0.8125rem] font-bold text-ink-soft'
// Fields are quiet fills that draw their edge inside, so no scroll container can clip it.
export const controlClass =
  'min-h-12 w-full rounded-[0.75rem] bg-ink/[0.045] px-3.5 text-base font-semibold text-ink outline-none ' +
  'transition-[background-color,box-shadow] duration-150 ease-out placeholder:font-normal placeholder:text-ink-soft/60 ' +
  'hover:bg-ink/[0.065] focus:bg-cream focus:shadow-[inset_0_0_0_1.5px_var(--color-leaf),0_1px_2px_rgb(47_37_32/0.06)]'

// The chosen option of a segmented track: a cream surface lifted off the fill.
export const raised = 'bg-cream shadow-[0_1px_2px_rgb(47_37_32/0.12),0_0_0_0.5px_rgb(47_37_32/0.08)]'

export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className={labelClass}>
      {label}
      <input {...props} className={controlClass} />
    </label>
  )
}

export function SearchField({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="relative grid">
      <span className="sr-only">{label}</span>
      <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-ink-soft/70" />
      <input type="search" autoComplete="off" enterKeyHint="search" {...props} className={`${controlClass} pl-10`} />
    </label>
  )
}

export function Select<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string
  value: T
  options: Record<T, string>
  disabled?: boolean
  onChange: (value: T) => void
}) {
  const values = keysOf(options)
  return (
    <label className={labelClass}>
      {label}
      <span className="relative">
        <select
          className={`${controlClass} appearance-none pr-10 disabled:opacity-50`}
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(values[event.target.selectedIndex])}
        >
          {values.map((option) => (
            <option key={option} value={option}>
              {options[option]}
            </option>
          ))}
        </select>
        <ChevronIcon size={18} className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 rotate-90" />
      </span>
    </label>
  )
}

const STEPS = new Map([
  ['ArrowRight', 1],
  ['ArrowDown', 1],
  ['ArrowLeft', -1],
  ['ArrowUp', -1],
])

// What a radiogroup or tablist promises the keyboard: the arrow keys, Home and End move through its options, round
// the ends, and choose the one they land on.
export const arrowKeys = (role: 'radio' | 'tab') => (event: KeyboardEvent<HTMLElement>) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return
  const options = [...event.currentTarget.querySelectorAll<HTMLElement>(`[role="${role}"]:not(:disabled)`)]
  const at = options.findIndex((option) => option === document.activeElement)
  const step = STEPS.get(event.key)
  const to = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1 : step ? (at + step + options.length) % options.length : -1
  if (at < 0 || to < 0) return
  event.preventDefault()
  options[to].focus()
  options[to].click()
}

// One option of such a group is in the Tab order: the chosen one, or the first while none is.
export const tabStop = (chosen: number, at: number) => (at === Math.max(chosen, 0) ? 0 : -1)

export function Segmented<T extends string>({
  label,
  value,
  options,
  icon,
  disabled,
  onChange,
}: {
  label: string
  value: T
  options: Record<T, string>
  icon?: (option: T) => ReactNode
  disabled?: boolean
  onChange: (value: T) => void
}) {
  const values = keysOf(options)
  const index = values.indexOf(value)
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className="relative grid rounded-[0.875rem] bg-ink/[0.05] p-1"
      style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}
      onKeyDown={arrowKeys('radio')}
    >
      <span
        aria-hidden
        className={
          `absolute top-1 bottom-1 left-1 rounded-[0.625rem] ${raised} ` +
          'transition-transform duration-[420ms] ease-(--ease-spring) motion-reduce:transition-none'
        }
        style={{ width: `calc((100% - 0.5rem) / ${values.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {values.map((option, at) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          tabIndex={tabStop(index, at)}
          aria-label={options[option]}
          disabled={disabled}
          className={
            'pressable relative grid place-items-center content-center gap-0.5 rounded-[0.625rem] px-1 ' +
            (icon ? 'min-h-14 text-[0.6875rem] ' : 'min-h-11 text-[0.8125rem] ') +
            'leading-tight font-bold disabled:opacity-60 ' +
            (option === value ? 'text-leaf-deep' : 'text-ink-soft')
          }
          onClick={() => {
            if (option === value) return
            play('toggle')
            onChange(option)
          }}
        >
          {icon?.(option)}
          <span aria-hidden className="line-clamp-1">
            {options[option].split(' ')[0]}
          </span>
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  icon,
  onChange,
}: {
  label: string
  hint?: string
  checked: boolean
  disabled?: boolean
  icon?: ReactNode
  onChange: (checked: boolean) => void
}) {
  const hintId = useId()
  return (
    <div className="grid gap-1">
      <label
        className={
          'flex min-h-14 cursor-pointer items-center gap-3 rounded-card bg-ink/[0.045] px-3.5 py-2 ' +
          'has-disabled:cursor-default has-disabled:opacity-60'
        }
      >
        {icon}
        <span className="grid flex-1">
          <span className="font-bold">{label}</span>
          {hint && (
            <span id={hintId} className="text-sm text-ink-soft">
              {hint}
            </span>
          )}
        </span>
        <input
          type="checkbox"
          role="switch"
          aria-label={label}
          className="peer sr-only"
          aria-describedby={hint ? hintId : undefined}
          checked={checked}
          disabled={disabled}
          onChange={(event) => {
            play('toggle')
            onChange(event.target.checked)
          }}
        />
        <span
          aria-hidden
          className={
            'relative h-8 w-13 shrink-0 rounded-full bg-ink/15 transition-colors duration-200 peer-checked:bg-leaf ' +
            'peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-coin ' +
            'after:absolute after:top-1 after:left-1 after:size-6 after:rounded-full after:bg-white ' +
            'after:shadow-[0_1px_3px_rgb(0_0_0/0.25)] after:transition-transform after:duration-300 ' +
            'after:ease-(--ease-spring) peer-checked:after:translate-x-5 motion-reduce:after:transition-none'
          }
        />
      </label>
    </div>
  )
}

// A whole card that closes on any press says so in the device's own word.
export function CloseHint() {
  return (
    <span className="justify-self-center text-xs font-bold text-ink-soft/80">
      <span className="pointer-fine:hidden">Tap</span>
      <span className="hidden pointer-fine:inline">Click</span> anywhere to close
    </span>
  )
}

export function ErrorText({ error }: { error: Error | null }) {
  return (
    error && (
      <p
        role="alert"
        className="flex w-full items-start gap-2 rounded-[0.75rem] bg-berry/8 px-3 py-2 text-sm font-semibold text-berry"
      >
        <span aria-hidden className="mt-1.5 size-1.5 shrink-0 rounded-full bg-berry" />
        {error.message}
      </p>
    )
  )
}

// `quiet` asks as `primary` does, from a button that does not compete with the one beside it.
const ASKING = { danger: 'bg-berry/6 ring-berry/20', primary: 'bg-leaf/8 ring-leaf/25', quiet: 'bg-leaf/8 ring-leaf/25' }

export function Confirm({
  label,
  question,
  choices,
  look = 'danger',
}: {
  label: string
  question: string
  choices: Record<string, () => Promise<void>>
  look?: keyof typeof ASKING
}) {
  const [asking, setAsking] = useState(false)
  const asked = useRef<HTMLDivElement>(null)
  const act = useGardenMutation((choice: () => Promise<void>) => choice())
  useEffect(() => {
    if (asking) asked.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [asking])
  if (!asking)
    return (
      <Button look={look} onClick={() => setAsking(true)}>
        {label}
      </Button>
    )
  return (
    <div
      ref={asked}
      role="group"
      aria-label={label}
      className={`grid w-full gap-3 rounded-card p-3.5 ring-1 ${ASKING[look]}`}
    >
      <p className="font-semibold">{question}</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(choices).map(([choice, run]) => (
          <Button
            key={choice}
            look={look === 'quiet' ? 'primary' : look}
            disabled={act.isPending}
            onClick={() => {
              if (look === 'danger') play('remove')
              act.mutate(run)
            }}
          >
            {choice}
          </Button>
        ))}
        <Button
          look="ghost"
          disabled={act.isPending}
          onClick={() => {
            act.reset()
            setAsking(false)
          }}
        >
          Cancel
        </Button>
      </div>
      <ErrorText error={act.error} />
    </div>
  )
}

const WIDE = '(min-width: 1024px)'

export const canHover = () => window.matchMedia('(hover: hover)').matches

const subscribe = (change: () => void) => {
  const query = window.matchMedia(WIDE)
  query.addEventListener('change', change)
  return () => query.removeEventListener('change', change)
}

export const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches)

export function Pill({ className = '', children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs leading-none font-bold ${className}`}
    >
      {children}
    </span>
  )
}

export function Card({ className = '', children, ...props }: ComponentProps<'section'>) {
  return (
    <section {...props} className={`rounded-card bg-cream p-4 shadow-card ring-1 ring-line ${className}`}>
      {children}
    </section>
  )
}

// A label and its value in a <dl>.
export function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-sm font-semibold text-ink-soft">{label}</dt>
      <dd className="tabular text-sm font-extrabold">{value}</dd>
    </div>
  )
}
