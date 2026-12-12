import { useState } from 'react'
import type { Stage, TodayPlant } from '../api/types'
import { CloseIcon } from '../components/icons'
import { Button, IconButton } from '../components/ui'
import { STAGE_LABELS } from '../labels'
import type { Season } from '../world/season'

type Offered = Extract<Stage, 'dormant' | 'growing'>

export interface Offer {
  season: Season
  day: string
}

// A plant that drops its leaves rests through winter and leafs out in spring. Its stage stays the gardener's report,
// so the farm only offers the change.
function offeredStage({ deciduous, stage }: Pick<TodayPlant, 'deciduous' | 'stage'>, season: Season): Offered | null {
  if (!deciduous) return null
  if (season === 'winter') return stage === 'dormant' ? null : 'dormant'
  return season === 'spring' && stage === 'dormant' ? 'growing' : null
}

const WORDS: Record<Offered, (name: string) => string> = {
  dormant: (name) => `The ${name} rests bare through winter. Mark it Dormant?`,
  growing: () => 'Leafing out? Mark it Growing.',
}

// The season a garden day falls in, by the month it began, so a dismissal holds until the next one.
function seasonBegun(day: string) {
  const [year, month] = day.split('-').map(Number)
  return month < 3 ? `${year - 1}-12` : `${year}-${month - (month % 3)}`
}

export function StageOffer({
  plant,
  offer: { season, day },
  pending,
  onMark,
}: {
  plant: TodayPlant
  offer: Offer
  pending: boolean
  onMark: (stage: Stage) => void
}) {
  const key = `stage-offer:${plant.id}`
  const begun = seasonBegun(day)
  const [dismissed, setDismissed] = useState(() => window.localStorage.getItem(key) === begun)
  const stage = offeredStage(plant, season)
  if (!stage || dismissed) return null
  return (
    <div className="flex items-center gap-2 rounded-card bg-cream/70 py-1 pr-1 pl-3 ring-1 ring-line">
      <p className="flex-1 text-[0.8125rem] font-semibold text-ink-soft">{WORDS[stage](plant.name)}</p>
      <Button size="sm" disabled={pending} onClick={() => onMark(stage)}>
        Mark {STAGE_LABELS[stage]}
      </Button>
      <IconButton
        label="Not now"
        look="ghost"
        onClick={() => {
          window.localStorage.setItem(key, begun)
          setDismissed(true)
        }}
      >
        <CloseIcon size={16} />
      </IconButton>
    </div>
  )
}
