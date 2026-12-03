import { type ComponentProps, type ReactNode, useState } from 'react'
import { count, keysOf } from '../labels'
import { useGardenMutation } from '../setup/useGardenMutation'

export const NOT_BLANK = '.*\\S.*'

export const andIts = (n: number, noun: string) => (n ? ` and its ${count(n, noun)}` : '')

const looks = {
  quiet: 'border-wood text-wood',
  primary: 'border-leaf bg-leaf text-paper',
  coin: 'border-ink bg-coin text-ink',
}

export function Button({
  look = 'quiet',
  className = '',
  ...props
}: ComponentProps<'button'> & { look?: keyof typeof looks }) {
  return (
    <button
      type="button"
      {...props}
      className={`min-h-11 rounded-md border-2 px-4 font-semibold disabled:opacity-50 ${looks[look]} ${className}`}
    />
  )
}

const labelClass = 'grid gap-1 text-sm font-semibold'
const controlClass = 'min-h-11 w-full rounded-md border-2 border-wood/50 bg-white px-3 text-base font-normal'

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
      <select
        className={controlClass}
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
    </label>
  )
}

export function ErrorText({ error }: { error: Error | null }) {
  return (
    error && (
      <p role="alert" className="w-full text-sm font-semibold text-red-800">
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
  const act = useGardenMutation((choice: () => Promise<void>) => choice())
  if (!asking) return <Button onClick={() => setAsking(true)}>{label}</Button>
  return (
    <div role="group" aria-label={label} className="grid w-full gap-2 rounded-md border-2 border-wood p-3">
      <p>{question}</p>
      <div className="flex flex-wrap gap-2">
        {Object.entries(choices).map(([choice, run]) => (
          <Button key={choice} disabled={act.isPending} onClick={() => act.mutate(run)}>
            {choice}
          </Button>
        ))}
        <Button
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

export function Sheet({
  title,
  close = 'Close',
  onClose,
  children,
}: {
  title: string
  close?: string
  onClose: () => void
  children: ReactNode
}) {
  return (
    <div
      className="fixed inset-0 z-10 flex items-end bg-ink/40"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      onKeyDown={(event) => event.key === 'Escape' && onClose()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="mx-auto flex max-h-[85dvh] w-full max-w-xl flex-col rounded-t-xl bg-paper"
      >
        <header className="flex items-center justify-between gap-4 p-4">
          <h3 className="text-lg font-semibold">{title}</h3>
          <Button autoFocus onClick={onClose}>
            {close}
          </Button>
        </header>
        <div className="grid gap-4 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</div>
      </section>
    </div>
  )
}
