import { useId, useState } from 'react'
import { MinusIcon, PlusIcon } from '../components/icons'
import { Button } from '../components/ui'

export const MOST = 999

const round =
  'pressable grid size-11 shrink-0 place-items-center rounded-full bg-cream text-ink shadow-chip ring-1 ring-line disabled:opacity-40'

// How many fruit a pick took: stepped or typed, from 1 to 999. The other choice leaves the amount unsaid.
export function HowMany({
  question,
  start = 1,
  other,
  disabled,
  onSave,
  onOther,
}: {
  question: string
  start?: number
  other: string
  disabled?: boolean
  onSave: (count: number) => void
  onOther: () => void
}) {
  const label = useId()
  const limit = useId()
  const [count, setCount] = useState(String(start))
  const value = Number(count)
  const valid = Number.isInteger(value) && value >= 1 && value <= MOST
  const over = value > MOST
  const step = (by: number) => setCount(String(Math.min(MOST, Math.max(1, (valid ? value : start) + by))))
  return (
    <form
      aria-labelledby={label}
      className="grid gap-2.5 rounded-card bg-cream/80 p-3 ring-1 ring-line animate-[fade-in_160ms_var(--ease-out)_both] motion-reduce:animate-none"
      onSubmit={(event) => {
        event.preventDefault()
        if (valid) onSave(value)
      }}
    >
      <p id={label} className="text-[0.9375rem] font-bold">
        {question}
      </p>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-full bg-ink/[0.05] p-1">
          <button type="button" aria-label="One fewer" className={round} disabled={!valid || value <= 1} onClick={() => step(-1)}>
            <MinusIcon size={18} />
          </button>
          <input
            aria-labelledby={label}
            inputMode="numeric"
            pattern="[0-9]*"
            aria-invalid={over}
            aria-describedby={over ? limit : undefined}
            value={count}
            onChange={(event) => setCount(event.target.value.replace(/\D/g, ''))}
            onFocus={(event) => event.target.select()}
            // Safari undoes that selection as the tap or click that focused the box ends.
            onMouseUp={(event) => event.preventDefault()}
            className="tabular h-11 max-w-28 min-w-14 rounded-full bg-transparent px-2 text-center field-sizing-content text-lg font-extrabold outline-none focus-visible:ring-2 focus-visible:ring-leaf"
          />
          <button type="button" aria-label="One more" className={round} disabled={valid && value >= MOST} onClick={() => step(1)}>
            <PlusIcon size={18} />
          </button>
        </div>
        <div className="flex gap-2">
          <Button look="ghost" size="sm" disabled={disabled} onClick={onOther}>
            {other}
          </Button>
          <Button type="submit" look="primary" size="sm" disabled={disabled || !valid}>
            Save
          </Button>
        </div>
      </div>
      {over && (
        <p id={limit} role="alert" className="text-sm font-bold text-berry">
          Up to {MOST} in one pick.
        </p>
      )}
    </form>
  )
}
