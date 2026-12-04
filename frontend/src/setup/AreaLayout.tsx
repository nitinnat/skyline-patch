import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, useGarden } from '../api/queries'
import type { Area } from '../api/types'
import { Button, ErrorText } from '../components/ui'
import { AreaScene } from '../garden/AreaScene'
import type { SceneArea, ScenePot } from '../garden/sceneModel'
import { spot } from '../labels'
import { cellsOf, type Rect, unless409 } from './footprint'
import { type PickerTarget, PlantPicker } from './PlantPicker'
import { PotPanel } from './PotPanel'

type Mode =
  | { kind: 'idle' }
  | { kind: 'pot'; potId: number }
  | { kind: 'pick'; target: PickerTarget; back?: number }
  | { kind: 'move'; potId: number }

const scenePots = (area: Area): ScenePot[] =>
  area.pots.map((pot) => ({
    ...pot,
    mark: null,
    plants: pot.plants.map(({ name, stage, profile }) => ({ ...profile, name, stage })),
  }))

const column = 'mx-auto grid w-full max-w-xl gap-3 px-4'

export function AreaLayout({ area, drawn = area }: { area: Area; drawn?: SceneArea }) {
  const client = useQueryClient()
  const [mode, setMode] = useState<Mode>({ kind: 'idle' })
  const [selection, setSelection] = useState<Rect>()
  const idle = () => setMode({ kind: 'idle' })
  const move = useMutation({
    mutationFn: ({ id, x, y }: { id: number; x: number; y: number }) => api.updatePot(id, { x, y }),
    onSettled: () => invalidateGarden(client),
    onSuccess: idle,
  })
  const potId = mode.kind === 'pot' || mode.kind === 'move' ? mode.potId : undefined
  const pot = area.pots.find(({ id }) => id === potId)
  const sheetOpen = mode.kind === 'pick' || (mode.kind === 'pot' && !!pot)
  const moveTo = (id: number, { x, y }: { x: number; y: number }) => {
    move.reset()
    move.mutate({ id, x, y })
  }
  return (
    <div className="grid gap-3">
      {mode.kind === 'move' && (
        <div className={column}>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-coin p-2 pl-3">
            <p role="status" className="font-semibold">
              Tap a free spot for this pot.
            </p>
            <Button look="coin" onClick={idle}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      <AreaScene
        area={drawn}
        pots={scenePots(area)}
        selectedPotId={pot?.id ?? null}
        editing
        covered={sheetOpen}
        highlightCells={selection ? cellsOf(selection) : []}
        onPotTap={(id) => mode.kind !== 'move' && setMode({ kind: 'pot', potId: id })}
        onSelectCells={(rect) => {
          if (mode.kind === 'move') moveTo(mode.potId, rect)
          else setSelection(rect)
        }}
        onPotMove={moveTo}
      />
      <div className={column}>
        {selection ? (
          <div className="flex flex-wrap items-center gap-2 rounded-md border-2 border-leaf p-2 pl-3">
            <p className="min-w-56 flex-1 font-semibold">
              {selection.w} by {selection.h} feet from {spot(selection.x, selection.y)}
            </p>
            <Button look="primary" onClick={() => setMode({ kind: 'pick', target: { kind: 'spot', ...selection } })}>
              Add plant here
            </Button>
            <Button onClick={() => setSelection(undefined)}>Clear</Button>
          </div>
        ) : (
          <p className="text-sm">
            Tap a free square, or drag across several, to choose where a plant goes. Drag a pot to move it, or tap it
            to change it.
          </p>
        )}
        <ErrorText error={unless409(move.error, "The pot can't go there: that space is taken or off the edge.")} />
        <Button className="justify-self-start" onClick={() => setMode({ kind: 'pick', target: { kind: 'several' } })}>
          Add several
        </Button>
      </div>
      {mode.kind === 'pot' && pot && (
        <PotPanel
          key={pot.id}
          pot={pot}
          area={drawn}
          onClose={idle}
          onMove={() => {
            move.reset()
            setMode({ kind: 'move', potId: pot.id })
          }}
          onAddPlant={() => setMode({ kind: 'pick', target: { kind: 'pot', potId: pot.id }, back: pot.id })}
        />
      )}
      {mode.kind === 'pick' && (
        <PlantPicker
          areaId={area.id}
          target={mode.target}
          onClose={() => setMode(mode.back ? { kind: 'pot', potId: mode.back } : { kind: 'idle' })}
          onAdded={(plant) => {
            setSelection(undefined)
            if (mode.back) setMode({ kind: 'pot', potId: mode.back })
            else if (plant?.profile.estimated) setMode({ kind: 'pot', potId: plant.pot_id })
            else idle()
          }}
        />
      )}
    </div>
  )
}

export function GardenLayout({ areaId }: { areaId: number }) {
  const area = useGarden().data?.areas.find(({ id }) => id === areaId)
  return area ? <AreaLayout area={area} /> : null
}
