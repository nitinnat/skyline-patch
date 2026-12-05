import { useState } from 'react'
import { api } from '../api/client'
import type { Plant, Stage } from '../api/types'
import { StageIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { Button, Confirm, ErrorText, Segmented } from '../components/ui'
import { careSummary, LIGHT_LABELS, STAGE_LABELS } from '../labels'
import { ProfileEditor } from './ProfileEditor'
import { useGardenMutation } from './useGardenMutation'

export function PlantRow({ plant }: { plant: Plant }) {
  const [editingCare, setEditingCare] = useState(false)
  const restage = useGardenMutation((stage: Stage) => api.updatePlant(plant.id, { stage }))
  const { light, notes } = plant.profile
  const about = [light && LIGHT_LABELS[light], notes].filter(Boolean).join('. ')
  return (
    <li aria-label={plant.name} className="grid gap-3 rounded-card bg-cream p-3.5 shadow-card ring-1 ring-line">
      <div className="flex items-center gap-3">
        <PlantThumb plants={[{ ...plant.profile, stage: plant.stage }]} className="size-14 rounded-[0.9rem]" />
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-display text-lg leading-tight font-semibold">
          {plant.name}
          {plant.variety && <span className="font-sans text-base font-normal text-ink-soft"> {plant.variety}</span>}
          {plant.profile.estimated && (
            <span className="rounded-full bg-coin-soft px-2 py-0.5 font-sans text-xs font-bold text-[#7a5408] ring-1 ring-coin/40">
              Estimated
            </span>
          )}
        </p>
      </div>
      {about && <p className="text-sm text-ink-soft">{about}</p>}
      <p className="text-sm text-ink-soft">{careSummary(plant.profile)}</p>
      {editingCare ? (
        <ProfileEditor profile={plant.profile} onClose={() => setEditingCare(false)} />
      ) : (
        <Button look={plant.profile.needs_review ? 'coin' : 'quiet'} onClick={() => setEditingCare(true)}>
          {plant.profile.needs_review ? 'Check these numbers' : 'Edit care'}
        </Button>
      )}
      <Segmented
        label="Stage"
        value={restage.isPending ? restage.variables : plant.stage}
        options={STAGE_LABELS}
        icon={(stage) => <StageIcon stage={stage} size={22} />}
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
