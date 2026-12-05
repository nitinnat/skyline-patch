import { useId } from 'react'
import type { Quest, TodayArea } from '../api/types'
import type { Mark } from '../labels'
import { MarkerIcon } from './Marker'

function Row({
  mark,
  title,
  detail,
  aside,
  dimmed,
  onClick,
}: {
  mark: Mark
  title: string
  detail?: string | null
  aside?: string
  dimmed?: boolean
  onClick: () => void
}) {
  return (
    <li>
      <button
        type="button"
        className={
          'flex min-h-12 w-full items-center gap-3 rounded-md border-2 border-wood/50 bg-white px-3 py-2 text-left ' +
          (dimmed ? 'opacity-60' : '')
        }
        onClick={onClick}
      >
        <MarkerIcon mark={mark} />
        <span className="grid flex-1">
          <span className="font-semibold">{title}</span>
          {detail && <span className="text-sm">{detail}</span>}
        </span>
        {aside && <span className="font-semibold tabular-nums">{aside}</span>}
      </button>
    </li>
  )
}

export function QuestList({
  areas,
  quests,
  onSelect,
}: {
  areas: TodayArea[]
  quests: Quest[]
  onSelect: (potId: number) => void
}) {
  const heading = useId()
  const resting = areas.flatMap(({ pots }) => pots.filter(({ rest_reason }) => rest_reason))
  const rows = (done: boolean) =>
    quests
      .filter(({ status }) => status === (done ? 'done' : 'open'))
      .map((quest) => (
        <Row
          key={quest.id}
          mark={quest.kind}
          title={quest.title}
          aside={done ? 'Done' : `+${quest.reward_coins}`}
          dimmed={done}
          onClick={() => onSelect(quest.pot_id)}
        />
      ))
  return (
    <section className="grid gap-2 px-4">
      <h2 id={heading} className="text-lg font-semibold">
        Today
      </h2>
      {quests.length + resting.length ? (
        <ul aria-labelledby={heading} className="grid gap-2">
          {rows(false)}
          {resting.map((pot) => (
            <Row
              key={`rest-${pot.id}`}
              mark="rest"
              title={`Let the ${pot.plants.map(({ name }) => name).join(' and ')} rest`}
              detail={pot.rest_reason}
              onClick={() => onSelect(pot.id)}
            />
          ))}
          {rows(true)}
        </ul>
      ) : (
        <p>Nothing needs doing today. Enjoy the garden.</p>
      )}
    </section>
  )
}
