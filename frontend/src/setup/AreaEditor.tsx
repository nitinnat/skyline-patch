import { type ComponentProps, useState } from 'react'
import { api } from '../api/client'
import type { Area, AreaCreate, Sun } from '../api/types'
import { andIts, Button, Confirm, ErrorText, Field, NOT_BLANK, Select } from '../components/ui'
import { SUN_LABELS } from '../labels'
import { useGardenMutation } from './useGardenMutation'

const alsoGoes = (pots: number) =>
  pots ? ` ${pots === 1 ? 'Its' : 'Their'} plants and care history go too.` : ''

const side: ComponentProps<'input'> = { type: 'number', inputMode: 'numeric', min: 1, max: 60, step: 1, required: true }

export function AreaEditor({ area, onClose }: { area?: Area; onClose?: () => void }) {
  const [name, setName] = useState(area?.name ?? '')
  const [width, setWidth] = useState(String(area?.width_ft ?? ''))
  const [depth, setDepth] = useState(String(area?.depth_ft ?? ''))
  const [sun, setSun] = useState<Sun>(area?.sun ?? 'S')
  const [rainReaches, setRainReaches] = useState(area?.rain_reaches ?? false)
  const save = useGardenMutation((body: AreaCreate) => (area ? api.updateArea(area.id, body) : api.createArea(body)))
  return (
    <form
      aria-label={area?.name ?? 'New area'}
      className="grid gap-3 rounded-md border-2 border-wood p-3"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(
          { name, width_ft: Number(width), depth_ft: Number(depth), sun, rain_reaches: rainReaches },
          { onSuccess: onClose },
        )
      }}
    >
      <Field
        label="Name"
        required
        pattern={NOT_BLANK}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Width (feet)" {...side} value={width} onChange={(event) => setWidth(event.target.value)} />
        <Field label="Depth (feet)" {...side} value={depth} onChange={(event) => setDepth(event.target.value)} />
      </div>
      <Select label="Faces" value={sun} options={SUN_LABELS} onChange={setSun} />
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5 accent-leaf"
          checked={rainReaches}
          onChange={(event) => setRainReaches(event.target.checked)}
        />
        Rain reaches it
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="primary" disabled={save.isPending}>
          {area ? 'Save' : 'Add area'}
        </Button>
        {onClose && <Button onClick={onClose}>Close</Button>}
        {area && (
          <Confirm
            label="Delete area"
            question={`Delete ${area.name}${andIts(area.pots.length, 'pot')}?${alsoGoes(area.pots.length)}`}
            choices={{ Delete: () => api.deleteArea(area.id) }}
          />
        )}
        <ErrorText error={save.error} />
      </div>
    </form>
  )
}

export function AreaRow({ area }: { area: Area }) {
  const [editing, setEditing] = useState(false)
  if (editing) return <AreaEditor area={area} onClose={() => setEditing(false)} />
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border-2 border-wood/50 p-3">
      <div>
        <p className="font-semibold">{area.name}</p>
        <p className="text-sm">
          {area.width_ft} by {area.depth_ft} feet, faces {SUN_LABELS[area.sun].toLowerCase()},{' '}
          {area.rain_reaches ? 'rain reaches it' : 'rain does not reach it'}
        </p>
      </div>
      <Button aria-label={`Edit ${area.name}`} onClick={() => setEditing(true)}>
        Edit
      </Button>
    </div>
  )
}
