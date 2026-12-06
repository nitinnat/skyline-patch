import { Menu } from '@base-ui/react/menu'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, keys } from '../api/queries'
import type { Area, Decoration, FarmOut } from '../api/types'
import { CheckIcon, LayoutIcon, LeafIcon, PlusIcon, ShedIcon } from '../components/icons'
import type { Cover } from '../components/Sheet'
import { play } from '../components/sound'
import { Button } from '../components/ui'
import { roomFor } from '../labels'
import type { Rect } from '../setup/footprint'
import { type PickerTarget, PlantPicker } from '../setup/PlantPicker'
import { PotPanel } from '../setup/PotPanel'
import { bridge } from './bridge'
import { DecorationBar, decorationThumb } from './DecorationBar'
import type { FarmAction } from './farmState'
import { owned } from './grid'
import { LandscapeTray } from './LandscapeTray'
import { shedNames } from './shedLabels'
import { StoredPieces } from './StoredPieces'

type Mode =
  | { kind: 'idle' }
  | { kind: 'pot'; potId: number }
  | { kind: 'pick'; areaId: number; target: PickerTarget; back?: number }
  | { kind: 'move'; potId: number }
  | { kind: 'landscape' }

const REFUSED = {
  occupied: 'That spot is taken.',
  outside: "Keep it inside the yard's squares.",
  changed: 'That pot changed while you held it. Try again.',
}

const menuItem =
  'flex min-h-11 cursor-default items-center rounded-[0.75rem] px-3 font-bold outline-none data-highlighted:bg-leaf-soft'

function AddSeveral({ areas, onPick }: { areas: Area[]; onPick: (areaId: number) => void }) {
  if (areas.length === 1)
    return (
      <Button look="quiet" size="sm" onClick={() => onPick(areas[0].id)}>
        <PlusIcon size={16} /> Add several
      </Button>
    )
  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button look="quiet" size="sm">
            <PlusIcon size={16} /> Add several
          </Button>
        }
      />
      <Menu.Portal>
        <Menu.Positioner sideOffset={8} align="start" className="z-50">
          <Menu.Popup
            className={
              'glass grid min-w-48 origin-(--transform-origin) gap-0.5 rounded-[1rem] p-1.5 outline-none ' +
              'transition-[transform,opacity] duration-150 ease-(--ease-out) data-ending-style:scale-95 ' +
              'data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0'
            }
          >
            {areas.map((area) => (
              <Menu.Item key={area.id} className={menuItem} onClick={() => onPick(area.id)}>
                {area.name}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

export function FarmEditor({
  areas,
  farm,
  picked,
  dispatch,
  onDone,
  onCover,
  scene,
}: {
  areas: Area[]
  farm: FarmOut
  picked: number | null
  dispatch: (action: FarmAction) => void
  onDone: () => void
  onCover: (cover: Cover) => void
  scene: number
}) {
  const client = useQueryClient()
  const [mode, setMode] = useState<Mode>({ kind: 'idle' })
  const [selection, setSelection] = useState<{ areaId: number } & Rect>()
  const [notice, setNotice] = useState<string | null>(null)
  const [storedOpen, setStoredOpen] = useState(false)
  const idle = () => setMode({ kind: 'idle' })
  const clearSelection = () => {
    setSelection(undefined)
    bridge.emit('clear-selection', null)
  }
  const move = useMutation({
    mutationFn: ({ id, x, y }: { id: number; x: number; y: number }) => api.updatePot(id, { x, y }),
    onSettled: () => invalidateGarden(client),
    onSuccess: (_, { id }) => {
      bridge.emit('move-pot-result', { potId: id, ok: true })
      play('drop')
      idle()
    },
    onError: (error, { id }) => {
      bridge.emit('move-pot-result', { potId: id, ok: false })
      setNotice(error.message)
      play('deny')
    },
  })
  const moveTo = (id: number, x: number, y: number) => {
    setNotice(null)
    move.mutate({ id, x, y })
  }
  const decorations = owned(farm)
  const names = shedNames(decorations)
  const moveDecoration = useMutation({
    mutationFn: ({ id, x, y, turns }: Decoration & { x: number; y: number }) => api.placeDecoration(id, x, y, turns),
    onSettled: () => client.invalidateQueries({ queryKey: keys.farm }),
    onSuccess: (_, { id }) => {
      bridge.emit('move-decoration-result', { id, ok: true })
      play('drop')
    },
    onError: (error, { id }) => {
      bridge.emit('move-decoration-result', { id, ok: false })
      setNotice(error.message)
      play('deny')
    },
  })
  const pots = areas.flatMap((area) => area.pots.map((pot) => ({ pot, area })))
  const chosen = mode.kind === 'pot' ? pots.find(({ pot }) => pot.id === mode.potId) : undefined
  const moving = mode.kind === 'move' ? pots.find(({ pot }) => pot.id === mode.potId) : undefined
  const opened = decorations.findIndex(({ decoration }) => decoration.id === picked && decoration.x !== null)
  const stored = decorations.filter(({ decoration }) => decoration.x === null)
  const sheetPot = chosen?.pot.id ?? null

  useEffect(() => {
    bridge.emit('sheet-pot', sheetPot)
    return () => bridge.emit('sheet-pot', null)
  }, [sheetPot])

  const sheetDecoration = opened >= 0 ? decorations[opened].decoration.id : null
  useEffect(() => {
    bridge.emit('sheet-decoration', sheetDecoration)
    return () => bridge.emit('sheet-decoration', null)
  }, [sheetDecoration])

  useEffect(() => {
    const offs = [
      bridge.on('select-cells', ({ areaId, ...rect }) => {
        setNotice(null)
        if (moving) {
          if (moving.area.id === areaId) moveTo(moving.pot.id, rect.x, rect.y)
          return
        }
        play('pick')
        dispatch({ type: 'pick', id: null })
        setSelection({ areaId, ...rect })
      }),
      bridge.on('move-pot', ({ potId, x, y }) => moveTo(potId, x, y)),
      bridge.on('move-pot-refused', ({ reason }) => {
        play('deny')
        setNotice(REFUSED[reason])
      }),
      bridge.on('move-decoration', ({ id, x, y }) => {
        const entry = decorations.find(({ decoration }) => decoration.id === id)
        if (!entry) return
        setNotice(null)
        moveDecoration.mutate({ ...entry.decoration, x, y })
      }),
      bridge.on('move-decoration-refused', () => {
        play('deny')
        setNotice(REFUSED.occupied)
      }),
      bridge.on('open-decoration', (id) => {
        setNotice(null)
        if (moving) return
        play('pick')
        if (selection) clearSelection()
        idle()
        dispatch({ type: 'pick', id })
      }),
      bridge.on('open-pot', (potId) => {
        setNotice(null)
        if (moving) return
        play('open')
        if (selection) clearSelection()
        dispatch({ type: 'pick', id: null })
        setMode({ kind: 'pot', potId })
      }),
    ]
    return () => offs.forEach((off) => off())
  })

  const area = selection && areas.find(({ id }) => id === selection.areaId)
  if (mode.kind === 'landscape') return <LandscapeTray scene={scene} onDone={idle} />
  // On a laptop the cards step left of the open sheet (27rem wide) so it never covers the button that opened it.
  const card =
    'glass pointer-events-auto w-full max-w-xl rounded-[1.25rem] transition-[margin] duration-[450ms] ease-(--ease-drawer) ' +
    (mode.kind === 'pick' || chosen ? 'lg:mr-[27.75rem]' : '')
  return (
    <>
      {selection && area && (
        <div
          className={`${card} flex flex-wrap items-center justify-end gap-2 p-2.5 pl-4 animate-[card-in_300ms_var(--ease-out)_both] motion-reduce:animate-none`}
        >
          <p className="min-w-52 flex-1 basis-52 leading-tight font-bold">
            Room for {roomFor(selection.w, selection.h)}
            <span className="block text-[0.8125rem] font-semibold text-ink-soft">In {area.name}</span>
          </p>
          <Button look="ghost" onClick={clearSelection}>
            Clear
          </Button>
          <Button
            look="primary"
            onClick={() => setMode({ kind: 'pick', areaId: area.id, target: { kind: 'spot', ...selection } })}
          >
            Plant here
          </Button>
        </div>
      )}
      {/* The card sits on the bottom edge, so a notice above its content grows it upward and moves no button. */}
      {opened >= 0 ? (
        <DecorationBar
          key={decorations[opened].decoration.id}
          entry={decorations[opened]}
          name={names[opened]}
          layout={farm.layout}
          onMove={() => {
            const { id, turns } = decorations[opened].decoration
            dispatch({ type: 'start', id, turns })
          }}
          onStored={() => dispatch({ type: 'pick', id: null })}
          onDone={onDone}
        />
      ) : (
        <div className={`${card} grid gap-2 p-3`}>
          <p aria-live="polite" className="truncate px-1 text-sm font-bold text-berry empty:-mb-2">
            {notice}
          </p>
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-[0.8rem] bg-leaf-soft text-leaf-deep">
              <LayoutIcon size={22} />
            </span>
            <div className="grid min-w-0 flex-1 leading-tight">
              <p className="font-display text-[1.0625rem] font-semibold">
                {moving ? 'Move the pot' : 'Arrange your garden'}
              </p>
              <p role="status" className="text-[0.8125rem] font-semibold text-ink-soft">
                {moving
                  ? 'Tap a free spot in the same yard.'
                  : 'Drag across free squares to plant. Drag a pot or decoration to move it, or tap it to change it.'}
              </p>
            </div>
            {moving ? (
              <Button size="sm" onClick={idle}>
                Cancel
              </Button>
            ) : (
              <Button
                look="primary"
                size="sm"
                onClick={() => {
                  if (selection) clearSelection()
                  onDone()
                }}
              >
                <CheckIcon size={16} /> Done
              </Button>
            )}
          </div>
          {!moving && (
            <div className="flex flex-wrap justify-start gap-2">
              {areas.length > 0 && (
                <AddSeveral
                  areas={areas}
                  onPick={(areaId) => setMode({ kind: 'pick', areaId, target: { kind: 'several' } })}
                />
              )}
              <Button
                look="quiet"
                size="sm"
                onClick={() => {
                  play('open')
                  if (selection) clearSelection()
                  setMode({ kind: 'landscape' })
                }}
              >
                <LeafIcon size={16} /> Landscape
              </Button>
              {stored.length > 0 && (
                <Button look="quiet" size="sm" aria-expanded={storedOpen} onClick={() => setStoredOpen((open) => !open)}>
                  <ShedIcon size={16} /> Stored · {stored.length}
                </Button>
              )}
            </div>
          )}
          {!moving && storedOpen && stored.length > 0 && (
            <StoredPieces
              items={stored.map(({ decoration: { id, turns }, item }) => ({ id, turns, name: item.name, thumb: decorationThumb(item.key) }))}
              onPick={({ id, turns }) => {
                play('pick')
                dispatch({ type: 'start', id, turns })
              }}
            />
          )}
        </div>
      )}
      {chosen && (
        <PotPanel
          key={chosen.pot.id}
          pot={chosen.pot}
          area={chosen.area}
          onCover={onCover}
          onClose={idle}
          onMove={() => {
            setNotice(null)
            setMode({ kind: 'move', potId: chosen.pot.id })
          }}
          onAddPlant={() =>
            setMode({
              kind: 'pick',
              areaId: chosen.area.id,
              target: { kind: 'pot', potId: chosen.pot.id },
              back: chosen.pot.id,
            })
          }
        />
      )}
      {mode.kind === 'pick' && (
        <PlantPicker
          areaId={mode.areaId}
          target={mode.target}
          onClose={() => setMode(mode.back ? { kind: 'pot', potId: mode.back } : { kind: 'idle' })}
          onAdded={(plant) => {
            play('plant')
            clearSelection()
            if (mode.back) setMode({ kind: 'pot', potId: mode.back })
            else if (plant?.profile.estimated) setMode({ kind: 'pot', potId: plant.pot_id })
            else idle()
          }}
        />
      )}
    </>
  )
}
