import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type CSSProperties, useEffect, useId, useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, useFarm } from '../api/queries'
import { CheckIcon, CoinIcon, LeafIcon } from '../components/icons'
import { play } from '../components/sound'
import { arrowKeys, Button, tabStop } from '../components/ui'
import { bridge } from './bridge'
import { type Group, type Stroke, SWATCH, type Tool } from './landscape'
import { surfaceSample } from './surfaces'

const TABS: { group: Group; label: string; clear: string; hint: string }[] = [
  { group: 'ground', label: 'Ground', clear: 'Grass', hint: 'Tap or drag to paint.' },
  { group: 'path', label: 'Paths', clear: 'Grass', hint: 'Drag a path. Corners join up.' },
  { group: 'edge', label: 'Edges', clear: 'Clear', hint: 'Drag along the grid lines.' },
  { group: 'plant', label: 'Plants', clear: 'Dig up', hint: 'Tap a free square to plant it.' },
]

const hex = (colour: number) => `#${colour.toString(16).padStart(6, '0')}`

// A swatch's chip: a sample of the ground as the farm paints it, or for the rest, and without a canvas, the material's
// colour with a hint of its texture, so the tray reads like a box of samples.
const TEXTURE: Record<string, string> = {
  gravel: 'radial-gradient(circle at 30% 30%, #fff6 0 1.5px, transparent 2px) 0 0 / 7px 7px',
  gravel_path: 'radial-gradient(circle at 30% 30%, #fff8 0 1.5px, transparent 2px) 0 0 / 6px 6px',
  mulch: 'repeating-linear-gradient(35deg, #0000 0 3px, #ffffff1f 3px 5px, #0000 5px 9px)',
  flagstone: 'linear-gradient(115deg, #0000 46%, #6d655a 47% 50%, #0000 51%), linear-gradient(20deg, #0000 58%, #6d655a 59% 62%, #0000 63%)',
  stone_path: 'radial-gradient(circle, #0000 0 5px, #6d655a 5.5px 6.5px, #0000 7px) 0 0 / 12px 12px',
  brick:
    'linear-gradient(#e8d9c0 0 2px, #0000 2px) 0 0 / 100% 9px, linear-gradient(90deg, #e8d9c0 0 2px, #0000 2px) 0 0 / 16px 18px',
  flower_border: 'radial-gradient(circle, #f6d24a 0 2px, #0000 2.5px) 0 0 / 11px 11px, radial-gradient(circle, #fff 0 2px, #0000 2.5px) 5px 5px / 11px 11px',
  hedge: 'radial-gradient(circle at 50% 30%, #ffffff26 0 3px, #0000 4px) 0 0 / 8px 8px',
}

function Chip({ kind, clear }: { kind: string | null; clear: boolean }) {
  if (!kind)
    return (
      <span
        className={`grid size-full place-items-center rounded-[0.7rem] text-lg font-black ${clear ? 'bg-berry/12 text-berry' : ''}`}
        style={clear ? undefined : { background: `${TEXTURE.hedge}, ${hex(SWATCH.grass)}` }}
      >
        {clear && '×'}
      </span>
    )
  const plant = !TEXTURE[kind] && kind !== 'edging'
  const sample = surfaceSample(kind)
  const style: CSSProperties = sample
    ? { background: `url(${sample}) center / cover, ${hex(SWATCH[kind])}` }
    : plant
      ? { background: `radial-gradient(circle at 50% 58%, ${hex(SWATCH[kind])} 0 42%, #0000 44%), #e8f1dd` }
      : { background: `${TEXTURE[kind] ?? 'none'}, ${hex(SWATCH[kind])}` }
  return <span className="block size-full rounded-[0.7rem] shadow-[inset_0_-2px_0_#0000001f]" style={style} />
}

function Swatch({
  label,
  price,
  chosen,
  onPick,
  children,
}: {
  label: string
  price: number
  chosen: boolean
  onPick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={chosen}
      onClick={onPick}
      className={
        'pressable group grid justify-items-center gap-1 rounded-[1rem] p-1.5 pb-1 outline-none ' +
        'transition-[background-color,transform] duration-150 ease-(--ease-out) focus-visible:ring-3 focus-visible:ring-coin ' +
        (chosen ? 'bg-cream shadow-chip ring-2 ring-leaf' : 'hover:bg-cream/60')
      }
    >
      <span
        className={
          'block size-12 rounded-[0.8rem] p-0.5 transition-transform duration-200 ease-(--ease-out) ' +
          (chosen ? '-translate-y-0.5 scale-105' : '')
        }
      >
        {children}
      </span>
      <span className="line-clamp-2 min-h-[2lh] text-center text-[0.75rem] leading-tight font-bold text-balance">{label}</span>
      <span className="flex items-center gap-0.5 text-[0.6875rem] font-bold text-ink-soft tabular-nums">
        {price ? (
          <>
            <CoinIcon size={11} /> {price}
          </>
        ) : (
          'Free'
        )}
      </span>
    </button>
  )
}

// Landscaping in Arrange: a box of material samples in tabs. Picking one puts it in hand and the farm paints with it
// under a finger or the mouse; each stroke is bought the moment it is let go.
// `scene` counts the farm scene's starts, so a scene that starts or restarts while the tray is open is handed the swatch.
export function LandscapeTray({ scene, onDone }: { scene: number; onDone: () => void }) {
  const client = useQueryClient()
  const farm = useFarm().data
  const id = useId()
  const [tab, setTab] = useState(0)
  const [tool, setTool] = useState<Tool>({ kind: 'gravel', group: 'ground' })
  const [preview, setPreview] = useState<{ count: number; cost: number } | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const lay = useMutation({
    mutationFn: ({ kind, spots }: Stroke) => api.landscape(kind, spots),
    onSettled: () => invalidateGarden(client),
    onSuccess: (_, { kind, spots }) => play(!kind ? 'remove' : spots[0].layer === 'plant' ? 'plant' : 'place'),
    onError: (error) => {
      bridge.emit('clear-stroke', null)
      setNotice(error.message)
      play('deny')
    },
  })

  useEffect(() => {
    bridge.emit('set-landscape-tool', tool)
  }, [tool, scene])
  useEffect(() => () => bridge.emit('set-landscape-tool', null), [])
  useEffect(() => {
    const offs = [
      bridge.on('stroke-preview', setPreview),
      bridge.on('landscape-stroke', (stroke) => {
        setNotice(null)
        lay.mutate(stroke)
      }),
    ]
    return () => offs.forEach((off) => off())
  })

  const { group, clear, hint } = TABS[tab]
  const materials = farm?.landscaping.filter((material) => material.layer === group) ?? []
  const coins = farm?.coins ?? 0
  const pick = (next: Tool) => {
    play('pick')
    setNotice(null)
    setTool(next)
  }
  const chosenName = tool.kind ? farm?.landscaping.find(({ key }) => key === tool.kind)?.name : TABS.find((t) => t.group === tool.group)?.clear
  const status = preview
    ? `${preview.count} ${preview.count === 1 ? 'spot' : 'spots'}${preview.cost ? ` · ${preview.cost} coins` : ''}`
    : hint

  return (
    <div className="glass pointer-events-auto grid w-full max-w-xl gap-2.5 rounded-[1.25rem] p-3 animate-[card-in_300ms_var(--ease-out)_both] motion-reduce:animate-none">
      <p aria-live="polite" className="truncate px-1 text-sm font-bold text-berry empty:-mb-2.5">
        {notice}
      </p>
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-[0.8rem] bg-leaf-soft text-leaf-deep">
          <LeafIcon size={22} />
        </span>
        <div className="grid min-w-0 flex-1 leading-tight">
          <p className="truncate font-display text-[1.0625rem] font-semibold">
            Landscape <span className="text-ink-soft">· {chosenName}</span>
          </p>
          <p
            role="status"
            className={`truncate text-[0.8125rem] font-semibold tabular-nums ${preview && preview.cost > coins ? 'text-berry' : 'text-ink-soft'}`}
          >
            {status}
          </p>
        </div>
        <Button look="primary" size="sm" onClick={onDone}>
          <CheckIcon size={16} /> Done
        </Button>
      </div>
      <div
        role="tablist"
        aria-label="Landscaping"
        className="relative grid grid-cols-4 rounded-full bg-ink/6 p-1"
        onKeyDown={arrowKeys('tab')}
      >
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-full bg-cream shadow-chip transition-transform duration-200 ease-(--ease-out)"
          style={{ transform: `translateX(${tab * 100}%)` }}
        />
        {TABS.map(({ label }, i) => (
          <button
            key={label}
            type="button"
            role="tab"
            id={`${id}-${i}`}
            aria-selected={tab === i}
            tabIndex={tabStop(tab, i)}
            onClick={() => {
              play('tap')
              setTab(i)
              const first = farm?.landscaping.find(({ layer }) => layer === TABS[i].group)
              if (first) setTool({ kind: first.key, group: first.layer })
            }}
            className={`relative z-1 min-h-9 rounded-full text-[0.8125rem] font-bold transition-colors duration-150 ${tab === i ? 'text-ink' : 'text-ink-soft'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {/* Every sample shows whole, wrapping to a second row on a narrow phone rather than hiding past the tray's edge. */}
      <div role="tabpanel" aria-labelledby={`${id}-${tab}`} className="grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-1.5">
        {materials.map(({ key, name, layer, price }) => (
          <Swatch key={key} label={name} price={price} chosen={tool.kind === key} onPick={() => pick({ kind: key, group: layer })}>
            <Chip kind={key} clear={false} />
          </Swatch>
        ))}
        <Swatch label={clear} price={0} chosen={tool.kind === null && tool.group === group} onPick={() => pick({ kind: null, group })}>
          <Chip kind={null} clear={group === 'edge' || group === 'plant'} />
        </Swatch>
      </div>
    </div>
  )
}
