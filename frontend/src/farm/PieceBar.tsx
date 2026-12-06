import type { ComponentProps, ReactNode } from 'react'
import { MoveIcon, ShedIcon, TurnIcon } from '../components/icons'
import { looks } from '../components/ui'

// The one bar for placing and arranging a piece, outdoors and in: the piece, a line on what to do, and a single row
// of tools that ends in the button that finishes (Place or Done). A `note` (an error, the stored pieces) sits above
// the tools; on the bottom edge, anything that grows it grows it upward and moves no button.
export function PieceBar({
  label,
  thumb,
  title,
  hint,
  note,
  children,
}: {
  label: string
  thumb?: ReactNode
  title: string
  hint: ReactNode
  note?: ReactNode
  children: ReactNode
}) {
  return (
    <section
      aria-label={label}
      className={
        'glass pointer-events-auto grid w-full max-w-xl gap-2 rounded-panel p-2.5 ' +
        'animate-[card-in_320ms_var(--ease-out)_both] motion-reduce:animate-none'
      }
    >
      <div className="flex min-w-0 items-center gap-3 px-1">
        {thumb}
        <div className="grid min-w-0 flex-1 leading-tight">
          <p className="truncate font-display text-[1.0625rem] font-semibold">{title}</p>
          <p aria-live="polite" className="text-[0.8125rem] font-semibold text-ink-soft">
            {hint}
          </p>
        </div>
      </div>
      {note}
      <div className="flex gap-1.5">{children}</div>
    </section>
  )
}

const TOOL =
  'pressable grid min-h-14 min-w-0 flex-1 basis-0 place-content-center justify-items-center gap-0.5 rounded-[0.95rem] px-1 ' +
  'text-[0.8125rem] leading-none font-bold disabled:pointer-events-none disabled:opacity-45'

export function Tool({
  icon,
  label,
  look = 'quiet',
  ...props
}: ComponentProps<'button'> & { icon: ReactNode; label: string; look?: 'quiet' | 'primary' }) {
  return (
    <button type="button" {...props} className={`${TOOL} ${looks[look]}`}>
      {icon}
      <span className="truncate">{label}</span>
    </button>
  )
}

// Move, Turn and Put away for a placed piece; a picture or curtains hang one way only, so they have no Turn.
export function PieceTools({
  name,
  busy,
  onMove,
  onTurn,
  onStore,
}: {
  name: string
  busy: boolean
  onMove: () => void
  onTurn?: () => void
  onStore: () => void
}) {
  return (
    <>
      <Tool icon={<MoveIcon size={20} />} label="Move" aria-label={`Move the ${name}`} disabled={busy} onClick={onMove} />
      {onTurn && <Tool icon={<TurnIcon size={20} />} label="Turn" aria-label={`Turn the ${name}`} disabled={busy} onClick={onTurn} />}
      <Tool icon={<ShedIcon size={20} />} label="Put away" aria-label={`Put away the ${name}`} disabled={busy} onClick={onStore} />
    </>
  )
}
