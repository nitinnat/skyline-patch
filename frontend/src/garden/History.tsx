import { useQuery } from '@tanstack/react-query'
import { useId } from 'react'
import { api } from '../api/client'
import { keys } from '../api/queries'
import { ErrorText } from '../components/ui'
import { careWords, dayLabel } from '../labels'

const SHOWN = 10

export const usePotHistory = (potId: number) =>
  useQuery({ queryKey: keys.history(potId), queryFn: () => api.getHistory(potId, SHOWN) })

export function History({ potId, day, timezone }: { potId: number; day: string; timezone: string }) {
  const heading = useId()
  const history = usePotHistory(potId)
  return (
    <section className="grid gap-2">
      <h4 id={heading} className="font-semibold">
        History
      </h4>
      <ErrorText error={history.error} />
      {history.data?.length === 0 && <p className="text-sm">Nothing logged for this pot yet.</p>}
      <ul aria-labelledby={heading} className="grid gap-2 text-sm">
        {history.data?.map((entry) => (
          <li key={entry.id} className="grid gap-0.5 border-t border-wood/30 pt-2">
            <div className="flex flex-wrap justify-between gap-x-3">
              <p className="flex flex-wrap gap-x-2">
                <span className="font-semibold">{careWords(entry)}</span>
                {entry.plant_name && <span>{entry.plant_name}</span>}
              </p>
              <p>{dayLabel(entry.created_at, day, timezone)}</p>
            </div>
            {entry.action !== 'stage_changed' && entry.note && <p>{entry.note}</p>}
            {entry.photo_url && (
              <a href={entry.photo_url} target="_blank" rel="noreferrer" className="w-fit underline">
                Photo
              </a>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
