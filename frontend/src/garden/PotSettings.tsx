import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { invalidateGarden, invalidateHistory, useFarm, useToday } from '../api/queries'
import type { Quest, Stage, TodayPlant, TodayPot } from '../api/types'
import { ShelterIcon, StageIcon } from '../components/icons'
import { ErrorText, Segmented, Select, Toggle } from '../components/ui'
import { milestones } from '../farm/milestones'
import { STAGE_LABELS } from '../labels'
import { type Offer, StageOffer } from './StageOffer'

function usePotChange<Variables, Result>(
  potId: number,
  mutationFn: (variables: Variables) => Promise<Result>,
  onChanged?: (result: Result) => void,
) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (result) => {
      onChanged?.(result)
      return Promise.all([invalidateGarden(client), invalidateHistory(client, potId)])
    },
  })
}

// `offer` is the farm's season, for a deciduous plant to be offered the stage that season brings.
export function StageSelect({ potId, plant, caption, offer }: { potId: number; plant: TodayPlant; caption?: string; offer?: Offer }) {
  const restage = usePotChange(
    potId,
    (stage: Stage) => api.updatePlant(plant.id, { stage }),
    ({ milestone }) => milestone && milestones.logged({ potId, plantId: plant.id, name: plant.name, milestone }),
  )
  const label = `${plant.name} stage`
  return (
    <div className="grid gap-1.5">
      <p aria-hidden className="text-[0.8125rem] font-bold text-ink-soft">
        {caption ?? label}
      </p>
      <Segmented
        label={label}
        value={restage.isPending ? restage.variables : plant.stage}
        options={STAGE_LABELS}
        icon={(stage) => <StageIcon stage={stage} size={22} />}
        disabled={restage.isPending}
        onChange={restage.mutate}
      />
      {offer && <StageOffer plant={plant} offer={offer} pending={restage.isPending} onMark={restage.mutate} />}
      <ErrorText error={restage.error} />
    </div>
  )
}

// A vegetable bed stays where it is and is sheltered under its frost cover.
export function ShelterSwitch({ pot, quests, bed = false }: { pot: TodayPot; quests: Quest[]; bed?: boolean }) {
  const shelter = usePotChange(pot.id, (sheltered: boolean) => api.updatePot(pot.id, { sheltered }))
  const asked = quests.some(
    ({ pot_id, status, kind }) => pot_id === pot.id && status === 'open' && (kind === 'protect' || kind === 'bring_out'),
  )
  return (
    <>
      <Toggle
        label={bed ? 'Frost cover' : 'Sheltered'}
        hint={asked ? 'Answer the quest above instead.' : bed ? 'Laid over the whole bed.' : 'Moved indoors or under cover.'}
        icon={
          <span className="grid size-10 place-items-center rounded-[0.8rem] bg-shield-soft text-shield">
            <ShelterIcon size={22} />
          </span>
        }
        checked={shelter.isPending ? shelter.variables : pot.sheltered}
        disabled={asked || shelter.isPending}
        onChange={shelter.mutate}
      />
      <ErrorText error={shelter.error} />
    </>
  )
}

const OUTDOORS = ['balcony', 'bed', 'ground']

// Which yard, or the open ground, a pot belongs to outdoors: moving it takes the first free squares of that yard, or
// the free grass nearest where it stood. A vegetable bed and pots indoors stay where they are.
export function AreaSelect({ pot }: { pot: TodayPot }) {
  const areas = useToday().data?.areas ?? []
  const beds = useFarm().data?.beds.map(({ area_id }) => area_id) ?? []
  const move = usePotChange(pot.id, (areaId: string) => api.movePotTo(pot.id, Number(areaId)))
  const outdoor = areas.filter(({ id, kind }) => OUTDOORS.includes(kind) && !beds.includes(id))
  const home = outdoor.find(({ pots }) => pots.some(({ id }) => id === pot.id))
  if (!home || outdoor.length < 2) return null
  return (
    <div className="grid gap-1.5">
      <Select
        label="Area"
        value={move.isPending ? move.variables : String(home.id)}
        options={Object.fromEntries(outdoor.map(({ id, name }) => [String(id), name]))}
        disabled={move.isPending}
        onChange={move.mutate}
      />
      <ErrorText error={move.error} />
    </div>
  )
}
