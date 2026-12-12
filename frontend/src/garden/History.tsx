import { useQuery } from '@tanstack/react-query'
import { useId } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import type { LogAction } from '../api/types'
import { ErrorText } from '../components/ui'
import { careWords, dayLabel } from '../labels'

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
}

export const usePotHistory = (potId: number) =>
  useQuery({ queryKey: keys.history(potId), queryFn: () => api.getHistory(potId, SHOWN) })

export const useWateredToday = (potId: number, day: string, timezone: string) =>
  usePotHistory(potId).data?.some(({ action, created_at }) => action === 'watered' && dayLabel(created_at, day, timezone) === 'Today')

export function History({ potId, day, timezone }: { potId: number; day: string; timezone: string }) {
  const heading = useId()
  const history = usePotHistory(potId)
  return (
    <section className="grid gap-3 pt-1">
      <h4 id={heading} className="text-lg font-semibold">
        History
      </h4>
      <ErrorText error={history.error} />
      {history.isPending && (
        <div aria-hidden className="grid gap-3">
          {[0, 1].map((k) => (
            <div key={k} className="skeleton h-10 rounded-[0.75rem]" />
          ))}
        </div>
      )}
      {history.data?.length === 0 && <p className="text-sm text-ink-soft">Nothing logged for this pot yet.</p>}
      <ol aria-labelledby={heading} className="relative grid gap-4 text-sm">
        {history.data?.map((entry, index) => (
          <li key={entry.id} className="relative grid grid-cols-[1.25rem_1fr] gap-x-3">
            {index < history.data.length - 1 && (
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
              {entry.action !== 'stage_changed' && entry.action !== 'grew' && entry.note && <p className="text-ink-soft">{entry.note}</p>}
              {entry.photo_url && (
                <a href={entry.photo_url} target="_blank" rel="noreferrer" className="mt-1 block w-fit">
                  <img
                    src={entry.photo_url}
                    alt="Photo"
                    className="size-16 rounded-[0.75rem] object-cover ring-1 ring-line"
                  />
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
