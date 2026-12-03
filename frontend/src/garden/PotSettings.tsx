import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useId } from 'react'
import { api } from '../api/client'
import { invalidateGarden, invalidateHistory } from '../api/queries'
import type { Stage, TodayPlant, TodayPot } from '../api/types'
import { ErrorText, Select } from '../components/ui'
import { STAGE_LABELS } from '../labels'

function usePotChange<Variables>(potId: number, mutationFn: (variables: Variables) => Promise<unknown>) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: () => Promise.all([invalidateGarden(client), invalidateHistory(client, potId)]),
  })
}

export function StageSelect({ potId, plant }: { potId: number; plant: TodayPlant }) {
  const restage = usePotChange(potId, (stage: Stage) => api.updatePlant(plant.id, { stage }))
  return (
    <>
      <Select
        label={`${plant.name} stage`}
        value={restage.isPending ? restage.variables : plant.stage}
        options={STAGE_LABELS}
        disabled={restage.isPending}
        onChange={restage.mutate}
      />
      <ErrorText error={restage.error} />
    </>
  )
}

export function ShelterSwitch({ pot, asked }: { pot: TodayPot; asked: boolean }) {
  const hint = useId()
  const shelter = usePotChange(pot.id, (sheltered: boolean) => api.updatePot(pot.id, { sheltered }))
  return (
    <div>
      <label className="flex min-h-11 items-center gap-3 font-semibold">
        <input
          type="checkbox"
          role="switch"
          className="size-6 accent-leaf"
          aria-describedby={hint}
          checked={shelter.isPending ? shelter.variables : pot.sheltered}
          disabled={asked || shelter.isPending}
          onChange={(event) => shelter.mutate(event.target.checked)}
        />
        Sheltered
      </label>
      <p id={hint} className="text-sm">
        {asked ? 'Answer the quest above instead.' : 'Moved indoors or under cover.'}
      </p>
      <ErrorText error={shelter.error} />
    </div>
  )
}
