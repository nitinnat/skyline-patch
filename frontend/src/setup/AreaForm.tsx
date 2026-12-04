import type { ReactNode } from 'react'
import type { AreaCreate } from '../api/types'
import { RainIcon } from '../components/icons'
import { Button, ErrorText, Field, NOT_BLANK, Toggle } from '../components/ui'
import { KIND_LABELS } from '../labels'
import { Chips, Compass, Stepper } from './controls'

export type Draft = Required<AreaCreate>

export const NEW_AREA: Draft = { name: '', width_ft: 4, depth_ft: 3, sun: 'S', rain_reaches: false, kind: 'balcony' }

export const draftOf = ({ name, width_ft, depth_ft, sun, rain_reaches, kind }: Draft): Draft => ({
  name,
  width_ft,
  depth_ft,
  sun,
  rain_reaches,
  kind,
})

export function AreaForm({
  label,
  draft,
  submit,
  pending,
  error,
  onChange,
  onSubmit,
  onCancel,
  children,
}: {
  label: string
  draft: Draft
  submit: string
  pending: boolean
  error: Error | null
  onChange: (draft: Draft) => void
  onSubmit: () => void
  onCancel?: () => void
  children?: ReactNode
}) {
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch })
  return (
    <form
      aria-label={label}
      className="grid gap-5 rounded-card bg-paper p-4 ring-1 ring-line"
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <Field
        label="Name"
        required
        pattern={NOT_BLANK}
        value={draft.name}
        onChange={(event) => set({ name: event.target.value })}
      />
      <Chips label="Kind" options={KIND_LABELS} value={draft.kind} onChange={(kind) => set({ kind })} />
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
        <div className="grid gap-4">
          <Stepper
            label="Width"
            less="Narrower"
            more="Wider"
            value={draft.width_ft}
            min={1}
            max={60}
            onChange={(width_ft) => set({ width_ft })}
          />
          <Stepper
            label="Depth"
            less="Shallower"
            more="Deeper"
            value={draft.depth_ft}
            min={1}
            max={60}
            onChange={(depth_ft) => set({ depth_ft })}
          />
        </div>
        <Compass value={draft.sun} onChange={(sun) => set({ sun })} />
      </div>
      <Toggle
        label="Rain reaches it"
        hint="Open to the sky, so rain counts as watering."
        icon={
          <span className="grid size-10 place-items-center rounded-[0.8rem] bg-water-soft text-water">
            <RainIcon size={22} />
          </span>
        }
        checked={draft.rain_reaches}
        onChange={(rain_reaches) => set({ rain_reaches })}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="primary" disabled={pending}>
          {submit}
        </Button>
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
        {children}
      </div>
      <ErrorText error={error} />
    </form>
  )
}
