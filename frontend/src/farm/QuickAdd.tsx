import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden } from '../api/queries'
import type { PotSize, Stage } from '../api/types'
import { SearchIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { play } from '../components/sound'
import { ErrorText } from '../components/ui'
import { keysOf, SIZE_LABELS, STAGE_LABELS } from '../labels'
import { unless409 } from '../setup/footprint'
import { useSettled } from '../setup/PlaceSearch'
import { useRecent } from '../setup/PlantPicker'
import type { Point } from './grid'

export type QuickSpot = { tile: Point; x: number; y: number }

const WIDTH = 288
const HEIGHT = 480
const EDGE = 8
const GAP = 10
const SHOWN = 6

type Choice = ReturnType<typeof useRecent>[number]

const option = <K extends string>(labels: Record<K, string>, value: string) => keysOf(labels).find((key) => key === value)

// Where the card stands: beside the pointer, below it when the whole card fits there and otherwise on whichever side
// has more room, never taller than that room, so it is always wholly on screen; it scales out of the corner nearest
// the pointer.
export function anchorAt({ x, y }: { x: number; y: number }, view: { width: number; height: number }) {
  const width = Math.min(WIDTH, view.width - 2 * EDGE)
  const left = Math.min(Math.max(x - 24, EDGE), view.width - width - EDGE)
  const height = Math.min(HEIGHT, view.height * 0.7)
  const roomBelow = view.height - y - GAP - EDGE
  const roomAbove = y - GAP - EDGE
  const below = roomBelow >= height || (roomAbove < height && roomBelow >= roomAbove)
  return {
    width,
    left,
    maxHeight: Math.min(height, below ? roomBelow : roomAbove),
    ...(below ? { top: y + GAP } : { bottom: view.height - y + GAP }),
    transformOrigin: `${x - left}px ${below ? 'top' : 'bottom'}`,
  }
}

// A right-click or a long press on the farm plants one pot on that spot in one pick: a search and his recent plants,
// with the stage and pot size set inline. The pot goes in at once and the page offers to take it back out.
export function QuickAdd({
  at,
  onClose,
  onPlanted,
  onFail,
}: {
  at: QuickSpot
  onClose: () => void
  onPlanted: (message: string, undo: () => void) => void
  onFail: (message: string) => void
}) {
  const client = useQueryClient()
  const card = useRef<HTMLDivElement>(null)
  const [term, setTerm] = useState('')
  const [stage, setStage] = useState<Stage>('growing')
  const [size, setSize] = useState<PotSize>('M')
  const recent = useRecent()
  const q = useSettled(term.trim(), 200)
  const found = useQuery({
    queryKey: ['catalogue', q],
    queryFn: () => api.searchCatalogue(q),
    enabled: q !== '',
    placeholderData: keepPreviousData,
  })
  const plant = useMutation({
    mutationFn: ({ key }: Choice) =>
      api.plantAt({ ...at.tile, size, plant: { catalogue_key: key, stage } }),
    onSuccess: (pot, { name }) => {
      play('plant')
      void invalidateGarden(client)
      onPlanted(`${name} planted.`, () =>
        api.deletePot(pot.id).then(
          () => {
            play('tap')
            return invalidateGarden(client)
          },
          (error: Error) => {
            play('deny')
            onFail(error.message)
          },
        ),
      )
      onClose()
    },
    onError: () => play('deny'),
  })

  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) card.current?.querySelector('input')?.focus()
    const away = (event: PointerEvent) => {
      if (!(event.target instanceof Node && card.current?.contains(event.target))) onClose()
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('pointerdown', away, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', away, true)
      document.removeEventListener('keydown', escape)
    }
  }, [onClose])

  const choices: Choice[] = (q ? (found.data ?? []) : recent).slice(0, SHOWN)
  const select =
    'min-h-10 rounded-full bg-cream px-3 text-sm font-bold ring-1 ring-line outline-none focus-visible:ring-2 focus-visible:ring-leaf/60'
  return (
    <div
      ref={card}
      role="dialog"
      aria-label="Plant here"
      style={anchorAt(at, { width: window.innerWidth, height: window.innerHeight })}
      className={
        'glass fixed z-50 grid grid-cols-1 gap-2.5 overflow-y-auto overscroll-contain rounded-[1.25rem] p-3 ' +
        'transition-[opacity,transform] duration-180 ease-(--ease-out) starting:scale-96 starting:opacity-0 ' +
        'motion-reduce:starting:scale-100'
      }
    >
      <label className="relative grid">
        <span className="sr-only">Search plants</span>
        <SearchIcon size={18} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" />
        <input
          type="search"
          placeholder="Plant here..."
          autoComplete="off"
          enterKeyHint="search"
          maxLength={100}
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && choices[0]) plant.mutate(choices[0])
          }}
          className="min-h-11 w-full min-w-0 rounded-full bg-cream pr-3 pl-9 text-base font-semibold ring-1 ring-line outline-none placeholder:font-normal placeholder:text-ink-soft/60 focus:ring-2 focus:ring-leaf/60"
        />
      </label>
      <div className="flex gap-2">
        <select
          aria-label="Stage"
          value={stage}
          onChange={(event) => setStage(option(STAGE_LABELS, event.target.value) ?? stage)}
          className={`${select} min-w-0 flex-1`}
        >
          {keysOf(STAGE_LABELS).map((value) => (
            <option key={value} value={value}>
              {STAGE_LABELS[value]}
            </option>
          ))}
        </select>
        <select
          aria-label="Pot size"
          value={size}
          onChange={(event) => setSize(option(SIZE_LABELS, event.target.value) ?? size)}
          className={select}
        >
          {keysOf(SIZE_LABELS).map((value) => (
            <option key={value} value={value}>
              {SIZE_LABELS[value]} pot
            </option>
          ))}
        </select>
      </div>
      {!q && recent.length > 0 && <p className="px-1 text-xs font-bold text-ink-soft">Recently added</p>}
      {q && found.data && !choices.length && <p className="px-1 text-sm">Nothing in the catalogue matches "{q}".</p>}
      {!q && !recent.length && <p className="px-1 text-sm text-ink-soft">Search for the plant to put here.</p>}
      <ul aria-label="Plants" className="grid gap-1">
        {choices.map((choice) => (
          <li key={choice.key}>
            <button
              type="button"
              disabled={plant.isPending}
              className="pressable flex min-h-12 w-full items-center gap-2.5 rounded-[0.875rem] p-1 pr-3 text-left font-bold hover:bg-white/70 disabled:opacity-50"
              onClick={() => plant.mutate(choice)}
            >
              <PlantThumb
                plants={[{ ...choice, catalogue_key: choice.key, stage: 'blooming' }]}
                className="size-10 rounded-[0.7rem]"
              />
              <span className="truncate">{choice.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <ErrorText error={unless409(plant.error, 'That spot was just taken. Pick another.')} />
    </div>
  )
}
