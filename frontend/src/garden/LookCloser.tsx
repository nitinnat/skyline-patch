import { Dialog } from '@base-ui/react/dialog'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateHistory, keys, useToday } from '../api/queries'
import type { Symptom, SymptomOut } from '../api/types'
import { CloseIcon, JournalIcon, LeafIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText } from '../components/ui'
import { keysOf, SYMPTOM_LABELS } from '../labels'
import { type LookCloserAsk, lookCloser, MarkBadge } from './care'
import { PlantPhoto } from './PhotoInput'

const SWATCHES: Record<Symptom, string> = {
  yellow_leaves: 'bg-sun',
  drooping: 'bg-leaf',
  spots: 'bg-wood',
  pests: 'bg-berry',
  crispy_edges: 'bg-coin-deep',
  not_growing: 'bg-ink/25',
}

const enter = 'animate-[card-in_320ms_var(--ease-out)_both] motion-reduce:animate-none'

export const checkBackWords = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

type Step = { kind: 'asking' } | { kind: 'tip'; thread: SymptomOut }

function Steps({ ask, name, potId, onDone }: { ask: LookCloserAsk; name: string; potId: number; onDone: () => void }) {
  const client = useQueryClient()
  const [step, setStep] = useState<Step>({ kind: 'asking' })
  const look = useMutation({
    mutationFn: (symptom: Symptom) => api.lookCloser(ask.plantId, symptom),
    onSuccess: (thread) => {
      play('look')
      setStep({ kind: 'tip', thread })
      return Promise.all([
        client.invalidateQueries({ queryKey: keys.journal(ask.plantId) }),
        invalidateHistory(client, potId),
      ])
    },
  })
  if (step.kind === 'tip')
    return (
      <div key="tip" className={`grid gap-4 ${enter}`}>
        <div className="flex items-center gap-2 text-xs font-extrabold tracking-[0.08em] text-leaf-deep uppercase">
          <LeafIcon size={18} />
          Try this
        </div>
        <Dialog.Description className="text-[0.975rem] leading-relaxed text-pretty text-ink">
          {step.thread.tip}
        </Dialog.Description>
        <p className="flex items-start gap-2.5 rounded-[0.9rem] bg-gem-soft/70 px-3.5 py-3 text-sm font-semibold text-ink-soft">
          <JournalIcon size={18} className="mt-px shrink-0 text-gem" />
          <span>
            Saved to the {name}'s journal. I'll check back with you on {checkBackWords(step.thread.check_back_on)}.
          </span>
        </p>
        <PlantPhoto potId={potId} plantId={ask.plantId} name={name} line="A photo now makes it easy to compare when I check back." />
        <Button look="primary" size="lg" onClick={onDone}>
          Got it
        </Button>
      </div>
    )
  return (
    <div key="asking" className="grid gap-4">
      <Dialog.Description className="text-sm font-semibold text-ink-soft">
        What do you see? Pick the closest one.
      </Dialog.Description>
      <ul aria-label="What you see" className="grid grid-cols-2 gap-2">
        {keysOf(SYMPTOM_LABELS).map((symptom, index) => (
          <li key={symptom} className={enter} style={{ animationDelay: `${40 + index * 30}ms` }}>
            <button
              type="button"
              disabled={look.isPending}
              aria-pressed={look.variables === symptom && look.isPending}
              onClick={() => look.mutate(symptom)}
              className={
                'pressable flex min-h-12 w-full items-center gap-2.5 rounded-[0.9rem] bg-cream px-3 text-left font-bold ' +
                'shadow-chip ring-1 ring-line transition-[opacity,box-shadow] duration-150 disabled:opacity-60 ' +
                'aria-pressed:opacity-100 aria-pressed:ring-2 aria-pressed:ring-leaf/60'
              }
            >
              <span aria-hidden className={`size-3 shrink-0 rounded-full ${SWATCHES[symptom]}`} />
              {SYMPTOM_LABELS[symptom]}
            </button>
          </li>
        ))}
      </ul>
      <ErrorText error={look.error} />
      <Button look="ghost" size="sm" disabled={look.isPending} onClick={onDone}>
        Not sure, skip for now
      </Button>
    </div>
  )
}

// Opens after an answer that says something is off, over whichever sheet asked, and asks once what the plant shows.
// It leaves the rest of the screen live, so the reward and the farm's visit still play out around it.
export function LookCloser() {
  const [ask, setAsk] = useState<LookCloserAsk | null>(null)
  useEffect(() => lookCloser.host(setAsk), [])
  const today = useToday().data
  const pot = today?.areas.flatMap(({ pots }) => pots).find(({ plants }) => plants.some(({ id }) => id === ask?.plantId))
  const plant = pot?.plants.find(({ id }) => id === ask?.plantId)
  const [open, setOpen] = useState(true)
  if (!ask || !pot || !plant) return null
  return (
    <Dialog.Root
      key={`${ask.plantId}-${ask.again}`}
      open={open}
      modal={false}
      onOpenChange={setOpen}
      onOpenChangeComplete={(next) => {
        if (next) return
        setAsk(null)
        setOpen(true)
      }}
    >
      <Dialog.Portal>
        <Dialog.Popup
          className={
            'fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-50 mx-auto grid max-w-[26rem] gap-4 rounded-panel ' +
            'bg-paper p-5 shadow-float ring-1 ring-line outline-none lg:top-1/2 lg:bottom-auto lg:-translate-y-1/2 ' +
            'transition-[opacity,translate,scale] duration-250 ease-(--ease-out) data-ending-style:translate-y-2 ' +
            'data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:translate-y-3 ' +
            'data-starting-style:scale-[0.98] data-starting-style:opacity-0 motion-reduce:translate-y-0 motion-reduce:scale-100'
          }
        >
          <header className="flex items-start gap-3">
            <MarkBadge mark="look_in" size="sm" />
            <Dialog.Title className="min-w-0 flex-1 pt-1.5 font-display text-[1.3rem] leading-tight font-semibold text-balance">
              {ask.again ? `How does the ${plant.name} look now?` : `Look closer at the ${plant.name}`}
            </Dialog.Title>
            <Dialog.Close
              aria-label="Close"
              className="pressable -mt-1 -mr-1 grid size-11 shrink-0 place-items-center rounded-full bg-ink/[0.06] text-ink-soft"
            >
              <CloseIcon size={20} />
            </Dialog.Close>
          </header>
          <Steps ask={ask} name={plant.name} potId={pot.id} onDone={() => setOpen(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
