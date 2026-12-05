import { type ComponentProps, useState } from 'react'
import { api } from '../api/client'
import type { ProfilePatch, ProfileSummary } from '../api/types'
import { Button, ErrorText, Field, Select } from '../components/ui'
import { CATEGORY_LABELS } from '../labels'
import { useGardenMutation } from './useGardenMutation'

export function ProfileEditor({ profile, onClose }: { profile: ProfileSummary; onClose: () => void }) {
  const [category, setCategory] = useState(profile.category)
  const [numbers, setNumbers] = useState({
    water_interval_days: String(profile.water_interval_days),
    min_temp_f: String(profile.min_temp_f),
    max_temp_f: String(profile.max_temp_f),
    max_wind_mph: String(profile.max_wind_mph),
  })
  const save = useGardenMutation((body: ProfilePatch) => api.updateProfile(profile.id, body))
  const number = (
    field: keyof typeof numbers,
    label: string,
    min: number,
    max: number,
    props?: ComponentProps<'input'>,
  ) => (
    <Field
      label={label}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      required
      value={numbers[field]}
      onChange={(event) => setNumbers({ ...numbers, [field]: event.target.value })}
      {...props}
    />
  )
  return (
    <form
      aria-label={`Care for ${profile.display_name}`}
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate(
          {
            category,
            water_interval_days: Number(numbers.water_interval_days),
            min_temp_f: Number(numbers.min_temp_f),
            max_temp_f: Number(numbers.max_temp_f),
            max_wind_mph: Number(numbers.max_wind_mph),
          },
          { onSuccess: onClose },
        )
      }}
    >
      <p className="text-sm">These numbers are shared by every {profile.display_name} in the garden.</p>
      <Select label="Kind of plant" value={category} options={CATEGORY_LABELS} onChange={setCategory} />
      <div className="grid grid-cols-2 items-end gap-3">
        {number('water_interval_days', 'Water every (days)', 1, 30, { inputMode: 'decimal', step: 'any' })}
        {/* Numeric keypads on phones have no minus key, and this limit can be below zero. */}
        {number('min_temp_f', 'Coldest it can take (°F)', -20, 60, { inputMode: undefined })}
        {number('max_temp_f', 'Hottest it can take (°F)', 70, 120)}
        {number('max_wind_mph', 'Strongest wind it can take (mph)', 10, 60)}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="primary" disabled={save.isPending}>
          Save
        </Button>
        <Button onClick={onClose}>Cancel</Button>
        <ErrorText error={save.error} />
      </div>
    </form>
  )
}
