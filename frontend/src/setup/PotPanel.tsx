import { api } from '../api/client'
import type { Area, Pot, PotPatch, PotSize } from '../api/types'
import { MoveIcon, PlusIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { type Cover, Sheet } from '../components/Sheet'
import { Button, Confirm, ErrorText } from '../components/ui'
import { plantNames, SIZE_LABELS } from '../labels'
import { Chips, Stepper } from './controls'
import { footprint, unless409 } from './footprint'
import { PlantRow } from './PlantRow'
import { useGardenMutation } from './useGardenMutation'

const removal = (names: string[]) =>
  names.length === 0
    ? 'Remove this empty pot?'
    : names.length === 1
      ? `Remove the ${names[0]}'s pot? Its care history stays.`
      : `Remove the pot with the ${names.join(' and ')}? Their care history stays.`

export function PotPanel({
  pot,
  area,
  onClose,
  onMove,
  onAddPlant,
  onCover,
}: {
  pot: Pot
  area: Pick<Area, 'width_ft' | 'depth_ft' | 'name' | 'kind'>
  onClose: () => void
  onMove: () => void
  onAddPlant: () => void
  onCover?: (cover: Cover) => void
}) {
  const change = useGardenMutation((body: PotPatch) => api.updatePot(pot.id, body))
  const { x, y, w, h } = footprint(pot)
  const pending = change.isPending ? change.variables : {}
  const size: PotSize = pending.size ?? pot.size
  const cover = (next: { w: number; h: number }) => change.mutate(next)
  // A pot on the open ground is dragged to move, one tile at a time.
  const ground = area.kind === 'ground'
  return (
    <Sheet
      title={plantNames(pot.plants) || 'Empty pot'}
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
          {SIZE_LABELS[size]} pot in {area.name}
        </p>
      }
      snap
      onClose={onClose}
      onCover={onCover}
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
      {!ground && (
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
      )}
      <ErrorText error={unless409(change.error, "It doesn't fit: that space is taken or off the edge.")} />
      <div className="flex flex-wrap gap-2">
        {!ground && (
          <Button
            onClick={() => {
              change.reset()
              onMove()
            }}
          >
            <MoveIcon size={18} /> Move
          </Button>
        )}
        <Confirm
          label="Remove pot"
          question={removal(pot.plants.map(({ name }) => name))}
          choices={{ Remove: () => api.deletePot(pot.id) }}
        />
      </div>
    </Sheet>
  )
}
