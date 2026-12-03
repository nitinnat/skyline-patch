import { useState } from 'react'
import { api } from '../api/client'
import type { Area, PotSize } from '../api/types'
import { AreaGrid, spriteScale } from '../components/AreaGrid'
import { PotSprite } from '../components/PotSprite'
import { Button, ErrorText, Sheet } from '../components/ui'
import { spot } from '../labels'
import { PotEditor, SizeButtons } from './PotEditor'
import { useGardenMutation } from './useGardenMutation'

type Mode = { kind: 'idle' } | { kind: 'add'; x: number; y: number } | { kind: 'edit' | 'move'; potId: number }

function NewPot({ areaId, x, y, onClose }: { areaId: number; x: number; y: number; onClose: () => void }) {
  const create = useGardenMutation((size: PotSize) => api.createPot(areaId, { x, y, size }))
  return (
    <Sheet title={`New pot at ${spot(x, y)}`} close="Cancel" onClose={onClose}>
      <p>How big is the pot?</p>
      <SizeButtons disabled={create.isPending} onPick={(size) => create.mutate(size, { onSuccess: onClose })} />
      <ErrorText error={create.error} />
    </Sheet>
  )
}

export function PotGrid({ area }: { area: Area }) {
  const [mode, setMode] = useState<Mode>({ kind: 'idle' })
  const move = useGardenMutation(({ id, ...cell }: { id: number; x: number; y: number }) => api.updatePot(id, cell))
  const close = () => setMode({ kind: 'idle' })
  const selected = 'potId' in mode ? area.pots.find((pot) => pot.id === mode.potId) : undefined
  return (
    <>
      {mode.kind === 'move' && (
        <div className="sticky top-0 z-1 flex flex-wrap items-center justify-between gap-2 rounded-md bg-coin p-2 pl-3">
          <p role="status" className="font-semibold">
            Tap a free spot for this pot.
          </p>
          <Button look="coin" onClick={close}>
            Cancel
          </Button>
          <ErrorText error={move.error} />
        </div>
      )}
      <AreaGrid
        width_ft={area.width_ft}
        depth_ft={area.depth_ft}
        renderCell={(x, y, cellSize) => {
          const pot = area.pots.find((candidate) => candidate.x === x && candidate.y === y)
          const plant = pot?.plants[0]
          const chosen = pot ? pot === selected : mode.kind === 'add' && mode.x === x && mode.y === y
          return (
            <button
              type="button"
              className={`grid size-full place-items-center ${chosen ? 'inset-ring-4 inset-ring-leaf' : 'inset-ring inset-ring-wood/25'}`}
              aria-label={
                pot
                  ? `Pot at ${spot(x, y)}: ${pot.plants.map(({ name }) => name).join(', ') || 'empty pot'}`
                  : `Empty spot, ${spot(x, y)}`
              }
              disabled={move.isPending}
              onClick={() => {
                if (mode.kind !== 'move') setMode(pot ? { kind: 'edit', potId: pot.id } : { kind: 'add', x, y })
                else if (!pot) move.mutate({ id: mode.potId, x, y }, { onSuccess: close })
              }}
            >
              {pot && (
                <PotSprite
                  size={pot.size}
                  plant={plant && { category: plant.profile.category, stage: plant.stage }}
                  scale={spriteScale(cellSize)}
                />
              )}
            </button>
          )
        }}
      />
      {mode.kind === 'add' && <NewPot areaId={area.id} x={mode.x} y={mode.y} onClose={close} />}
      {mode.kind === 'edit' && selected && (
        <PotEditor
          pot={selected}
          onClose={close}
          onMove={() => {
            move.reset()
            setMode({ kind: 'move', potId: selected.id })
          }}
        />
      )}
    </>
  )
}
