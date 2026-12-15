import { useId, useState } from 'react'
import { useToday } from '../api/queries'
import { Button } from '../components/ui'

const DAY_MS = 86_400_000
// The server takes a watering up to this many days back.
const EARLIER_DAYS = 6

const name = (day: string, style: 'long' | 'short') =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: style, timeZone: 'UTC' })

// The garden days before today, newest first, counted from the server's today so the phone's clock never decides.
export const earlierDays = (today: string) =>
  Array.from({ length: EARLIER_DAYS }, (_, index) =>
    new Date(Date.parse(today) - (index + 1) * DAY_MS).toISOString().slice(0, 10),
  )

// Watered on a day the game was not opened: a quiet second step under Watered, which stays the one tap for today.
export function EarlierDay({
  disabled,
  onPick,
  className = '',
}: {
  disabled: boolean
  onPick: (day: string, from: Element) => void
  className?: string
}) {
  const today = useToday().data?.day
  const [open, setOpen] = useState(false)
  const list = useId()
  if (!today) return null
  return (
    <div className={`grid justify-items-start gap-1.5 ${className}`}>
      <Button
        look="ghost"
        size="sm"
        className="-ml-3 font-semibold"
        aria-expanded={open}
        aria-controls={list}
        onClick={() => setOpen(!open)}
      >
        Watered on an earlier day?
      </Button>
      {open && (
        <ul id={list} aria-label="Watered on" className="flex flex-wrap gap-1.5">
          {earlierDays(today).map((day, index) => (
            <li key={day}>
              <button
                type="button"
                aria-label={`Watered ${index ? `on ${name(day, 'long')}` : 'yesterday'}`}
                disabled={disabled}
                className="pressable flex min-h-10 items-center rounded-full bg-ink/[0.05] px-3 text-sm font-bold disabled:opacity-45 [@media(hover:hover)]:hover:bg-ink/[0.09]"
                onClick={(event) => onPick(day, event.currentTarget)}
              >
                {index ? name(day, 'short') : 'Yesterday'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
