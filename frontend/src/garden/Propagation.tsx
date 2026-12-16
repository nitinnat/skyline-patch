import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { invalidateHistory, keys } from '../api/queries'
import type { CareAction, PropagationMethod, TodayPlant } from '../api/types'
import { LeafIcon } from '../components/icons'
import { buzz, play } from '../components/sound'
import { ErrorText } from '../components/ui'
import type { CareEvents } from './care'
import { EarlierDay } from './EarlierDay'

const METHODS: { method: PropagationMethod; label: string; noun: string; verb: string }[] = [
  { method: 'cutting', label: 'Cutting', noun: 'cuttings', verb: 'Took a cutting' },
  { method: 'division', label: 'Division', noun: 'dividing', verb: 'Divided' },
  { method: 'seed', label: 'Seed', noun: 'seed', verb: 'Saved seed' },
]
const ACTIONS: Record<PropagationMethod, CareAction> = { cutting: 'cutting', division: 'divided', seed: 'seed_saved' }
const HYBRID = {
  text: "Seed saved from an F1 hybrid does not come true: its plants are a new mix of the parents' traits.",
  source: 'https://extension.umn.edu/planting-and-growing-guides/saving-vegetable-seeds',
}

const site = (url: string) => new URL(url).hostname.replace(/^www\./, '')

export function Source({ url }: { url: string }) {
  return (
    <a href={url} target="_blank" rel="noreferrer" className="font-bold text-leaf-deep underline underline-offset-2">
      {site(url)}
    </a>
  )
}

// A record of real propagation, beside what extension sources say suits the species. It pays nothing.
export function Propagation({
  potId,
  plant,
  onToast,
}: {
  potId: number
  plant: TodayPlant
  onToast: CareEvents['onToast']
}) {
  const client = useQueryClient()
  const facts = plant.propagation
  const [chosen, setChosen] = useState(METHODS.find(({ method }) => facts?.[method]) ?? METHODS[0])
  const log = useMutation({
    mutationFn: ({ method, on }: { method: PropagationMethod; on?: string }) => api.propagate(plant.id, method, on),
    onMutate: () => {
      play('tap')
      buzz(10)
    },
    onSuccess: ({ message, log_id, can_undo }, { method }) => {
      const care = ACTIONS[method]
      onToast(message, undefined, can_undo ? { logIds: [log_id], potIds: [potId], care } : undefined)
      return Promise.all([invalidateHistory(client, potId), client.invalidateQueries({ queryKey: keys.farm })])
    },
    onError: () => play('deny'),
  })
  const fact = facts?.[chosen.method]
  return (
    <section aria-label={`More ${plant.name}`} className="grid gap-2.5 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <h3 className="px-0.5 font-bold">Make more {plant.name}</h3>
      <div className="grid grid-cols-3 gap-1 rounded-full bg-paper p-1 ring-1 ring-line">
        {METHODS.map((option) => (
          <button
            key={option.method}
            type="button"
            aria-pressed={option === chosen}
            className={
              'pressable flex min-h-10 items-center justify-center gap-1 rounded-full px-2 text-sm font-bold ' +
              'transition-[background-color,color] duration-150 ease-(--ease-out) ' +
              (option === chosen ? 'bg-cream text-ink shadow-chip ring-1 ring-leaf/50' : 'text-ink-soft')
            }
            onClick={() => setChosen(option)}
          >
            {facts?.[option.method] && <LeafIcon size={14} />}
            {option.label}
          </button>
        ))}
      </div>
      <p className="px-0.5 text-[0.8125rem] text-ink">
        {fact ??
          (facts
            ? `The sources here say nothing of ${chosen.noun} for ${plant.name}.`
            : `No sourced propagation facts for ${plant.name} yet.`)}
      </p>
      {chosen.method === 'seed' && (
        <p className="px-0.5 text-xs text-ink-soft">
          {HYBRID.text} <Source url={HYBRID.source} />
        </p>
      )}
      <button
        type="button"
        disabled={log.isPending}
        className="pressable flex min-h-11 w-fit items-center gap-2 rounded-full bg-paper py-1 pr-4 pl-1 text-sm font-bold text-ink shadow-chip ring-1 ring-line disabled:opacity-60"
        onClick={() => log.mutate({ method: chosen.method })}
      >
        <span className="grid size-9 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
          <LeafIcon size={18} />
        </span>
        {chosen.verb}
      </button>
      <EarlierDay verb={chosen.verb} potIds={[potId]} disabled={log.isPending} onPick={(on) => log.mutate({ method: chosen.method, on })} />
      <ErrorText error={log.error} />
      {facts && (
        <p className="flex flex-wrap gap-x-2 px-0.5 text-xs text-ink-soft">
          Sources:
          {facts.sources.map((url) => (
            <Source key={url} url={url} />
          ))}
        </p>
      )}
    </section>
  )
}
