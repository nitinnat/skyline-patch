import { useState } from 'react'
import { api } from '../api/client'
import type { PlantCreate, Pot, PotSize, Stage } from '../api/types'
import { PotSprite } from '../components/PotSprite'
import { andIts, Button, Confirm, ErrorText, Field, NOT_BLANK, Select, Sheet } from '../components/ui'
import { keysOf, SIZE_LABELS, spot, STAGE_LABELS } from '../labels'
import { PlantRow } from './PlantRow'
import { useGardenMutation } from './useGardenMutation'

export function SizeButtons({
  current,
  disabled,
  onPick,
}: {
  current?: PotSize
  disabled: boolean
  onPick: (size: PotSize) => void
}) {
  return (
    <div role="group" aria-label="Pot size" className="grid grid-cols-3 gap-2">
      {keysOf(SIZE_LABELS).map((size) => (
        <Button
          key={size}
          className="grid justify-items-center py-2"
          look={size === current ? 'primary' : 'quiet'}
          aria-pressed={current && size === current}
          disabled={disabled}
          onClick={() => onPick(size)}
        >
          <PotSprite size={size} scale={2} />
          {SIZE_LABELS[size]}
        </Button>
      ))}
    </div>
  )
}

const blank: { name: string; variety: string; stage: Stage } = { name: '', variety: '', stage: 'growing' }

function AddPlant({ potId }: { potId: number }) {
  const [plant, setPlant] = useState(blank)
  const add = useGardenMutation((body: PlantCreate) => api.addPlant(potId, body))
  return (
    <form
      aria-label="Add a plant"
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        add.mutate({ ...plant, variety: plant.variety.trim() || null }, { onSuccess: () => setPlant(blank) })
      }}
    >
      <h4 className="font-semibold">Add a plant</h4>
      <Field
        label="Plant name"
        required
        pattern={NOT_BLANK}
        value={plant.name}
        onChange={(event) => setPlant({ ...plant, name: event.target.value })}
      />
      <Field
        label="Variety (optional)"
        value={plant.variety}
        onChange={(event) => setPlant({ ...plant, variety: event.target.value })}
      />
      <Select
        label="Stage"
        value={plant.stage}
        options={STAGE_LABELS}
        onChange={(stage) => setPlant({ ...plant, stage })}
      />
      <Button type="submit" look="primary" disabled={add.isPending}>
        {add.isPending ? 'Looking up care...' : 'Add plant'}
      </Button>
      {add.isPending && (
        <p role="status" className="text-sm">
          Finding out how this plant likes to be looked after. This can take half a minute.
        </p>
      )}
      <ErrorText error={add.error} />
    </form>
  )
}

export function PotEditor({ pot, onClose, onMove }: { pot: Pot; onClose: () => void; onMove: () => void }) {
  const resize = useGardenMutation((size: PotSize) => api.updatePot(pot.id, { size }))
  return (
    <Sheet title={`Pot at ${spot(pot.x, pot.y)}`} onClose={onClose}>
      <SizeButtons
        current={resize.isPending ? resize.variables : pot.size}
        disabled={resize.isPending}
        onPick={resize.mutate}
      />
      <ErrorText error={resize.error} />
      <div className="flex flex-wrap gap-2">
        <Button onClick={onMove}>Move</Button>
        <Confirm
          label="Delete pot"
          question={
            `Delete this pot${andIts(pot.plants.length, 'plant')}? ` +
            `${pot.plants.length ? 'Their' : 'Its'} care history goes too.`
          }
          choices={{ Delete: () => api.deletePot(pot.id) }}
        />
      </div>
      <h4 className="font-semibold">Plants</h4>
      {pot.plants.length ? (
        <ul className="grid gap-3">
          {pot.plants.map((plant) => (
            <PlantRow key={plant.id} plant={plant} />
          ))}
        </ul>
      ) : (
        <p>Nothing is planted here yet.</p>
      )}
      <AddPlant potId={pot.id} />
    </Sheet>
  )
}
