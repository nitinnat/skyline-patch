import { type PointerEvent, useEffect, useId, useRef, useState } from 'react'
import { useGarden } from '../api/queries'
import { MARK_LABELS } from '../labels'
import type { AreaView, Target } from './areaView'
import {
  type Cell,
  type Footprint,
  fits,
  footprintOf,
  moveTo,
  potAt,
  potLabel,
  rectFrom,
  type SceneArea,
  type ScenePot,
} from './sceneModel'

type Gesture =
  | { kind: 'press'; x: number; y: number; potId: number | null; onButton: boolean; cell: Cell | null }
  | { kind: 'orbit' | 'pan'; x: number; y: number }
  | { kind: 'select'; from: Cell; rect: Footprint; legal: boolean }
  | { kind: 'move'; potId: number; grab: Cell; start: Footprint; rect: Footprint; legal: boolean }
  | { kind: 'pinch'; x: number; y: number; spread: number; angle: number }

const DRAG = 6

const control =
  'grid size-12 place-items-center rounded-full border-2 border-wood/60 bg-paper/90 text-2xl font-semibold text-wood'

const two = (points: Map<number, { x: number; y: number }>) => {
  const [a, b] = [...points.values()]
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    spread: Math.hypot(a.x - b.x, a.y - b.y),
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  }
}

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
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<Gesture | null>(null)
  const dragged = useRef(false)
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

  useEffect(() => view?.show(area, pots, selectedPotId, highlightCells, editing), [view, scene, editing])

  useEffect(() => view?.cover(covered), [view, covered])

  useEffect(() => {
    const element = holder.current
    if (!view || !element) return
    const wheel = (event: WheelEvent) => {
      event.preventDefault()
      view.zoomBy(Math.exp(-event.deltaY * 0.0015))
    }
    element.addEventListener('wheel', wheel, { passive: false })
    return () => element.removeEventListener('wheel', wheel)
  }, [view])

  if (status === 'unsupported' || status === 'failed')
    return (
      <p className="mx-4 rounded-lg border-2 border-wood/30 p-4">
        {status === 'unsupported'
          ? 'This device cannot show the 3D view. The list below still works.'
          : 'The garden view could not load. The list below still works.'}
      </p>
    )

  const finish = (report: boolean) => {
    const current = gesture.current
    gesture.current = null
    if (!view || !current) return
    if (current.kind === 'select') {
      view.mark(report && current.legal ? current.rect : null)
      if (report && current.legal) onSelectCells?.(current.rect)
    }
    if (current.kind === 'move') {
      view.lift(current.potId, null)
      view.mark(null)
      const { rect, start } = current
      if (report && current.legal && (rect.x !== start.x || rect.y !== start.y)) onPotMove?.(current.potId, rect)
    }
    if (current.kind !== 'press' || !report) return
    if (current.potId !== null && !current.onButton) onPotTap(current.potId)
    else if (current.potId === null && current.cell) {
      if (!editing) onCellTap?.(current.cell)
      else if (onSelectCells) {
        const rect = { ...current.cell, w: 1, h: 1 }
        view.mark(rect)
        onSelectCells(rect)
      }
    }
  }

  const begin = (event: PointerEvent<HTMLDivElement>, next: Gesture) => {
    gesture.current = next
    dragged.current = true
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (!view || (event.target instanceof Element && event.target.closest('[data-control]'))) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 2) {
      finish(false)
      gesture.current = { kind: 'pinch', ...two(pointers.current) }
      dragged.current = true
      return
    }
    if (pointers.current.size > 2) return
    dragged.current = false
    const { clientX: x, clientY: y } = event
    if (event.button === 2 || (event.button === 0 && event.shiftKey))
      return begin(event, { kind: editing && !event.shiftKey ? 'orbit' : 'pan', x, y })
    if (event.button !== 0) return
    if (editing) view.mark(null)
    const button = event.target instanceof Element ? event.target.closest('[data-pot]') : null
    const cell = view.cellAt(x, y)
    const potId = button ? Number(button.getAttribute('data-pot')) : ((cell && potAt(pots, cell)?.id) ?? null)
    gesture.current = { kind: 'press', x, y, potId, onButton: Boolean(button), cell }
  }

  const move = (event: PointerEvent<HTMLDivElement>) => {
    if (!view || !pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const current = gesture.current
    if (!current) return
    const { clientX: x, clientY: y } = event
    if (current.kind === 'pinch') {
      if (pointers.current.size < 2) return
      const now = two(pointers.current)
      view.pan(now.x - current.x, now.y - current.y)
      view.zoomBy(now.spread / Math.max(current.spread, 1))
      view.turn(now.angle - current.angle)
      gesture.current = { kind: 'pinch', ...now }
      return
    }
    if (current.kind === 'orbit' || current.kind === 'pan') {
      if (current.kind === 'orbit') view.orbit(x - current.x, y - current.y)
      else view.pan(x - current.x, y - current.y)
      gesture.current = { ...current, x, y }
      return
    }
    if (current.kind === 'press') {
      if (Math.hypot(x - current.x, y - current.y) < DRAG) return
      if (!editing) return begin(event, { kind: 'orbit', x, y })
      const pot = pots.find(({ id }) => id === current.potId)
      if (pot && onPotMove) {
        const start = footprintOf(pot)
        const grab = current.cell && current.potId === potAt(pots, current.cell)?.id ? current.cell : start
        return begin(event, { kind: 'move', potId: pot.id, grab, start, rect: start, legal: true })
      }
      if (current.cell && onSelectCells) {
        const rect = rectFrom(current.cell, current.cell)
        return begin(event, { kind: 'select', from: current.cell, rect, legal: fits(rect, area, pots) })
      }
      return begin(event, { kind: 'orbit', x, y })
    }
    const cell = view.cellAt(x, y, true)
    if (!cell) return
    if (current.kind === 'select') {
      const rect = rectFrom(current.from, cell)
      const legal = fits(rect, area, pots)
      view.mark(rect, legal)
      gesture.current = { ...current, rect, legal }
    }
    if (current.kind === 'move') {
      const rect = moveTo(current.start, current.grab, cell)
      const legal = fits(rect, area, pots, current.potId)
      view.lift(current.potId, rect)
      view.mark(rect, legal)
      gesture.current = { ...current, rect, legal }
    }
  }

  const up = (event: PointerEvent<HTMLDivElement>, report: boolean) => {
    if (!pointers.current.delete(event.pointerId)) return
    if (gesture.current?.kind === 'pinch') {
      if (!pointers.current.size) gesture.current = null
      return
    }
    finish(report)
  }

  return (
    <div
      ref={holder}
      className={
        'relative mx-4 h-80 overflow-hidden rounded-xl select-none lg:h-[58vh] ' +
        (editing ? 'touch-none' : 'touch-pan-y')
      }
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={(event) => up(event, true)}
      onPointerCancel={(event) => up(event, false)}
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
              className={
                'pointer-events-auto absolute rounded-xl focus-visible:outline-3 focus-visible:outline-coin ' +
                (editing ? 'touch-none' : 'touch-pan-y')
              }
              style={{ left, top, width, height, zIndex: layer }}
              onClick={() => dragged.current || onPotTap(potId)}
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
      {status === 'ready' && (
        <div data-control className="absolute top-2 right-2 flex gap-2">
          <button type="button" aria-label="Reset view" className={control} onClick={() => view?.reset()}>
            <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
              <path d="M4 12a8 8 0 1 0 2.4-5.7" strokeLinecap="round" />
              <path d="M4 4v4.5h4.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          <button type="button" aria-label="Zoom out" className={control} onClick={() => view?.zoomBy(1 / 1.4)}>
            −
          </button>
          <button type="button" aria-label="Zoom in" className={control} onClick={() => view?.zoomBy(1.4)}>
            +
          </button>
        </div>
      )}
    </div>
  )
}
