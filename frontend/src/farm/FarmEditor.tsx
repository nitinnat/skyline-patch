import { Menu } from '@base-ui/react/menu'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, keys } from '../api/queries'
import type { Area, Decoration, FarmOut } from '../api/types'
import { CheckIcon, CloseIcon, LeafIcon, PlusIcon, ShedIcon } from '../components/icons'
import type { Cover } from '../components/Sheet'
import { play } from '../components/sound'
import { Button } from '../components/ui'
import { roomFor } from '../labels'
import type { Rect } from '../setup/footprint'
import { type Chosen, type PickerTarget, PlantPicker } from '../setup/PlantPicker'
import { PotPanel } from '../setup/PotPanel'
import { bridge } from './bridge'
import { PieceThumb } from '../interior/PieceThumb'
import { DecorationBar } from './DecorationBar'
import type { FarmAction } from './farmState'
import { owned } from './grid'
import { LandscapeTray } from './LandscapeTray'
import { PieceBar, Tool } from './PieceBar'
import { shedNames } from './shedLabels'
import { StoredPieces } from './StoredPieces'
import { TrailTray } from './TrailTray'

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
  const icon = <PlusIcon size={20} />
  if (areas.length === 1) return <Tool icon={icon} label="Add several" onClick={() => onPick(areas[0].id)} />
  return (
    <Menu.Root>
      <Menu.Trigger render={<Tool icon={icon} label="Add several" />} />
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
  mowing = null,
  growing,
  onGrown,
}: {
  areas: Area[]
  farm: FarmOut
  picked: number | null
  // The meadow a trail is being mown through, which the tray for mowing it takes the place of the editor for.
  mowing?: string | null
  dispatch: (action: FarmAction) => void
  onDone: () => void
  onCover: (cover: Cover) => void
  scene: number
  // A trial plant being grown for real: the next spot or pot planted opens the picker on it.
  growing?: Chosen
  onGrown: () => void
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
  const yards = areas.filter(({ kind }) => kind !== 'ground')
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
  if (mowing) return <TrailTray plot={mowing} scene={scene} onDone={onDone} />
  if (mode.kind === 'landscape') return <LandscapeTray scene={scene} onDone={idle} />
  // On a laptop the cards step left of the open sheet (27rem wide) so it never covers the button that opened it.
  const shift = mode.kind === 'pick' || chosen ? 'lg:mr-[27.75rem]' : ''
  const shifted = `pointer-events-auto flex w-full max-w-xl justify-center transition-[margin] duration-[450ms] ease-(--ease-drawer) ${shift}`
  const card = `glass pointer-events-auto w-full max-w-xl rounded-[1.25rem] transition-[margin] duration-[450ms] ease-(--ease-drawer) ${shift}`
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
            {growing ? `Plant ${growing.name} here` : 'Plant here'}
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
        <div className={shifted}>
          <PieceBar
            label={moving ? 'Move the pot' : 'Arrange the garden'}
            title={moving ? 'Move the pot' : 'Arranging the garden'}
            hint={
              moving
                ? 'Tap a free spot in the same yard.'
                : growing
                  ? `Drag across free squares to plant ${growing.name}, or tap a pot to add it there.`
                  : 'Drag across free squares to plant. Drag a pot or decoration to move it, or tap it to change it.'
            }
            note={
              <>
                <p aria-live="polite" className="truncate px-1 text-sm font-bold text-berry empty:hidden">
                  {notice}
                </p>
                {!moving && storedOpen && stored.length > 0 && (
                  <StoredPieces
                    items={stored.map(({ decoration: { id, turns }, item }) => ({
                      id,
                      turns,
                      name: item.name,
                      thumb: <PieceThumb item={item.key} kind="decoration" className="size-11" />,
                    }))}
                    onPick={({ id, turns }) => {
                      play('pick')
                      dispatch({ type: 'start', id, turns })
                    }}
                  />
                )}
              </>
            }
          >
            {moving ? (
              <Tool icon={<CloseIcon size={20} />} label="Cancel" onClick={idle} />
            ) : (
              <>
                {yards.length > 0 && (
                  <AddSeveral
                    areas={yards}
                    onPick={(areaId) => setMode({ kind: 'pick', areaId, target: { kind: 'several' } })}
                  />
                )}
                <Tool
                  icon={<LeafIcon size={20} />}
                  label="Landscape"
                  onClick={() => {
                    play('open')
                    if (selection) clearSelection()
                    setMode({ kind: 'landscape' })
                  }}
                />
                {stored.length > 0 && (
                  <Tool
                    icon={<ShedIcon size={20} />}
                    label={`Stored · ${stored.length}`}
                    aria-expanded={storedOpen}
                    onClick={() => setStoredOpen((open) => !open)}
                  />
                )}
                <Tool
                  look="primary"
                  icon={<CheckIcon size={20} />}
                  label="Done"
                  onClick={() => {
                    if (selection) clearSelection()
                    onDone()
                  }}
                />
              </>
            )}
          </PieceBar>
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
          chosen={mode.target.kind === 'several' ? undefined : growing}
          onClose={() => setMode(mode.back ? { kind: 'pot', potId: mode.back } : { kind: 'idle' })}
          onAdded={(plant) => {
            play('plant')
            onGrown()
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
