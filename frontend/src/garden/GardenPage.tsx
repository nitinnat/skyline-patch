import { useState } from 'react'
import { Link } from 'react-router'
import { useToday } from '../api/queries'
import { useToast } from '../components/Toast'
import { Button, ErrorText } from '../components/ui'
import { AreaMap } from './AreaMap'
import { PotSheet } from './PotSheet'
import { QuestList } from './QuestList'
import { WeatherBar } from './WeatherBar'

const toSetup = (
  <Link to="/setup" className="font-semibold text-leaf underline">
    Go to Setup
  </Link>
)

export function GardenPage({ timezone }: { timezone: string }) {
  const today = useToday()
  const [areaId, setAreaId] = useState<number>()
  const [potId, setPotId] = useState<number>()
  const { toast, show } = useToast()
  if (!today.data)
    return today.isError ? (
      <div className="grid justify-items-start gap-3 p-4">
        <ErrorText error={today.error} />
        <Button onClick={() => today.refetch()}>Try again</Button>
      </div>
    ) : (
      <p className="p-4">Loading...</p>
    )
  const { areas, quests, weather, headline, day } = today.data
  const shown = areas.find(({ id }) => id === areaId) ?? areas[0]
  const pot = shown?.pots.find(({ id }) => id === potId)
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 pb-4">
      <WeatherBar weather={weather} headline={headline} />
      {shown ? (
        <>
          <div role="tablist" aria-label="Areas" className="flex gap-2 overflow-x-auto px-4">
            {areas.map((area) => (
              <Button
                key={area.id}
                role="tab"
                aria-selected={area === shown}
                look={area === shown ? 'primary' : 'quiet'}
                className="shrink-0"
                onClick={() => setAreaId(area.id)}
              >
                {area.name}
              </Button>
            ))}
          </div>
          {shown.pots.length ? (
            <AreaMap area={shown} quests={quests} onSelect={setPotId} />
          ) : (
            <p className="px-4">No pots here yet. {toSetup}</p>
          )}
          <QuestList
            areas={areas}
            quests={quests}
            onSelect={(id) => {
              setAreaId(areas.find((area) => area.pots.some((candidate) => candidate.id === id))?.id)
              setPotId(id)
            }}
          />
        </>
      ) : (
        <p className="px-4">Your garden has no areas yet. {toSetup}</p>
      )}
      {pot && (
        <PotSheet
          key={pot.id}
          pot={pot}
          quests={quests}
          day={day}
          timezone={timezone}
          onToast={show}
          onClose={() => setPotId(undefined)}
        />
      )}
      {toast}
    </div>
  )
}
