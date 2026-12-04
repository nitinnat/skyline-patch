import { type PointerEvent, useEffect, useId, useRef, useState } from 'react'
import { useGarden } from '../api/queries'
import { MARK_LABELS } from '../labels'
import type { AreaView, Target } from './areaView'
import { type Cell, type Footprint, potLabel, type SceneArea, type ScenePot } from './sceneModel'

type Gesture =
  | {
      kind: 'press'
      pointerId: number
      x: number
      y: number
      potId: number | null
      cell: Cell | null
      timer: number
      at: number
    }
  | { kind: 'lift'; pointerId: number; potId: number }
  | { kind: 'select'; pointerId: number; from: Cell; rect: Footprint; legal: boolean }

const HOLD_MS = 300
const TAP_MS = 350
const TAP_SLOP = 6
const TOUCH_SLOP = 8
const SAVE_WAIT_MS = 4000

export function AreaScene({
  area,
  pots,
  selectedPotId = null,
  onPotTap,
  onCellTap,
  highlightCells = [],
  covered = false,
  editing = false,
  onSelectCells,
  onPotMove,
}: {
  area: SceneArea
  pots: ScenePot[]
  selectedPotId?: number | null
  onPotTap: (potId: number) => void
  onCellTap?: (cell: Cell) => void
  highlightCells?: Cell[]
  covered?: boolean
  editing?: boolean
  onSelectCells?: (rect: Footprint) => void
  onPotMove?: (potId: number, cell: Cell) => void
}) {
  const garden = useGarden().data
  const holder = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const gesture = useRef<Gesture | null>(null)
  const saving = useRef(0)
  const [view, setView] = useState<AreaView>()
  const [status, setStatus] = useState<'loading' | 'ready' | 'unsupported' | 'failed'>('loading')
  const [targets, setTargets] = useState<Target[]>([])
  const describe = useId()
  const latitude = garden?.latitude
  const longitude = garden?.longitude
  const scene = JSON.stringify([area.kind, area.width_ft, area.depth_ft, area.sun, pots, selectedPotId, highlightCells])

  useEffect(() => {
    if (latitude === undefined || longitude === undefined) return
    let gone = false
    let mounted: AreaView | null = null
    import('./areaView').then(
      ({ mountArea }) => {
        if (gone || !canvas.current) return
        mounted = mountArea(canvas.current, { latitude, longitude }, setTargets)
        setView(mounted ?? undefined)
        setStatus(mounted ? 'ready' : 'unsupported')
      },
      () => {
        if (!gone) setStatus('failed')
      },
    )
    return () => {
      gone = true
      mounted?.dispose()
      setView(undefined)
    }
  }, [latitude, longitude])

  useEffect(() => {
    window.clearTimeout(saving.current)
    view?.show(area, pots, selectedPotId, highlightCells, editing)
  }, [view, scene, editing])

  useEffect(() => view?.cover(covered), [view, covered])

  useEffect(() => {
    const element = holder.current
    if (!element) return
    const hold = (event: TouchEvent) => {
      if (gesture.current && gesture.current.kind !== 'press') event.preventDefault()
    }
    element.addEventListener('touchmove', hold, { passive: false })
    return () => element.removeEventListener('touchmove', hold)
  }, [status])

  if (status === 'unsupported' || status === 'failed')
    return (
      <p className="mx-4 rounded-lg border-2 border-wood/30 p-4">
        {status === 'unsupported'
          ? 'This device cannot show the 3D view. The list below still works.'
          : 'The garden view could not load. The list below still works.'}
      </p>
    )

  const activate = (x: number, y: number) => {
    const press = gesture.current
    if (!view || press?.kind !== 'press') return
    window.clearTimeout(press.timer)
    const { pointerId, potId, cell } = press
    const picked = potId === null && cell && onSelectCells ? view.select(cell, x, y) : null
    if (potId !== null && onPotMove && view.grab(potId, x, y)) gesture.current = { kind: 'lift', pointerId, potId }
    else if (cell && picked) gesture.current = { kind: 'select', pointerId, from: cell, ...picked }
    else {
      gesture.current = null
      return
    }
    holder.current?.setPointerCapture(pointerId)
  }

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (!view || gesture.current || event.button !== 0) return
    const { clientX: x, clientY: y, pointerId } = event
    const potId = view.pick(x, y)
    const cell = view.cellAt(x, y)
    if (editing) view.clearMark()
    view.hover(null)
    const timer = event.pointerType === 'touch' ? window.setTimeout(() => activate(x, y), HOLD_MS) : 0
    gesture.current = { kind: 'press', pointerId, x, y, potId, cell, timer, at: performance.now() }
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = gesture.current
    const { clientX: x, clientY: y } = event
    if (view && !current && event.pointerType === 'mouse') {
      const potId = view.pick(x, y)
      view.hover(potId)
      event.currentTarget.style.cursor = potId === null ? '' : onPotMove ? 'grab' : 'pointer'
    }
    if (!view || !current || current.pointerId !== event.pointerId) return
    if (current.kind === 'press') {
      const distance = Math.hypot(x - current.x, y - current.y)
      if (event.pointerType === 'touch') {
        if (distance > TOUCH_SLOP) {
          window.clearTimeout(current.timer)
          gesture.current = null
        }
      } else if (distance > TAP_SLOP) activate(current.x, current.y)
      return
    }
    if (current.kind === 'lift') view.drag(x, y)
    else {
      const picked = view.select(current.from, x, y)
      if (picked) gesture.current = { ...current, ...picked }
    }
  }

  const up = (event: PointerEvent<HTMLDivElement>, report: boolean) => {
    const current = gesture.current
    if (!view || !current || current.pointerId !== event.pointerId) return
    gesture.current = null
    if (current.kind === 'lift') {
      const moved = view.drop(report)
      if (moved && onPotMove) {
        onPotMove(current.potId, { x: moved.x, y: moved.y })
        saving.current = window.setTimeout(() => view.revert(current.potId), SAVE_WAIT_MS)
      }
      return
    }
    if (current.kind === 'select') {
      if (report && current.legal) onSelectCells?.(current.rect)
      else view.clearMark()
      return
    }
    window.clearTimeout(current.timer)
    const tap = Math.hypot(event.clientX - current.x, event.clientY - current.y) < TAP_SLOP
    if (!report || !tap || performance.now() - current.at > TAP_MS) return
    if (current.potId !== null) onPotTap(current.potId)
    else if (current.cell) {
      if (onSelectCells) {
        const picked = view.select(current.cell, current.x, current.y)
        if (picked?.legal) onSelectCells(picked.rect)
      } else onCellTap?.(current.cell)
    }
  }

  return (
    <div
      ref={holder}
      className="relative mx-4 h-80 touch-pan-y overflow-hidden rounded-xl select-none [-webkit-touch-callout:none] lg:h-[58vh]"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(event) => up(event, true)}
      onPointerCancel={(event) => up(event, false)}
      onPointerLeave={(event) => {
        view?.hover(null)
        event.currentTarget.style.cursor = ''
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <canvas ref={canvas} className="absolute inset-0 size-full" />
      {status === 'loading' && <p className="absolute inset-0 grid place-items-center">Loading the garden...</p>}
      <div className="pointer-events-none absolute inset-0 isolate">
        {targets.map(({ potId, left, top, width, height, layer }) => {
          const pot = pots.find(({ id }) => id === potId)
          if (!pot) return null
          const state = [pot.sheltered && 'Sheltered', pot.mark && MARK_LABELS[pot.mark]].filter(Boolean).join(', ')
          return (
            <button
              key={potId}
              type="button"
              data-pot={potId}
              aria-label={potLabel(pot)}
              aria-describedby={state ? `${describe}-${potId}` : undefined}
              className="absolute rounded-xl focus-visible:outline-3 focus-visible:outline-coin"
              style={{ left, top, width, height, zIndex: layer }}
              onClick={() => onPotTap(potId)}
            >
              {state && (
                <span id={`${describe}-${potId}`} hidden>
                  {state}
                </span>
              )}
            </button>
          )
        })}
      </div>
    </div>
  )
}
