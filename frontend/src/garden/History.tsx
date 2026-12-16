import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback, useId, useRef, useState } from 'react'
import { api } from '../api/client'
import { privateUrl } from '../api/laptop'
import { invalidateHistory, keys } from '../api/queries'
import type { HistoryEntry, LogAction } from '../api/types'
import { ChevronIcon } from '../components/icons'
import { Button, ErrorText } from '../components/ui'
import { careWords, dayLabel } from '../labels'
import { type CareEvents, useUndo } from './care'
import { HowMany } from './HowMany'

const SHOWN = 10

const DOTS: Record<LogAction, string> = {
  watered: 'bg-water',
  soil_wet: 'bg-water/50',
  sheltered: 'bg-shield',
  unsheltered: 'bg-sun',
  looked_ok: 'bg-gem',
  looked_off: 'bg-berry',
  stage_changed: 'bg-leaf',
  grew: 'bg-leaf ring-leaf-soft!',
  photo: 'bg-coin',
  noticed: 'bg-berry/60',
  looked_better: 'bg-gem',
  looked_same: 'bg-ink/30',
  looked_worse: 'bg-berry/60',
  picked: 'bg-berry',
  sown: 'bg-wood',
  sprouted: 'bg-leaf',
  potted_up: 'bg-leaf ring-leaf-soft!',
  planted_out: 'bg-leaf ring-leaf-soft!',
  noted: 'bg-ink/50',
  fed: 'bg-leaf-deep',
  cutting: 'bg-leaf ring-leaf-soft!',
  divided: 'bg-leaf ring-leaf-soft!',
  seed_saved: 'bg-wood',
}

export const usePotHistory = (potId: number) =>
  useQuery({ queryKey: keys.history(potId), queryFn: () => api.getHistory(potId, SHOWN) })

export const useWateredToday = (potId: number, day: string, timezone: string) =>
  usePotHistory(potId).data?.some(({ action, created_at }) => action === 'watered' && dayLabel(created_at, day, timezone) === 'Today')

// How many a pick of fruit took, said at the time or later, corrected, or cleared. It pays nothing either way.
function PickedCount({ potId, entry }: { potId: number; entry: HistoryEntry }) {
  const client = useQueryClient()
  const [editing, setEditing] = useState(false)
  const save = useMutation({
    mutationFn: (count: number | null) => api.setPickedCount(entry.id, count),
    onSuccess: () => {
      setEditing(false)
      return Promise.all([
        invalidateHistory(client, potId),
        client.invalidateQueries({ queryKey: keys.harvests }),
        client.invalidateQueries({ queryKey: keys.larder }),
        client.invalidateQueries({ queryKey: keys.wrapUp }),
        client.invalidateQueries({ queryKey: ['journal'] }),
      ])
    },
  })
  return (
    <div className="grid gap-2">
      <p className="flex flex-wrap items-center gap-x-2">
        {entry.count !== null && <span className="tabular font-semibold text-ink">{entry.count} picked</span>}
        <Button
          look="ghost"
          size="sm"
          className="-ml-3"
          aria-expanded={editing}
          onClick={() => setEditing(!editing)}
        >
          {entry.count === null ? 'Say how many' : 'Change'}
        </Button>
      </p>
      {editing && (
        <HowMany
          question="How many did you pick?"
          start={entry.count ?? 1}
          other={entry.count === null ? 'Cancel' : 'Clear'}
          disabled={save.isPending}
          onSave={(count) => save.mutate(count)}
          onOther={() => (entry.count === null ? setEditing(false) : save.mutate(null))}
        />
      )}
      <ErrorText error={save.error} />
    </div>
  )
}

// Today's answers can be undone from here, each on its own, for the one tapped by mistake.
export function History({
  potId,
  day,
  timezone,
  fold,
  onToast,
}: {
  potId: number
  day: string
  timezone: string
  fold?: number
  onToast: CareEvents['onToast']
}) {
  const heading = useId()
  const list = useId()
  const history = usePotHistory(potId)
  const undo = useUndo(onToast)
  const title = useRef<HTMLHeadingElement>(null)
  // The entries a press revealed, which alone fade in: one that a new entry later pushes past the fold does not.
  const [revealed, setRevealed] = useState<ReadonlySet<number> | null>(null)
  const entries = history.data ?? []
  const folded = fold === undefined ? 0 : entries.length - fold
  if (revealed && folded <= 0) setRevealed(null)
  const shown = folded > 0 && !revealed ? entries.slice(0, fold) : entries
  // A disclosure that goes while it has focus leaves it on the heading, not lost to the page.
  const disclosure = useCallback(
    (node: HTMLButtonElement | null) => () => {
      if (node === document.activeElement) title.current?.focus()
    },
    [],
  )
  return (
    <section className="grid gap-3 pt-1">
      <h4 ref={title} id={heading} tabIndex={-1} className="text-lg font-semibold outline-none">
        History
      </h4>
      <ErrorText error={history.error ?? undo.error} />
      {history.isPending && (
        <div aria-hidden className="grid gap-3">
          {[0, 1].map((k) => (
            <div key={k} className="skeleton h-10 rounded-[0.75rem]" />
          ))}
        </div>
      )}
      {history.data?.length === 0 && <p className="text-sm text-ink-soft">Nothing logged for this pot yet.</p>}
      <ol id={list} aria-labelledby={heading} className="relative grid gap-4 text-sm">
        {shown.map((entry, index) => (
          <li
            key={entry.id}
            className={
              'relative grid grid-cols-[1.25rem_1fr] gap-x-3 ' +
              (revealed?.has(entry.id) ? 'animate-[fade-in_200ms_var(--ease-out)_both] motion-reduce:animate-none' : '')
            }
          >
            {index < shown.length - 1 && (
              <span aria-hidden className="absolute top-4 bottom-[-1rem] left-[0.56rem] w-px bg-ink/12" />
            )}
            <span
              aria-hidden
              className={`relative mt-1 size-3 justify-self-center rounded-full ring-4 ring-paper ${DOTS[entry.action]}`}
            />
            <div className="grid gap-0.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                <p className="flex flex-wrap gap-x-1.5">
                  <span className="font-bold">{careWords(entry)}</span>
                  {entry.plant_name && <span className="text-ink-soft">{entry.plant_name}</span>}
                </p>
                <p className="text-xs font-semibold text-ink-soft">{dayLabel(entry.created_at, day, timezone)}</p>
              </div>
              {entry.action !== 'stage_changed' && entry.action !== 'grew' && entry.note && <p className="break-words text-ink-soft">{entry.note}</p>}
              {entry.countable && <PickedCount potId={potId} entry={entry} />}
              {entry.photo_url && (
                <a href={privateUrl(entry.photo_url)} target="_blank" rel="noreferrer" className="mt-1 block w-fit">
                  <img
                    src={privateUrl(entry.photo_url)}
                    alt="Photo"
                    className="size-16 rounded-[0.75rem] object-cover ring-1 ring-line"
                  />
                </a>
              )}
              {entry.can_undo && (
                <Button
                  look="ghost"
                  size="sm"
                  aria-label={`Undo ${careWords(entry)}`}
                  className="-ml-3 justify-self-start"
                  disabled={undo.isPending}
                  onClick={() => undo.mutate({ logIds: [entry.id], potIds: [potId], care: entry.action })}
                >
                  Undo
                </Button>
              )}
            </div>
          </li>
        ))}
      </ol>
      {folded > 0 && (
        <Button
          ref={disclosure}
          look="ghost"
          size="sm"
          aria-expanded={!!revealed}
          aria-controls={list}
          className="-ml-3 justify-self-start"
          onClick={() => setRevealed(revealed ? null : new Set(entries.slice(fold).map(({ id }) => id)))}
        >
          {revealed ? 'Show fewer' : `Show ${folded} more`}
          <ChevronIcon
            size={16}
            className={'transition-transform duration-200 ease-(--ease-out) motion-reduce:transition-none ' + (revealed ? '-rotate-90' : 'rotate-90')}
          />
        </Button>
      )}
    </section>
  )
}
