import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../api/client'
import { keys, useRack, useWorkshop } from '../api/queries'
import type { Bunch, Pressing } from '../api/types'
import { StageIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { dayWords } from '../garden/Journal'
import { DryingRack } from './DryingRack'
import { PressedPlate } from './PressedPlate'

const heading =
  'flex items-center gap-3 text-xs font-extrabold tracking-wide text-ink-soft uppercase after:h-px after:flex-1 after:bg-line'
const row = 'flex min-h-[4.5rem] items-center gap-3 rounded-card bg-cream p-2 pr-3 shadow-chip ring-1 ring-line'

function Gathered({ bunch }: { bunch: Bunch }) {
  return (
    <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
      <span className="line-clamp-2 font-bold">{bunch.name}</span>
      <span className="text-xs font-bold text-ink-soft">Gathered {dayWords(bunch.gathered_on)}</span>
    </span>
  )
}

function InBasket({
  bunch,
  onPress,
  onHang,
  busy,
}: {
  bunch: Bunch
  onPress: () => void
  onHang?: () => void
  busy: boolean
}) {
  return (
    <li className={row}>
      {bunch.plant ? (
        <PlantThumb plants={[{ ...bunch.plant, stage: 'blooming' }]} className="size-14" />
      ) : (
        <PressedPlate plant={null} className="size-14" />
      )}
      <Gathered bunch={bunch} />
      {onHang && (
        <Button size="sm" className="shrink-0" disabled={busy} onClick={onHang}>
          Hang
        </Button>
      )}
      <Button look="primary" size="sm" className="shrink-0" disabled={busy} onClick={onPress}>
        Press
      </Button>
    </li>
  )
}

function InPress({ pressing }: { pressing: Pressing }) {
  return (
    <li className={row}>
      {pressing.ready ? (
        <PressedPlate plant={pressing.bunch.plant} className="size-16" />
      ) : (
        <span className="grid size-16 shrink-0 place-items-center rounded-[0.6rem] bg-[#e7dcc4] text-wood ring-1 ring-line">
          <StageIcon stage="blooming" size={26} />
        </span>
      )}
      <Gathered bunch={pressing.bunch} />
      <span className="shrink-0 text-sm font-extrabold text-ink-soft">
        {pressing.ready
          ? 'Pressed'
          : `Ready in ${pressing.days_left} ${pressing.days_left === 1 ? 'day' : 'days'}`}
      </span>
    </li>
  )
}

// The flower press on the shed's bench and the drying rack beside it: today's basket of bunches gathered on the farm, a
// Press for each and a Hang for those that dry well hung, what is in the press, counting down to the day it is flat and
// dry, and the rack. Nothing waits against him: a bunch keeps in the basket and a pressing in the press for as long as
// he leaves them.
export function WorkshopSheet({ onClose, onCover }: { onClose: () => void; onCover?: (cover: Cover) => void }) {
  const client = useQueryClient()
  const workshop = useWorkshop()
  const press = useMutation({
    mutationFn: api.press,
    onSuccess: () => {
      play('drop')
      return client.invalidateQueries({ queryKey: keys.workshop })
    },
    onError: () => play('deny'),
  })
  const dries = useRack().data?.dries ?? []
  const hang = useMutation({
    mutationFn: api.hang,
    onSuccess: () => {
      play('drop')
      return Promise.all([client.invalidateQueries({ queryKey: keys.workshop }), client.invalidateQueries({ queryKey: keys.farm })])
    },
    onError: () => play('deny'),
  })
  const { basket = [], pressings = [], sources = [] } = workshop.data ?? {}
  const blooming = sources.filter(({ gathered }) => !gathered).map(({ name }) => name)
  return (
    <Sheet
      title="Workshop bench"
      media={
        <SheetIcon>
          <StageIcon stage="blooming" size={26} />
        </SheetIcon>
      }
      subtitle={<span className="text-sm font-bold text-ink-soft">Flowers from the farm, pressed and dried</span>}
      snap
      onClose={onClose}
      onCover={onCover}
    >
      {workshop.isError && <ErrorText error={workshop.error} />}
      {press.isError && <ErrorText error={press.error} />}
      {hang.isError && <ErrorText error={hang.error} />}
      {workshop.isSuccess && !basket.length && !pressings.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <StageIcon stage="blooming" size={24} />
          </span>
          <p className="font-display text-lg font-semibold">Flowers in bloom on the farm can be gathered here</p>
          <p className="text-sm text-pretty text-ink-soft">
            {blooming.length
              ? `In flower now: ${blooming.join(', ')}. Right-click or long-press one on the farm to gather a bunch.`
              : 'Nothing is in flower on the farm today. A plant you log as blooming can be gathered from its pot.'}
          </p>
        </div>
      )}
      {!!basket.length && (
        <section aria-label="Basket" className="grid gap-2">
          <h3 className={heading}>Basket</h3>
          <ul className="grid gap-2">
            {basket.map((bunch) => (
              <InBasket
                key={bunch.id}
                bunch={bunch}
                busy={press.isPending || hang.isPending}
                onPress={() => press.mutate(bunch.id)}
                onHang={dries.includes(bunch.id) ? () => hang.mutate(bunch.id) : undefined}
              />
            ))}
          </ul>
        </section>
      )}
      {!!pressings.length && (
        <section aria-label="In the press" className="grid gap-2">
          <h3 className={heading}>In the press</h3>
          <ul className="grid gap-2">
            {pressings.map((pressing) => (
              <InPress key={pressing.id} pressing={pressing} />
            ))}
          </ul>
        </section>
      )}
      <DryingRack />
      {workshop.isSuccess && (
        <p className="text-xs text-pretty text-ink-soft">
          In a press, flowers dry flat in two to four weeks; the farm's press takes {workshop.data.press_days} days.{' '}
          <a className="font-bold underline" href={workshop.data.source} target="_blank" rel="noreferrer">
            RHS
          </a>
        </p>
      )}
    </Sheet>
  )
}
