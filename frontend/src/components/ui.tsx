import { Drawer } from '@base-ui/react/drawer'
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { count, keysOf } from '../labels'
import { useGardenMutation } from '../setup/useGardenMutation'
import { ChevronIcon, CloseIcon } from './icons'
import { play } from './sound'

export const NOT_BLANK = '.*\\S.*'

export const andIts = (n: number, noun: string) => (n ? ` and its ${count(n, noun)}` : '')

const looks = {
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
  sm: 'min-h-9 rounded-[0.75rem] px-3 text-sm',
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
const controlClass =
  'min-h-12 w-full rounded-[0.875rem] bg-cream px-3.5 text-base font-semibold text-ink ring-1 ring-line ' +
  'shadow-[inset_0_1px_2px_rgb(47_37_32/0.06)] outline-none transition-[box-shadow] duration-150 ' +
  'placeholder:font-normal placeholder:text-ink-soft/60 focus:ring-2 focus:ring-leaf/60'

export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className={labelClass}>
      {label}
      <input {...props} className={controlClass} />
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
      className="relative grid rounded-[1rem] bg-ink/[0.06] p-1"
      style={{ gridTemplateColumns: `repeat(${values.length}, minmax(0, 1fr))` }}
    >
      <span
        aria-hidden
        className={
          'absolute top-1 bottom-1 left-1 rounded-[0.8rem] bg-cream shadow-chip ring-1 ring-line ' +
          'transition-transform duration-[420ms] ease-(--ease-spring) motion-reduce:transition-none'
        }
        style={{ width: `calc((100% - 0.5rem) / ${values.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {values.map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={option === value}
          aria-label={options[option]}
          disabled={disabled}
          className={
            'pressable relative grid min-h-14 place-items-center content-center gap-0.5 rounded-[0.8rem] px-1 ' +
            'text-[0.6875rem] leading-tight font-bold disabled:opacity-60 ' +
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
          'flex min-h-14 cursor-pointer items-center gap-3 rounded-card bg-cream px-3.5 py-2 ring-1 ring-line ' +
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

export function Confirm({
  label,
  question,
  choices,
}: {
  label: string
  question: string
  choices: Record<string, () => Promise<void>>
}) {
  const [asking, setAsking] = useState(false)
  const question_ = useRef<HTMLDivElement>(null)
  const act = useGardenMutation((choice: () => Promise<void>) => choice())
  useEffect(() => {
    if (asking) question_.current?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [asking])
  if (!asking)
    return (
      <Button look="danger" onClick={() => setAsking(true)}>
        {label}
      </Button>
    )
  return (
    <div
      role="group"
      aria-label={label}
      className="grid w-full gap-3 rounded-card bg-berry/6 p-3.5 ring-1 ring-berry/20"
    >
      <p className="font-semibold">{question}</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(choices).map(([choice, run]) => (
          <Button
            key={choice}
            look="danger"
            disabled={act.isPending}
            onClick={() => {
              play('remove')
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

const subscribe = (change: () => void) => {
  const query = window.matchMedia?.(WIDE)
  query?.addEventListener('change', change)
  return () => query?.removeEventListener('change', change)
}

export const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia?.(WIDE).matches ?? false)

export function SheetHeader({
  title,
  media,
  subtitle,
  close,
}: {
  title: string
  media?: ReactNode
  subtitle?: ReactNode
  close: string
}) {
  return (
    <header className="flex items-start gap-3.5 px-5 pt-2 pb-4 lg:pt-5">
      {media}
      <div className="grid min-w-0 flex-1 gap-1.5 pt-1">
        <Drawer.Title className="font-display text-[1.5rem] leading-[1.1] font-semibold text-balance">
          {title}
        </Drawer.Title>
        {subtitle}
      </div>
      <Drawer.Close
        aria-label={close}
        className="pressable -mr-1 grid size-11 shrink-0 place-items-center rounded-full bg-ink/[0.06] text-ink-soft"
      >
        <CloseIcon size={20} />
      </Drawer.Close>
    </header>
  )
}

const SNAPS = [0.34, 0.62, 1]
const DIP_MS = 1700

export function Sheet({
  title,
  close = 'Close',
  media,
  subtitle,
  snap = false,
  dip = 0,
  onClose,
  children,
}: {
  title: string
  close?: string
  media?: ReactNode
  subtitle?: ReactNode
  snap?: boolean
  dip?: number
  onClose: () => void
  children: ReactNode
}) {
  const [open, setOpen] = useState(true)
  const [point, setPoint] = useState<number | string | null>(SNAPS[1])
  const resting = useRef(point)
  const wide = useWide()
  const snapping = snap && !wide
  useEffect(() => {
    if (!dip || !snapping) return
    const back = resting.current === SNAPS[0] ? SNAPS[1] : resting.current
    setPoint(SNAPS[0])
    const timer = setTimeout(() => setPoint(back), DIP_MS)
    return () => clearTimeout(timer)
  }, [dip, snapping])
  useEffect(() => {
    if (point !== SNAPS[0]) resting.current = point
  }, [point])
  return (
    <Drawer.Root
      open={open}
      modal="trap-focus"
      snapPoints={snapping ? SNAPS : undefined}
      snapPoint={snapping ? point : undefined}
      onSnapPointChange={snapping ? setPoint : undefined}
      swipeDirection={wide ? 'right' : 'down'}
      onOpenChange={(next) => {
        if (next) return
        play('close')
        setOpen(false)
      }}
      onOpenChangeComplete={(next) => next || onClose()}
    >
      <Drawer.Portal>
        <Drawer.Backdrop
          className={
            'fixed inset-0 z-40 bg-[#1d1511] opacity-[calc(0.32*(1-var(--drawer-swipe-progress)))] ' +
            'transition-opacity duration-[450ms] ease-(--ease-drawer) data-ending-style:opacity-0 ' +
            'data-starting-style:opacity-0 data-swiping:duration-0 lg:opacity-[calc(0.16*(1-var(--drawer-swipe-progress)))] ' +
            'data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)]'
          }
        />
        <Drawer.Viewport className="fixed inset-0 z-40 flex items-end justify-center lg:items-stretch lg:justify-end lg:p-3">
          <Drawer.Popup
            className={
              'relative flex max-h-[92dvh] w-full max-w-xl flex-col rounded-t-sheet bg-paper text-ink outline-none ' +
              'shadow-[0_-1px_0_rgb(255_255_255/0.8)_inset,0_-12px_40px_rgb(30_22_18/0.22)] ' +
              '[transform:translateY(calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)))] ' +
              '[padding-bottom:max(0px,calc(var(--drawer-snap-point-offset,0px)+var(--drawer-swipe-movement-y)))] ' +
              'transition-[transform,padding] duration-[450ms] ' +
              'ease-(--ease-drawer) data-swiping:select-none data-swiping:duration-0 ' +
              'data-starting-style:[transform:translateY(100%)] data-ending-style:[transform:translateY(100%)] ' +
              'data-ending-style:duration-[calc(var(--drawer-swipe-strength)*400ms)] ' +
              'lg:max-h-none lg:w-[27rem] lg:rounded-panel lg:shadow-[0_24px_60px_rgb(30_22_18/0.28)] ' +
              'lg:[transform:translateX(var(--drawer-swipe-movement-x))] ' +
              'lg:data-starting-style:[transform:translateX(calc(100%+1rem))] ' +
              'lg:data-ending-style:[transform:translateX(calc(100%+1rem))] ' +
              'motion-reduce:transition-opacity motion-reduce:data-starting-style:opacity-0 ' +
              'motion-reduce:data-ending-style:opacity-0'
            }
          >
            <div aria-hidden className="mx-auto mt-2.5 mb-1 h-1.5 w-10 shrink-0 rounded-full bg-ink/15 lg:hidden" />
            <SheetHeader title={title} media={media} subtitle={subtitle} close={close} />
            <Drawer.Content
              className={
                'grid min-h-0 flex-1 content-start gap-4 overflow-y-auto overscroll-contain px-5 ' +
                'pb-[calc(1.5rem+env(safe-area-inset-bottom))]'
              }
            >
              {children}
            </Drawer.Content>
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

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
