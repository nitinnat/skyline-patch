import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { privateUrl } from '../api/laptop'
import { keys } from '../api/queries'
import type { MadeBatch } from '../api/types'
import { CameraIcon, CheckIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { onDay } from '../garden/Journal'

const day = (on: string) => onDay(on, { month: 'short', day: 'numeric' })

function Batch({ batch }: { batch: MadeBatch }) {
  const client = useQueryClient()
  const [asking, setAsking] = useState(false)
  const log = useMutation({
    mutationFn: (file?: File) => api.makeReal(batch.id, file),
    onSuccess: async () => {
      play('pick')
      await Promise.all(
        [keys.recipeBook, keys.pantry, ['photos']].map((queryKey) => client.invalidateQueries({ queryKey })),
      )
    },
    onError: () => play('deny'),
  })
  return (
    <li className="grid gap-1.5 py-1.5">
      <div className="flex min-h-11 items-center gap-2.5">
        {batch.photo_url ? (
          <img src={privateUrl(`${batch.photo_url}?thumb=1`)} alt="" className="size-10 shrink-0 rounded-md object-cover ring-2 ring-coin" />
        ) : (
          batch.made_real_on && (
            <span className="grid size-10 shrink-0 place-items-center rounded-md bg-coin-soft text-coin-deep ring-2 ring-coin">
              <CheckIcon size={18} />
            </span>
          )
        )}
        <span className="grid min-w-0 flex-1 gap-0.5 leading-tight">
          <span className="truncate text-sm font-bold">
            {batch.produce}, {day(batch.made_on)}
          </span>
          {batch.made_real_on && (
            <span className="text-xs font-bold text-coin-deep">Made for real, logged {day(batch.made_real_on)}</span>
          )}
        </span>
        {!batch.made_real_on && !asking && (
          <Button size="sm" onClick={() => setAsking(true)}>
            I made this for real
          </Button>
        )}
      </div>
      {!batch.made_real_on && asking && (
        <div className="flex flex-wrap items-center gap-2 rounded-card bg-coin-soft/70 p-2 ring-1 ring-coin/40">
          <span className="w-full px-1 text-xs text-pretty text-ink-soft">
            Log that you also made this in your own kitchen. A photo goes into the Album.
          </span>
          <label className="pressable flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full bg-cream px-3.5 text-sm font-bold shadow-chip ring-1 ring-line has-disabled:cursor-default has-disabled:opacity-60 has-focus-visible:outline-3 has-focus-visible:outline-coin">
            <CameraIcon size={18} /> With a photo
            <input
              type="file"
              accept="image/*"
              capture="environment"
              aria-label={`Photo of the ${batch.produce} batch`}
              className="sr-only"
              disabled={log.isPending}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) log.mutate(file)
              }}
            />
          </label>
          <Button size="sm" disabled={log.isPending} onClick={() => log.mutate(undefined)}>
            No photo
          </Button>
          <button
            type="button"
            className="pressable ml-auto min-h-10 px-2 text-sm font-bold text-ink-soft"
            onClick={() => setAsking(false)}
          >
            Not yet
          </button>
        </div>
      )}
      {log.isError && <ErrorText error={log.error} />}
    </li>
  )
}

// The batches of one method, each of which he can log once as also made in his real kitchen, with a photo or without.
export function MadeForReal({ batches }: { batches: MadeBatch[] }) {
  return (
    <ul aria-label="Batches" className="grid divide-y divide-line">
      {batches.map((batch) => (
        <Batch key={batch.id} batch={batch} />
      ))}
    </ul>
  )
}
