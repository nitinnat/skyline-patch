import { useState } from 'react'
import type { Garden } from '../api/types'
import { Button } from '../components/ui'
import { AreaEditor, AreaRow } from './AreaEditor'
import { GardenForm } from './GardenForm'
import { PotGrid } from './PotGrid'

export function SetupPage({ garden }: { garden: Garden | null }) {
  const [areaId, setAreaId] = useState<number>()
  const [adding, setAdding] = useState(false)
  if (!garden) return <GardenForm />
  const shown = garden.areas.find(({ id }) => id === areaId) ?? garden.areas[0]
  return (
    <div className="mx-auto grid max-w-xl gap-8 p-4">
      <header className="grid gap-1">
        <h2 className="text-xl font-semibold">{garden.name}</h2>
        <p>List the areas of your garden, then place each pot and say what grows in it.</p>
      </header>
      <section className="grid gap-3">
        <h3 className="text-lg font-semibold">Areas</h3>
        {garden.areas.map((area) => (
          <AreaRow key={area.id} area={area} />
        ))}
        {!garden.areas.length ? (
          <AreaEditor />
        ) : adding ? (
          <AreaEditor onClose={() => setAdding(false)} />
        ) : (
          <Button onClick={() => setAdding(true)}>Add area</Button>
        )}
      </section>
      {shown && (
        <section className="grid min-w-0 gap-3">
          <h3 className="text-lg font-semibold">Pots and plants</h3>
          {garden.areas.length > 1 && (
            <div role="tablist" aria-label="Areas" className="flex gap-2 overflow-x-auto">
              {garden.areas.map((area) => (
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
          )}
          <p className="text-sm">
            This is the floor of {shown.name}, one square for each foot. Tap a square to put a pot there, or tap a
            pot to change it.
          </p>
          <PotGrid key={shown.id} area={shown} />
        </section>
      )}
    </div>
  )
}
