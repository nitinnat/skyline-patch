import { type ReactNode, useState } from 'react'
import { Link } from 'react-router'
import { api } from '../api/client'
import type { Area, Garden } from '../api/types'
import { Button, Confirm } from '../components/ui'
import { AreaScene } from '../garden/AreaScene'
import { KIND_LABELS, SUN_LABELS } from '../labels'
import { AreaForm, type Draft, draftOf, NEW_AREA } from './AreaForm'
import { AreaLayout } from './AreaLayout'
import { FirstGarden, GardenDetails } from './GardenDetails'
import { useGardenMutation } from './useGardenMutation'

const column = 'mx-auto grid w-full max-w-xl gap-4 px-4'
const split = 'grid gap-4 lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:pr-4'
const side = 'mx-auto grid w-full max-w-xl gap-4 px-4 lg:px-0'

const describe = (area: Area) =>
  `${area.width_ft} by ${area.depth_ft} feet, ${KIND_LABELS[area.kind].toLowerCase()}, ` +
  `faces ${SUN_LABELS[area.sun].toLowerCase()}, ${area.rain_reaches ? 'rain reaches it' : 'rain does not reach it'}`

function NewArea({ onAdded, onCancel }: { onAdded: (area: Area) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState(NEW_AREA)
  const create = useGardenMutation((body: Draft) => api.createArea(body))
  return (
    <div className={split}>
      <AreaScene area={draft} pots={[]} onPotTap={() => {}} />
      <div className={side}>
        <AreaForm
          label="New area"
          draft={draft}
          submit="Add area"
          pending={create.isPending}
          error={create.error}
          onChange={setDraft}
          onSubmit={() => create.mutate(draft, { onSuccess: onAdded })}
          onCancel={onCancel}
        />
      </div>
    </div>
  )
}

function AreaSection({ area }: { area: Area }) {
  const [draft, setDraft] = useState<Draft>()
  const save = useGardenMutation((body: Draft) => api.updateArea(area.id, body))
  const close = () => {
    save.reset()
    setDraft(undefined)
  }
  return (
    <div className={split}>
      <AreaLayout area={area} drawn={draft ?? area} />
      <div className={side}>
        {draft ? (
          <AreaForm
            label={area.name}
            draft={draft}
            submit="Save"
            pending={save.isPending}
            error={save.error}
            onChange={setDraft}
            onSubmit={() => save.mutate(draft, { onSuccess: close })}
            onCancel={close}
          >
            <Confirm
              label="Remove area"
              question={area.pots.length ? `Remove ${area.name}? Its pots' care history stays.` : `Remove ${area.name}?`}
              choices={{ Remove: () => api.deleteArea(area.id) }}
            />
          </AreaForm>
        ) : (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm">{describe(area)}</p>
            <Button className="shrink-0" onClick={() => setDraft(draftOf(area))}>
              Edit area
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

function Areas({ garden }: { garden: Garden }) {
  const [areaId, setAreaId] = useState<number>()
  const [adding, setAdding] = useState(false)
  const shown = garden.areas.find(({ id }) => id === areaId) ?? garden.areas[0]
  const added = (area: Area) => {
    setAreaId(area.id)
    setAdding(false)
  }
  return (
    <section aria-label="Areas" className="grid gap-4">
      <div className={column}>
        <h2 className="text-lg font-semibold">Areas</h2>
        <div className="flex gap-2 overflow-x-auto">
          {garden.areas.length > 0 && (
            <div role="tablist" aria-label="Areas" className="flex shrink-0 gap-2">
              {garden.areas.map((area) => (
                <Button
                  key={area.id}
                  role="tab"
                  aria-selected={!adding && area === shown}
                  look={!adding && area === shown ? 'primary' : 'quiet'}
                  className="shrink-0"
                  onClick={() => {
                    setAreaId(area.id)
                    setAdding(false)
                  }}
                >
                  {area.name}
                </Button>
              ))}
            </div>
          )}
          {!adding && (
            <Button className="shrink-0 border-dashed" onClick={() => setAdding(true)}>
              Add area
            </Button>
          )}
        </div>
      </div>
      {adding || !shown ? (
        <NewArea onAdded={added} onCancel={shown && (() => setAdding(false))} />
      ) : (
        <AreaSection key={shown.id} area={shown} />
      )}
    </section>
  )
}

function Step({ title, active, children }: { title: string; active: boolean; children?: ReactNode }) {
  return (
    <li className={`grid gap-3 ${active ? '' : 'opacity-60'}`}>
      <h3 className="mx-auto w-full max-w-xl px-4 text-lg font-semibold">{title}</h3>
      {children}
    </li>
  )
}

function FirstRun({ garden }: { garden: Garden | null }) {
  const [area] = garden?.areas ?? []
  return (
    <div className="grid gap-6 py-4">
      <div className={column}>
        <h2 className="text-xl font-semibold">Welcome</h2>
        <p>
          Garden Game turns looking after your real plants into a small, cozy game: each day it tells you what your
          pots need and rewards you for doing it. Three steps and your garden is in.
        </p>
      </div>
      <ol aria-label="Steps" className="grid gap-8">
        <Step title="1. Where your garden is" active={!garden}>
          <div className={column}>
            {garden ? <p>{garden.name}. The weather will be read for this place.</p> : <FirstGarden />}
          </div>
        </Step>
        <Step title="2. Your first area" active={!!garden && !area}>
          {garden &&
            (area ? (
              <p className={column}>
                {area.name}, {describe(area)}.
              </p>
            ) : (
              <>
                <p className={column}>
                  A balcony, a terrace or a bed in the yard. Give its size in feet and the way it faces; the drawing
                  follows.
                </p>
                <NewArea onAdded={() => {}} />
              </>
            ))}
        </Step>
        <Step title="3. Its plants" active={!!area}>
          {area && (
            <>
              <AreaLayout area={area} />
              <div className={column}>
                <Link
                  to="/"
                  className="grid min-h-11 place-items-center rounded-md border-2 border-leaf bg-leaf px-4 font-semibold text-paper"
                >
                  Done, go to the garden
                </Link>
              </div>
            </>
          )}
        </Step>
      </ol>
    </div>
  )
}

export function Setup({ garden }: { garden: Garden | null }) {
  const [welcome] = useState(() => !garden?.areas.length)
  if (!garden || welcome) return <FirstRun garden={garden} />
  return (
    <div className="grid gap-6 py-4">
      <div className={column}>
        <GardenDetails garden={garden} />
      </div>
      <Areas garden={garden} />
    </div>
  )
}
