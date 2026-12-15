import { useState } from 'react'
import { useJournal } from '../api/queries'
import type { Quest } from '../api/types'
import { STAGE_LABELS } from '../labels'
import { dayWords, onDay, Print, Viewer } from './Journal'
import { PlantPhoto } from './PhotoInput'

// The photo from the day the open problem was noticed, small, to compare against at the check back.
function NoticedPhoto({ plantId }: { plantId: number }) {
  const thread = useJournal(plantId).data?.threads.at(-1)
  const [viewing, setViewing] = useState(false)
  const photo = thread && !thread.outcome && thread.photo
  if (!photo) return null
  return (
    <div className="flex items-center gap-3 pt-1">
      <Print
        id={photo.id}
        src={`${photo.url}?thumb=1`}
        label={`Photo from ${dayWords(photo.day)}`}
        className="w-20 shrink-0"
        onOpen={() => setViewing(true)}
      >
        {onDay(photo.day, { month: 'short', day: 'numeric' })}
      </Print>
      <p className="text-sm leading-snug text-ink-soft">How it looked when you noticed. Compare it with today.</p>
      {viewing && (
        <Viewer
          title="Photo from when you noticed"
          photos={[photo]}
          start={0}
          detail={(shot) => STAGE_LABELS[shot.stage]}
          onClose={() => setViewing(false)}
        />
      )}
    </div>
  )
}

// What a Look in card adds beside its answers: a camera, or at a check back the photo from the day it began.
export function LookInPhoto({ quest }: { quest: Quest }) {
  const name = useJournal(quest.plant_id).data?.plant.name
  if (quest.kind !== 'look_in') return null
  return quest.check_back ? (
    <NoticedPhoto plantId={quest.plant_id} />
  ) : (
    <PlantPhoto potId={quest.pot_id} plantId={quest.plant_id} name={name ?? 'plant'} />
  )
}
