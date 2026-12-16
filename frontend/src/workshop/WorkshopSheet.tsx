import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { keys, useFarm, useRack, useWorkshop } from '../api/queries'
import type { Bunch, PressedFrame, Pressing } from '../api/types'
import { CheckIcon, StageIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { type Cover, Sheet, SheetIcon } from '../components/Sheet'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { dayWords } from '../garden/Journal'
import { DryingRack } from './DryingRack'
import { PressedPlate } from './PressedPlate'
import { WorkshopCandles } from './WorkshopCandles'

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

// The most pressings a frame holds.
const FRAME_HOLDS = 3

function InPress({ pressing, chosen, onChoose }: { pressing: Pressing; chosen: boolean | null; onChoose: () => void }) {
  return (
    <li className={`${row} ${chosen ? 'ring-2 ring-leaf' : ''}`}>
      {pressing.ready ? (
        <PressedPlate plant={pressing.bunch.plant} className="size-16" />
      ) : (
        <span className="grid size-16 shrink-0 place-items-center rounded-[0.6rem] bg-[#e7dcc4] text-wood ring-1 ring-line">
          <StageIcon stage="blooming" size={26} />
        </span>
      )}
      <Gathered bunch={pressing.bunch} />
      {pressing.ready ? (
        <button
          type="button"
          aria-pressed={!!chosen}
          aria-label={`Frame the pressed ${pressing.bunch.name}`}
          disabled={chosen === null}
          onClick={onChoose}
          className={`flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-sm font-extrabold ring-1 transition-[background-color,transform] duration-150 active:scale-[0.97] disabled:opacity-45 ${
            chosen ? 'bg-leaf text-cream ring-leaf' : 'bg-paper text-ink-soft ring-line'
          }`}
        >
          {chosen ? <CheckIcon size={14} /> : <span className="size-3.5 rounded-full ring-2 ring-current ring-inset opacity-50" />}
          Pressed
        </button>
      ) : (
        <span className="shrink-0 text-sm font-extrabold text-ink-soft">
          {`Ready in ${pressing.days_left} ${pressing.days_left === 1 ? 'day' : 'days'}`}
        </span>
      )}
    </li>
  )
}

// A frame he made: its pressings as they lie in it, each flower with the day it was gathered, and where it is now.
function Framed({ frame, hung }: { frame: PressedFrame; hung: boolean }) {
  return (
    <li className="flex items-start gap-3 rounded-card bg-cream p-2.5 pr-3 shadow-chip ring-1 ring-line">
      <span className="grid w-16 shrink-0 gap-1 rounded-[0.35rem] bg-[#f1e8d6] p-1.5 shadow-[0_0_0_4px_#c49a6c,0_0_0_5px_#9c7550]">
        {frame.flowers.map((flower) => (
          <PressedPlate key={flower.id} plant={flower.plant} className="aspect-square w-full" />
        ))}
      </span>
      <span className="grid min-w-0 flex-1 gap-1 leading-tight">
        <span className="font-bold">Pressed-flower frame</span>
        <ul className="grid gap-0.5 text-sm">
          {frame.flowers.map((flower) => (
            <li key={flower.id}>
              <span className="font-bold">{flower.name}</span>
              <span className="text-ink-soft">{`, gathered ${dayWords(flower.gathered_on)}`}</span>
            </li>
          ))}
        </ul>
        <span className="text-xs font-bold text-ink-soft">
          {hung ? 'On the cottage wall' : 'In the shed, ready to hang in the cottage'}
        </span>
      </span>
    </li>
  )
}

// The flower press on the shed's bench and the drying rack beside it: today's basket of bunches gathered on the farm, a
// Press for each and a Hang for those that dry well hung, what is in the press, counting down to the day it is flat and
// dry, the rack, and the frames he has made of finished pressings. Nothing waits against him: a bunch keeps in the
// basket and a pressing in the press for as long as he leaves them.
export function WorkshopSheet({ onClose, onCover }: { onClose: () => void; onCover?: (cover: Cover) => void }) {
  const client = useQueryClient()
  const workshop = useWorkshop()
  const farm = useFarm()
  const [chosen, setChosen] = useState<number[]>([])
  const frame = useMutation({
    mutationFn: api.frame,
    onSuccess: () => {
      play('drop')
      setChosen([])
      return Promise.all([keys.workshop, keys.farm].map((queryKey) => client.invalidateQueries({ queryKey })))
    },
    onError: () => play('deny'),
  })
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
  const { basket = [], pressings = [], sources = [], frames = [] } = workshop.data ?? {}
  const blooming = sources.filter(({ gathered }) => !gathered).map(({ name }) => name)
  const pressed = pressings.filter(({ ready }) => ready)
  const choose = (id: number) => {
    play('tap')
    setChosen((now) => (now.includes(id) ? now.filter((other) => other !== id) : [...now, id]))
  }
  const hung = (furnitureId: number) =>
    farm.data?.furniture.some(({ id, interior }) => id === furnitureId && interior !== null) ?? false
  return (
    <Sheet
      title="Workshop bench"
      media={
        <SheetIcon>
          <StageIcon stage="blooming" size={26} />
        </SheetIcon>
      }
      subtitle={<span className="text-sm font-bold text-ink-soft">Flowers pressed and dried, candles poured from the hive's wax</span>}
      snap
      onClose={onClose}
      onCover={onCover}
    >
      {workshop.isError && <ErrorText error={workshop.error} />}
      {press.isError && <ErrorText error={press.error} />}
      {hang.isError && <ErrorText error={hang.error} />}
      {frame.isError && <ErrorText error={frame.error} />}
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
              <InPress
                key={pressing.id}
                pressing={pressing}
                chosen={chosen.includes(pressing.id) || (chosen.length < FRAME_HOLDS ? false : null)}
                onChoose={() => choose(pressing.id)}
              />
            ))}
          </ul>
          {!!pressed.length && (
            <div className="flex items-center gap-3 rounded-card bg-paper/70 p-2.5 pl-3 ring-1 ring-line">
              <p className="flex-1 text-sm text-pretty text-ink-soft">
                {chosen.length
                  ? `${chosen.length} of up to ${FRAME_HOLDS} chosen for a frame.`
                  : `Choose up to ${FRAME_HOLDS} pressed flowers to mount in a frame for the cottage wall.`}
              </p>
              <Button
                look="primary"
                size="sm"
                className="shrink-0"
                disabled={!chosen.length || frame.isPending}
                onClick={() => frame.mutate(chosen)}
              >
                Make a frame
              </Button>
            </div>
          )}
        </section>
      )}
      {!!frames.length && (
        <section aria-label="Frames" className="grid gap-2">
          <h3 className={heading}>Frames</h3>
          <ul className="grid gap-2">
            {frames.map((made) => (
              <Framed key={made.id} frame={made} hung={hung(made.furniture_id)} />
            ))}
          </ul>
        </section>
      )}
      <DryingRack />
      <WorkshopCandles />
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
