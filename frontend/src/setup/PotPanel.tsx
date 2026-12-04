import { api } from '../api/client'
import type { Area, Pot, PotPatch, PotSize } from '../api/types'
import { MoveIcon, PlusIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { Button, Confirm, ErrorText, Sheet } from '../components/ui'
import { SIZE_LABELS, spot } from '../labels'
import { Chips, Stepper } from './controls'
import { footprint, unless409 } from './footprint'
import { PlantRow } from './PlantRow'
import { useGardenMutation } from './useGardenMutation'

export function PotPanel({
  pot,
  area,
  onClose,
  onMove,
  onAddPlant,
}: {
  pot: Pot
  area: Pick<Area, 'width_ft' | 'depth_ft'>
  onClose: () => void
  onMove: () => void
  onAddPlant: () => void
}) {
  const change = useGardenMutation((body: PotPatch) => api.updatePot(pot.id, body))
  const { x, y, w, h } = footprint(pot)
  const pending = change.isPending ? change.variables : {}
  const size: PotSize = pending.size ?? pot.size
  const cover = (next: { w: number; h: number }) => change.mutate(next)
  return (
    <Sheet
      title={`Pot at ${spot(x, y)}`}
      media={
        <PlantThumb
          plants={pot.plants.map((plant) => ({ ...plant.profile, stage: plant.stage }))}
          size={pot.size}
          glaze={pot.id}
          className="size-[5.5rem]"
        />
      }
      subtitle={
        <p className="text-sm font-semibold text-ink-soft">
          {w} by {h} feet
        </p>
      }
      onClose={onClose}
    >
      <h4 className="text-lg font-semibold">Plants</h4>
      {pot.plants.length ? (
        <ul className="grid gap-3">
          {pot.plants.map((plant) => (
            <PlantRow key={plant.id} plant={plant} />
          ))}
        </ul>
      ) : (
        <p className="rounded-card bg-cream p-4 text-ink-soft ring-1 ring-line">Nothing is planted here yet.</p>
      )}
      <Button look="primary" size="lg" onClick={onAddPlant}>
        <PlusIcon size={20} />
        {pot.plants.length ? 'Add another plant' : 'Add a plant'}
      </Button>
      <Chips
        label="Pot size"
        options={SIZE_LABELS}
        value={size}
        disabled={change.isPending}
        onChange={(next) => change.mutate({ size: next })}
      />
      <div className="flex flex-wrap gap-6">
        <Stepper
          label="Width it covers"
          less="Cover less width"
          more="Cover more width"
          value={pending.w ?? w}
          min={1}
          max={area.width_ft - x}
          onChange={(next) => cover({ w: next, h })}
        />
        <Stepper
          label="Depth it covers"
          less="Cover less depth"
          more="Cover more depth"
          value={pending.h ?? h}
          min={1}
          max={area.depth_ft - y}
          onChange={(next) => cover({ w, h: next })}
        />
      </div>
      <ErrorText error={unless409(change.error, "It doesn't fit: that space is taken or off the edge.")} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={onMove}>
          <MoveIcon size={18} /> Move
        </Button>
        <Confirm
          label="Remove pot"
          question={pot.plants.length ? "Remove this pot? Its plants' care history stays." : 'Remove this pot?'}
          choices={{ Remove: () => api.deletePot(pot.id) }}
        />
      </div>
    </Sheet>
  )
}
