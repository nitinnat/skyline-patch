import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { invalidateCoinsAndQuests, invalidateHistory, keys } from '../api/queries'
import type { ActionOut, CompleteIn, Quest, QuestKind, TodayPot } from '../api/types'
import { Button, ErrorText, Field, Sheet } from '../components/ui'
import { dayLabel, plantNames } from '../labels'
import { History, usePotHistory } from './History'
import { PhotoInput } from './PhotoInput'
import { ShelterSwitch, StageSelect } from './PotSettings'

type Send = (note: string | null) => Promise<ActionOut>

const ANSWERS: Record<QuestKind, [CompleteIn['answer'], string][]> = {
  water: [],
  protect: [['done', 'Sheltered it']],
  bring_out: [['done', 'Brought it out']],
  look_in: [
    ['looks_good', 'Looks good'],
    ['something_off', "Something's off"],
  ],
}

export function PotSheet({
  pot,
  quests,
  day,
  timezone,
  onToast,
  onPaid,
  onClose,
}: {
  pot: TodayPot
  quests: Quest[]
  day: string
  timezone: string
  onToast: (message: string) => void
  onPaid: () => void
  onClose: () => void
}) {
  const client = useQueryClient()
  const [draft, setDraft] = useState('')
  const [logId, setLogId] = useState<number>()
  const history = usePotHistory(pot.id).data
  const photoLogId = logId ?? history?.[0]?.id
  const wateredToday = history?.some(
    ({ action, created_at }) => action === 'watered' && dayLabel(created_at, day, timezone) === 'Today',
  )
  const care = useMutation({
    mutationFn: (send: Send) => send(draft.trim() || null),
    onSuccess: ({ log_id, message, coins_earned }) => {
      setDraft('')
      setLogId(log_id)
      onToast(message)
      if (coins_earned) onPaid()
      return Promise.all([invalidateCoinsAndQuests(client), invalidateHistory(client, pot.id)])
    },
    onError: () => {
      client.invalidateQueries({ queryKey: keys.today })
    },
  })
  const answer = (label: string, send: Send) => (
    <Button
      key={label}
      look="primary"
      className="h-14 text-lg"
      disabled={care.isPending}
      onClick={() => care.mutate(send)}
    >
      {label}
    </Button>
  )
  return (
    <Sheet title={plantNames(pot.plants) || 'Empty pot'} onClose={onClose}>
      {pot.plants.map((plant) => (
        <StageSelect key={plant.id} potId={pot.id} plant={plant} />
      ))}
      {pot.plants.length ? (
        <>
          {pot.rest_reason && (
            <div>
              <p>{pot.rest_reason}</p>
              <p className="text-sm">No need to water today.</p>
            </div>
          )}
          <div className="grid gap-1">
            <Field label="Note (optional)" value={draft} onChange={(event) => setDraft(event.target.value)} />
            <p className="text-sm">Goes with the next thing you log.</p>
          </div>
          {quests
            .filter((quest) => quest.pot_id === pot.id && quest.status === 'open' && quest.kind === 'water')
            .map((quest) => (
              <p key={quest.id}>{quest.reason}</p>
            ))}
          {wateredToday && <p>Watered today.</p>}
          <div className="grid grid-cols-2 gap-2">
            {answer('Watered', (note) => api.waterPot(pot.id, { answer: 'watered', note }))}
            {answer('Soil still wet', (note) => api.waterPot(pot.id, { answer: 'soil_wet', note }))}
          </div>
          {quests
            .filter((quest) => quest.pot_id === pot.id && quest.status === 'open' && quest.kind !== 'water')
            .map((quest) => (
              <div key={quest.id} role="group" aria-label={quest.title} className="grid gap-2">
                <p className="font-semibold">{quest.title}</p>
                <p>{quest.reason}</p>
                <div className="grid auto-cols-fr grid-flow-col gap-2">
                  {ANSWERS[quest.kind].map(([choice, label]) =>
                    answer(label, (note) => api.completeQuest(quest.id, { answer: choice, note })),
                  )}
                </div>
              </div>
            ))}
          <ErrorText error={care.error} />
          <PhotoInput
            key={photoLogId}
            potId={pot.id}
            logId={photoLogId}
            hasPhoto={history?.some(({ id, photo_url }) => id === photoLogId && photo_url)}
          />
        </>
      ) : (
        <p>This pot is empty. Add a plant in Setup.</p>
      )}
      <ShelterSwitch
        pot={pot}
        asked={quests.some(
          ({ pot_id, status, kind }) =>
            pot_id === pot.id && status === 'open' && (kind === 'protect' || kind === 'bring_out'),
        )}
      />
      <History potId={pot.id} day={day} timezone={timezone} />
    </Sheet>
  )
}
