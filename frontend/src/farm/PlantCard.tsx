import { useToday } from '../api/queries'
import type { FarmPot } from '../api/types'
import { ACTION_LABELS, dayLabel, plantNames, STAGE_LABELS } from '../labels'
import { Panel } from './Panel'

export function PlantCard({ pot, timezone }: { pot: FarmPot; timezone: string }) {
  const today = useToday()
  const care = pot.last_care
  return (
    <Panel label={plantNames(pot.plants) || 'Empty pot'}>
      {pot.plants.length ? (
        <>
          <ul>
            {pot.plants.map((plant) => (
              <li key={plant.id} className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-semibold">{plant.name}</span>
                <span className="text-sm">{STAGE_LABELS[plant.stage]}</span>
              </li>
            ))}
          </ul>
          {pot.sheltered && <p>Sheltered</p>}
          <p>
            {care
              ? ACTION_LABELS[care.action] +
                (today.data ? ` ${dayLabel(care.created_at, today.data.day, timezone).toLowerCase()}` : '')
              : 'No care logged yet.'}
          </p>
          {pot.open_quests.length > 0 && (
            <div>
              <p>Waiting in the garden:</p>
              <ul className="list-disc pl-5">
                {pot.open_quests.map((title, index) => (
                  <li key={index}>{title}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-sm">Care is logged in Garden.</p>
        </>
      ) : (
        <p>An empty pot.</p>
      )}
    </Panel>
  )
}
