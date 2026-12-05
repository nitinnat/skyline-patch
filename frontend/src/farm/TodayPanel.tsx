import { useId } from 'react'
import type { Quest, TodayOut, TodayPot } from '../api/types'
import { CheckIcon, ChevronIcon, LeafIcon, SunIcon } from '../components/icons'
import { IconButton } from '../components/ui'
import { type CareEvents, CoinPill, MarkBadge, QuestCard, questAnswers, useCare } from '../garden/care'
import { count, plantNames } from '../labels'

const enter = (index: number) => ({
  className: 'animate-[card-in_420ms_var(--ease-out)_both] motion-reduce:animate-none',
  style: { animationDelay: `${Math.min(index, 6) * 45 + (index > 2 ? 10 : 0)}ms` },
})

function OpenQuest({
  quest,
  pot,
  index,
  events,
  onOpen,
}: {
  quest: Quest
  pot: TodayPot | undefined
  index: number
  events: CareEvents
  onOpen: (potId: number) => void
}) {
  const care = useCare(quest.pot_id, events)
  const { className, style } = enter(index)
  return (
    <li className={className} style={style}>
      <QuestCard
        mark={quest.kind}
        title={quest.title}
        reason={quest.reason}
        reward={quest.reward_coins}
        answers={questAnswers(quest)}
        pending={care.isPending}
        onAnswer={(answer, from) => care.mutate({ send: answer.send, note: null, from, kind: quest.kind })}
        openLabel={pot ? `Open ${plantNames(pot.plants) || 'pot'}` : undefined}
        onOpen={pot && (() => onOpen(pot.id))}
        compact
      />
      {care.error && (
        <p role="alert" className="px-2 pt-1.5 text-sm font-semibold text-berry">
          {care.error.message}
        </p>
      )}
    </li>
  )
}

function Row({
  index,
  title,
  detail,
  done,
  pot,
  onOpen,
}: {
  index: number
  title: string
  detail?: string | null
  done?: number
  pot: TodayPot | undefined
  onOpen: (potId: number) => void
}) {
  const { className, style } = enter(index)
  return (
    <li className={className} style={style}>
      <button
        type="button"
        className="pressable flex min-h-14 w-full items-center gap-3 rounded-card px-2 py-2 text-left hover:bg-line"
        onClick={() => pot && onOpen(pot.id)}
      >
        {done === undefined ? (
          <MarkBadge mark="rest" size="sm" />
        ) : (
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-[0.8rem] bg-leaf-soft text-leaf-deep"
          >
            <CheckIcon size={20} />
          </span>
        )}
        <span className="grid min-w-0 flex-1">
          <span className={`font-bold ${done === undefined ? '' : 'text-ink-soft line-through decoration-ink/25'}`}>
            {title}
          </span>
          {detail && <span className="text-sm text-ink-soft">{detail}</span>}
        </span>
        {done !== undefined && <CoinPill coins={done} done />}
      </button>
    </li>
  )
}

function AllDone({ earned }: { earned: number }) {
  return (
    <div className="relative grid justify-items-center gap-2 overflow-hidden rounded-card bg-linear-to-b from-coin-soft to-cream px-4 py-6 text-center ring-1 ring-coin/30 animate-[card-in_520ms_var(--ease-out)_both] motion-reduce:animate-none">
      <span aria-hidden className="pointer-events-none absolute inset-0">
        {[0, 1, 2, 3, 4, 5].map((k) => (
          <span
            key={k}
            className="absolute size-2 rounded-full bg-coin animate-[sparkle_1600ms_var(--ease-out)_both] motion-reduce:hidden"
            style={{ left: `${12 + k * 15}%`, top: `${20 + ((k * 37) % 50)}%`, animationDelay: `${120 + k * 70}ms` }}
          />
        ))}
      </span>
      <SunIcon size={44} className="animate-pop motion-reduce:animate-none" />
      <p className="font-display text-xl font-semibold">All done for today</p>
      <p className="text-sm text-ink-soft">
        {earned ? `You earned ${count(earned, 'coin')}. ` : ''}The garden is happy. Enjoy the rest of the day.
      </p>
    </div>
  )
}

export function TodayPanel({
  today,
  inSheet = false,
  onOpen,
  onCollapse,
  ...events
}: CareEvents & { today: TodayOut; inSheet?: boolean; onOpen: (potId: number) => void; onCollapse?: () => void }) {
  const heading = useId()
  const pots = today.areas.flatMap(({ pots }) => pots)
  const potOf = (id: number) => pots.find((pot) => pot.id === id)
  const open = today.quests.filter(({ status }) => status === 'open')
  const done = today.quests.filter(({ status }) => status === 'done')
  const resting = pots.filter(({ rest_reason }) => rest_reason)
  const earned = done.reduce((sum, quest) => sum + quest.reward_coins, 0)
  const total = today.quests.length
  return (
    <section aria-labelledby={heading} className="grid content-start gap-2.5">
      <div
        className={
          'sticky z-20 grid gap-2.5 pb-1 ' +
          (inSheet
            ? '-top-px -mx-5 bg-paper px-5 pt-0.5'
            : '-top-4 -mx-4 -mt-4 rounded-t-panel bg-cream/95 px-4 pt-4 backdrop-blur-md')
        }
      >
        <div className="flex items-end justify-between gap-3 px-1">
          <div>
            <h2 id={heading} className={inSheet ? 'sr-only' : 'text-[1.375rem] leading-tight font-semibold'}>
              Today
            </h2>
            <p className="text-sm font-semibold text-ink-soft">
              {total ? `${done.length} of ${total} done` : 'Nothing asked of you'}
            </p>
          </div>
          <div className="flex items-center gap-1">
            {open.length > 0 && <CoinPill coins={open.reduce((sum, quest) => sum + quest.reward_coins, 0)} />}
            {onCollapse && (
              <IconButton label="Hide today's quests" look="ghost" className="-mr-1.5" onClick={onCollapse}>
                <ChevronIcon size={20} className="rotate-180" />
              </IconButton>
            )}
          </div>
        </div>
        {total > 0 && (
          <div aria-hidden className="h-2 overflow-hidden rounded-full bg-ink/[0.07]">
            <div
              className="h-full origin-left rounded-full bg-linear-to-r from-leaf to-[#6fb35a] transition-transform duration-700 ease-(--ease-out)"
              style={{ transform: `scaleX(${done.length / total})` }}
            />
          </div>
        )}
      </div>
      {open.length === 0 && done.length > 0 && <AllDone earned={earned} />}
      {total + resting.length ? (
        <ul aria-label="Today's quests" className="grid gap-2">
          {open.map((quest, index) => (
            <OpenQuest
              key={quest.id}
              quest={quest}
              pot={potOf(quest.pot_id)}
              index={index}
              events={events}
              onOpen={onOpen}
            />
          ))}
          {resting.map((pot, index) => (
            <Row
              key={`rest-${pot.id}`}
              index={open.length + index}
              title={`Let the ${pot.plants.map(({ name }) => name).join(' and ')} rest`}
              detail={pot.rest_reason}
              pot={pot}
              onOpen={onOpen}
            />
          ))}
          {done.map((quest, index) => (
            <Row
              key={quest.id}
              index={open.length + resting.length + index}
              title={quest.title}
              done={quest.reward_coins}
              pot={potOf(quest.pot_id)}
              onOpen={onOpen}
            />
          ))}
        </ul>
      ) : (
        <div className="grid justify-items-center gap-2 rounded-card bg-cream px-4 py-6 text-center ring-1 ring-line">
          <LeafIcon size={36} />
          <p className="font-bold">Nothing needs doing today.</p>
          <p className="text-sm text-ink-soft">Enjoy the garden.</p>
        </div>
      )}
    </section>
  )
}
