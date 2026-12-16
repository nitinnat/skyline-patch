import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useState } from 'react'
import { api } from '../api/client'
import { keys, useCounts } from '../api/queries'
import type { CountsBySeason, SeasonCount } from '../api/types'
import { CheckIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { VISITORS } from '../world/visitors'
import { beginCount, COUNT_MS, endCount, settleCount, tallied, useQuietCount } from './quietCount'
import { HINT_MS } from './VisitorHint'

const NAMES = new Map(VISITORS.map(({ key, name }) => [key, name]))
const KINDS_SHOWN = 6

const visitors = (count: number) => (count === 1 ? '1 visitor' : `${count} visitors`)

// The kinds counted most this season first, then those counted only the season before.
export function kindsByCount(now: SeasonCount, before: SeasonCount) {
  const counted = (kinds: Record<string, number>, kind: string) => kinds[kind] ?? 0
  return [...new Set([...Object.keys(now.kinds), ...Object.keys(before.kinds)])]
    .sort((a, b) => counted(now.kinds, b) - counted(now.kinds, a) || counted(before.kinds, b) - counted(before.kinds, a))
    .slice(0, KINDS_SHOWN)
}

function Seasons({ seasons: { season, now, before } }: { seasons: CountsBySeason }) {
  if (now.counts === 0 && before.counts === 0) return null
  const columns = before.counts > 0 ? [now, before] : [now]
  const cell = 'py-1 pl-3 text-right tabular'
  return (
    <div className="grid gap-1.5">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[0.6875rem] font-extrabold tracking-wide text-ink-soft uppercase">
            <th scope="col" className="sr-only">
              Visitor
            </th>
            <th scope="col" className="pl-3 text-right font-extrabold">
              This {season}
            </th>
            {before.counts > 0 && (
              <th scope="col" className="pl-3 text-right font-extrabold">
                Last {season}
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          <tr className="font-extrabold">
            <th scope="row" className="py-1 text-left">
              Visitors counted
            </th>
            {columns.map((one) => (
              <td key={one.year} className={cell}>
                {one.visitors}
              </td>
            ))}
          </tr>
          <tr className="text-ink-soft">
            <th scope="row" className="py-1 text-left font-semibold">
              Days counted
            </th>
            {columns.map((one) => (
              <td key={one.year} className={cell}>
                {one.days}
              </td>
            ))}
          </tr>
          {kindsByCount(now, before).map((kind) => (
            <tr key={kind}>
              <th scope="row" className="py-1 text-left font-semibold">
                {NAMES.get(kind)}
              </th>
              {columns.map((one) => (
                <td key={one.year} className={cell}>
                  {one.kinds[kind] ?? 0}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {before.counts === 0 && (
        <p className="text-[0.8125rem] text-pretty text-ink-soft">Next {season}, this one sits beside it.</p>
      )}
    </div>
  )
}

// The count's own card in the Field guide: start or stop one, and this season's counts beside the same season a year
// before.
export function QuietCountCard({ onReal }: { onReal: () => void }) {
  const client = useQueryClient()
  const count = useQuietCount()
  const seasons = useCounts().data
  const start = useMutation({
    mutationFn: api.startCount,
    onSuccess: (started) => {
      play('pick')
      beginCount(started)
    },
    onError: () => play('deny'),
  })
  useEffect(() => {
    if (count.mode === 'kept') void count.saved.then(() => client.invalidateQueries({ queryKey: keys.counts }))
  }, [count, client])
  return (
    <section aria-label="A quiet count" className="grid gap-3 rounded-card bg-cream p-3 shadow-card ring-1 ring-line">
      <div className="flex items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <h3 className="font-display text-[1.0625rem] leading-tight font-semibold">A quiet count</h3>
          <p className="text-[0.8125rem] text-pretty text-ink-soft">
            For ten minutes, every visitor you walk up to is counted. Stop whenever you like; the count is kept.
          </p>
        </div>
        {count.mode === 'counting' ? (
          <Button size="sm" onClick={endCount}>
            Stop
          </Button>
        ) : (
          <Button look="primary" size="sm" disabled={start.isPending} onClick={() => start.mutate()}>
            Start a count
          </Button>
        )}
      </div>
      {count.mode !== 'idle' && (
        <p role="status" className="text-sm font-extrabold text-leaf-deep tabular">
          {count.mode === 'counting' ? `Counting: ${visitors(tallied(count.tally))} so far` : `Count kept: ${visitors(tallied(count.tally))}`}
        </p>
      )}
      <ErrorText error={start.error} />
      {seasons && <Seasons seasons={seasons} />}
      <Button look="ghost" size="sm" className="justify-self-start" onClick={onReal}>
        Count in the real garden too
      </Button>
    </section>
  )
}

const RING = 2 * Math.PI * 11

// Fills once over the ten minutes, with no numbers to watch.
function CountRing({ startedAt }: { startedAt: number }) {
  const [left] = useState(() => Math.max(0, startedAt + COUNT_MS - Date.now()))
  return (
    <svg aria-hidden viewBox="0 0 28 28" className="size-7 shrink-0 -rotate-90">
      <circle cx="14" cy="14" r="11" strokeWidth="3" className="fill-leaf-soft stroke-leaf/20" />
      <circle cx="14" cy="14" r="11" strokeWidth="3" strokeLinecap="round" fill="none" strokeDasharray={RING} className="stroke-leaf-deep">
        <animate attributeName="stroke-dashoffset" from={RING * (left / COUNT_MS)} to="0" dur={`${left}ms`} fill="freeze" />
      </circle>
    </svg>
  )
}

// While a count runs it takes the visitor hint's place above the dock, and says what it kept for a moment after.
export function QuietCountChip({ children }: { children: ReactNode }) {
  const count = useQuietCount()
  useEffect(() => {
    if (count.mode !== 'kept') return
    const timer = setTimeout(settleCount, HINT_MS)
    return () => clearTimeout(timer)
  }, [count.mode])
  if (count.mode === 'idle') return children
  const met = visitors(tallied(count.tally))
  return (
    <div
      role="status"
      className="glass pointer-events-auto flex items-center gap-2 rounded-full p-1 text-sm font-extrabold text-ink transition-[opacity,translate] duration-700 ease-(--ease-out) starting:translate-y-1.5 starting:opacity-0 motion-reduce:starting:translate-y-0"
    >
      {count.mode === 'counting' ? (
        <>
          <CountRing startedAt={count.startedAt} />
          <span className="tabular">Counting: {met}</span>
          <Button size="sm" className="ml-1" onClick={endCount}>
            Stop
          </Button>
        </>
      ) : (
        <>
          <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
            <CheckIcon size={16} />
          </span>
          <span className="pr-3 tabular">Count kept: {met}</span>
        </>
      )}
    </div>
  )
}
