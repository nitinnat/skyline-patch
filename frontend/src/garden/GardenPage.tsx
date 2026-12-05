import { useState } from 'react'
import { Link } from 'react-router'
import { useToday } from '../api/queries'
import { useToast } from '../components/Toast'
import { Button, ErrorText } from '../components/ui'
import { GardenLayout } from '../setup/AreaLayout'
import { AreaScene } from './AreaScene'
import { CoinFlight, type Flight, flightFrom } from './CoinFlight'
import { PotSheet } from './PotSheet'
import { QuestList } from './QuestList'
import { todayPots } from './sceneModel'
import { WeatherBar } from './WeatherBar'

const column = 'mx-auto w-full max-w-xl'

const toSetup = (
  <Link to="/setup" className="font-semibold text-leaf underline">
    Go to Setup
  </Link>
)

export function GardenPage({ timezone }: { timezone: string }) {
  const today = useToday()
  const [areaId, setAreaId] = useState<number>()
  const [potId, setPotId] = useState<number>()
  const [flight, setFlight] = useState<Flight>()
  const [editing, setEditing] = useState(false)
  const [landed] = useState(() => () => setFlight(undefined))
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
    <div className="flex flex-col gap-4 pb-4">
      <div className={column}>
        <WeatherBar weather={weather} headline={headline} />
      </div>
      {shown ? (
        <>
          <div className={`${column} flex gap-2 px-4`}>
            <div role="tablist" aria-label="Areas" className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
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
            <Button look={editing ? 'primary' : 'quiet'} className="shrink-0" onClick={() => setEditing(!editing)}>
              {editing ? 'Done' : 'Edit layout'}
            </Button>
          </div>
          {editing ? (
            <GardenLayout areaId={shown.id} />
          ) : shown.pots.length ? (
            <AreaScene
              area={shown}
              pots={todayPots(shown.pots, quests)}
              selectedPotId={pot?.id}
              covered={!!pot}
              onPotTap={setPotId}
            />
          ) : (
            <p className={`${column} px-4`}>No pots here yet. {toSetup}</p>
          )}
          <div className={column}>
            <QuestList
              areas={areas}
              quests={quests}
              onSelect={(id) => {
                setAreaId(areas.find((area) => area.pots.some((candidate) => candidate.id === id))?.id)
                setPotId(id)
              }}
            />
          </div>
        </>
      ) : (
        <p className={`${column} px-4`}>Your garden has no areas yet. {toSetup}</p>
      )}
      {pot && (
        <PotSheet
          key={pot.id}
          pot={pot}
          quests={quests}
          day={day}
          timezone={timezone}
          onToast={show}
          onPaid={() => setFlight(flightFrom(pot.id))}
          onClose={() => setPotId(undefined)}
        />
      )}
      {toast}
      {flight && <CoinFlight key={flight.id} {...flight} onDone={landed} />}
    </div>
  )
}
