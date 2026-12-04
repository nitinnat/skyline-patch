import { useEffect, useId, useRef, useState } from 'react'
import { useGarden } from '../api/queries'
import { MARK_LABELS } from '../labels'
import type { AreaView, Target } from './areaView'
import { potLabel, type SceneArea, type ScenePot, sceneAspect, turn, ZOOMS } from './sceneModel'

interface Cell {
  x: number
  y: number
}

const potButton =
  'pointer-events-auto absolute touch-pan-y rounded-xl focus-visible:outline-3 focus-visible:outline-coin'

const zoomButton =
  'grid size-12 place-items-center rounded-full border-2 border-wood/60 bg-paper/90 text-2xl font-semibold ' +
  'text-wood disabled:opacity-40'

export function AreaScene({
  area,
  pots,
  selectedPotId = null,
  onPotTap,
  onCellTap,
  highlightCells = [],
  covered = false,
}: {
  area: SceneArea
  pots: ScenePot[]
  selectedPotId?: number | null
  onPotTap: (potId: number) => void
  onCellTap?: (cell: Cell) => void
  highlightCells?: Cell[]
  covered?: boolean
}) {
  const garden = useGarden().data
  const canvas = useRef<HTMLCanvasElement>(null)
  const drag = useRef<{ x: number; from: number } | null>(null)
  const dragged = useRef(false)
  const [view, setView] = useState<AreaView>()
  const [status, setStatus] = useState<'loading' | 'ready' | 'unsupported' | 'failed'>('loading')
  const [targets, setTargets] = useState<Target[]>([])
  const [angle, setAngle] = useState(0)
  const [zoom, setZoom] = useState(0)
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

  useEffect(() => view?.show(area, pots, selectedPotId, highlightCells), [view, scene])

  useEffect(() => view?.view(angle, ZOOMS[zoom]), [view, angle, zoom])

  useEffect(() => view?.cover(covered), [view, covered])

  if (status === 'unsupported' || status === 'failed')
    return (
      <p className="mx-4 rounded-lg border-2 border-wood/30 p-4">
        {status === 'unsupported'
          ? 'This device cannot show the 3D view. The list below still works.'
          : 'The garden view could not load. The list below still works.'}
      </p>
    )

  return (
    <div
      className="relative mx-4 max-h-[26rem] min-h-52 touch-pan-y overflow-hidden rounded-lg select-none"
      style={{ aspectRatio: sceneAspect(area) }}
      onPointerDown={(event) => {
        drag.current = { x: event.clientX, from: angle }
        dragged.current = false
      }}
      onPointerMove={(event) => {
        const start = drag.current
        if (!start) return
        const dx = event.clientX - start.x
        if (!dragged.current && Math.abs(dx) < 8) return
        if (!dragged.current) event.currentTarget.setPointerCapture(event.pointerId)
        dragged.current = true
        setAngle(turn(start.from, dx, event.currentTarget.clientWidth))
      }}
      onPointerUp={(event) => {
        drag.current = null
        if (dragged.current || !onCellTap || event.target !== canvas.current) return
        const cell = view?.cellAt(event.clientX, event.clientY)
        if (cell) onCellTap(cell)
      }}
      onPointerCancel={() => {
        drag.current = null
      }}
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
            className={potButton}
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
        <div className="absolute top-2 right-2 flex gap-2">
          <button
            type="button"
            aria-label="Zoom out"
            className={zoomButton}
            disabled={zoom === 0}
            onClick={() => setZoom(zoom - 1)}
          >
            −
          </button>
          <button
            type="button"
            aria-label="Zoom in"
            className={zoomButton}
            disabled={zoom === ZOOMS.length - 1}
            onClick={() => setZoom(zoom + 1)}
          >
            +
          </button>
        </div>
      )}
    </div>
  )
}
