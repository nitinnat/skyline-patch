import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef } from 'react'
import { api } from '../api/client'
import { keys, useWorkshop } from '../api/queries'
import { MoveIcon, StageIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { bridge } from '../farm/bridge'
import { anchorAt } from '../farm/QuickAdd'
import type { GatherSpot } from './gather'
import { PressedPlate } from './PressedPlate'

export type GatherOffer = GatherSpot & { x: number; y: number }

// A right-click or long press on a pot in flower, or on a sown meadow in bloom: gather a bunch for the press, once a
// garden day, and for a pot the Arrange its long press used to start. Gathering is the farm's and logs no care.
export function GatherCard({
  at,
  onClose,
  onGathered,
  onArrange,
}: {
  at: GatherOffer
  onClose: () => void
  onGathered: (message: string) => void
  onArrange: () => void
}) {
  const client = useQueryClient()
  const card = useRef<HTMLDivElement>(null)
  const workshop = useWorkshop()
  const source = workshop.data?.sources.find((source) =>
    at.kind === 'pot' ? source.kind === 'pot' && source.id === at.potId : source.plot_key === at.key,
  )
  const gather = useMutation({
    mutationFn: () => api.gather(source?.kind ?? at.kind, source?.id ?? 0),
    onSuccess: (bunch) => {
      play('pick')
      if (at.kind === 'pot') bridge.emit('gather-at', at.potId)
      onGathered(`A bunch of ${bunch.name.toLowerCase()} for the press`)
      onClose()
      return client.invalidateQueries({ queryKey: keys.workshop })
    },
    onError: () => play('deny'),
  })

  useEffect(() => {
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

  return (
    <div
      ref={card}
      role="dialog"
      aria-label={source?.name ?? 'In flower'}
      style={anchorAt(at, { width: window.innerWidth, height: window.innerHeight })}
      className={
        'glass fixed z-50 grid gap-2.5 rounded-[1.25rem] p-3 ' +
        'transition-[opacity,transform] duration-180 ease-(--ease-out) starting:scale-96 starting:opacity-0 ' +
        'motion-reduce:starting:scale-100'
      }
    >
      <div className="flex items-center gap-2.5">
        {source?.plant ? (
          <PlantThumb plants={[{ ...source.plant, stage: 'blooming' }]} className="size-12 rounded-[0.8rem]" />
        ) : (
          <PressedPlate plant={null} className="size-12" />
        )}
        <span className="grid min-w-0 gap-0.5 leading-tight">
          <span className="truncate font-bold">{source?.name ?? 'In flower'}</span>
          <span className="text-xs font-bold text-ink-soft">
            {workshop.isPending
              ? 'Looking…'
              : !source
                ? 'Nothing to gather here today'
                : source.gathered
                  ? 'Gathered today. More tomorrow.'
                  : source.kind === 'plot'
                    ? 'Wildflowers in bloom'
                    : 'In flower'}
          </span>
        </span>
      </div>
      <Button
        look="primary"
        disabled={!source || source.gathered || gather.isPending}
        onClick={() => gather.mutate()}
      >
        <StageIcon stage="blooming" size={18} />
        Gather flowers
      </Button>
      {at.kind === 'pot' && (
        <Button
          onClick={() => {
            onArrange()
            onClose()
          }}
        >
          <MoveIcon size={18} />
          Arrange
        </Button>
      )}
      <ErrorText error={gather.error} />
    </div>
  )
}
