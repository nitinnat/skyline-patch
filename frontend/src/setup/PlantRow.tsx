import { useState } from 'react'
import { api } from '../api/client'
import type { Plant, Stage } from '../api/types'
import { Button, Confirm, ErrorText, Select } from '../components/ui'
import { careSummary, LIGHT_LABELS, STAGE_LABELS } from '../labels'
import { ProfileEditor } from './ProfileEditor'
import { useGardenMutation } from './useGardenMutation'

export function PlantRow({ plant }: { plant: Plant }) {
  const [editingCare, setEditingCare] = useState(false)
  const restage = useGardenMutation((stage: Stage) => api.updatePlant(plant.id, { stage }))
  const { light, notes } = plant.profile
  const about = [light && LIGHT_LABELS[light], notes].filter(Boolean).join('. ')
  return (
    <li aria-label={plant.name} className="grid gap-3 rounded-md border-2 border-wood/50 p-3">
      <p className="font-semibold">
        {plant.name}
        {plant.variety && <span className="font-normal"> {plant.variety}</span>}
        {plant.profile.estimated && (
          <span className="ml-2 rounded-full bg-coin px-2 py-0.5 text-xs text-ink">Estimated</span>
        )}
      </p>
      {about && <p className="text-sm">{about}</p>}
      <p className="text-sm">{careSummary(plant.profile)}</p>
      {editingCare ? (
        <ProfileEditor profile={plant.profile} onClose={() => setEditingCare(false)} />
      ) : (
        <Button look={plant.profile.needs_review ? 'coin' : 'quiet'} onClick={() => setEditingCare(true)}>
          {plant.profile.needs_review ? 'Check these numbers' : 'Edit care'}
        </Button>
      )}
      <Select
        label="Stage"
        value={restage.isPending ? restage.variables : plant.stage}
        options={STAGE_LABELS}
        disabled={restage.isPending}
        onChange={restage.mutate}
      />
      <ErrorText error={restage.error} />
      <Confirm
        label="Remove"
        question={`What happened to ${plant.name}?`}
        choices={{
          Died: () => api.removePlant(plant.id, 'died'),
          Removed: () => api.removePlant(plant.id, 'removed'),
        }}
      />
    </li>
  )
}
