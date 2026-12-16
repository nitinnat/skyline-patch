import { type ReactNode, useState } from 'react'
import { Link, useLocation } from 'react-router'
import { api } from '../api/client'
import type { Area, AreaKind, Garden } from '../api/types'
import { ChevronIcon, LayoutIcon, PlusIcon } from '../components/icons'
import { play } from '../components/sound'
import { useToast } from '../components/Toast'
import { Button, Confirm } from '../components/ui'
import { ControlsPanel } from '../controls/ControlsPanel'
import { count, KIND_LABELS, SUN_LABELS } from '../labels'
import { NotificationsPanel } from '../notifications/NotificationsPanel'
import { PairingPanel } from '../pairing/PairingPanel'
import { sunPhase } from '../world/sun'
import { AreaForm, type Draft, draftOf, NEW_AREA, ROOM_LABELS } from './AreaForm'
import { FirstGarden, GardenDetails } from './GardenDetails'
import { PlantPicker } from './PlantPicker'
import { useGardenMutation } from './useGardenMutation'
import { YardPreview } from './YardPreview'

// The open ground is planted from the farm and has no size or kind to set, so Setup leaves it out.
type SetUpArea = Area & { kind: AreaKind }
const setUp = (area: Area): area is SetUpArea => area.kind !== 'ground'

const describe = (area: Pick<SetUpArea, 'width_ft' | 'depth_ft' | 'kind' | 'room' | 'sun' | 'rain_reaches'>) =>
  area.room
    ? `${ROOM_LABELS[area.room]} in the cottage, its window faces ${SUN_LABELS[area.sun].toLowerCase()}`
    : `${area.width_ft} by ${area.depth_ft} feet, ${KIND_LABELS[area.kind].toLowerCase()}, ` +
      `faces ${SUN_LABELS[area.sun].toLowerCase()}, ${area.rain_reaches ? 'rain reaches it' : 'rain does not reach it'}`

const panel = 'rounded-panel bg-cream p-4 shadow-card ring-1 ring-line sm:p-5'

function Preview({ draft, pots = [] }: { draft: Draft; pots?: Area['pots'] }) {
  const outside = pots.filter(({ x, y, w, h }) => x + w > draft.width_ft || y + h > draft.depth_ft).length
  return (
    <div
      data-testid="preview"
      className="grid place-items-center gap-2 rounded-card bg-radial-[at_50%_30%] from-[#eef6e6] to-[#d7e8c8] p-3"
    >
      <YardPreview
        width={draft.width_ft}
        depth={draft.depth_ft}
        kind={draft.kind}
        sun={draft.sun}
        pots={pots}
        className="max-h-48 w-full"
      />
      {outside > 0 && (
        <p role="alert" className="rounded-full bg-berry/10 px-3 py-1 text-sm font-bold text-berry">
          {outside === 1 ? '1 pot would sit' : `${outside} pots would sit`} outside this size. Move it on the farm
          first.
        </p>
      )}
    </div>
  )
}

function NewArea({ onAdded, onCancel }: { onAdded: (area: Area) => void; onCancel?: () => void }) {
  const [draft, setDraft] = useState(NEW_AREA)
  const create = useGardenMutation((body: Draft) => api.createArea(body))
  return (
    <div className="grid gap-3">
      <Preview draft={draft} />
      <AreaForm
        label="New area"
        draft={draft}
        submit="Add area"
        pending={create.isPending}
        error={create.error}
        onChange={setDraft}
        onSubmit={() =>
          create.mutate(draft, {
            onSuccess: (area) => {
              play('place')
              onAdded(area)
            },
          })
        }
        onCancel={onCancel}
      />
    </div>
  )
}

function AreaCard({ area, onSaved }: { area: SetUpArea; onSaved: (message: string) => void }) {
  const [draft, setDraft] = useState<Draft>()
  const [planting, setPlanting] = useState(false)
  const save = useGardenMutation((body: Draft) => api.updateArea(area.id, body))
  const close = () => {
    save.reset()
    setDraft(undefined)
  }
  if (draft)
    return (
      <li className="grid gap-3">
        <Preview draft={draft} pots={area.pots} />
        <AreaForm
          label={area.name}
          draft={draft}
          submit="Save"
          pending={save.isPending}
          error={save.error}
          onChange={setDraft}
          onSubmit={() =>
            save.mutate(draft, {
              onSuccess: () => {
                close()
                onSaved(`${draft.name} saved.`)
              },
            })
          }
          onCancel={close}
        >
          <Confirm
            label="Remove area"
            question={area.pots.length ? `Remove ${area.name}? Its pots' care history stays.` : `Remove ${area.name}?`}
            choices={{ Remove: () => api.deleteArea(area.id) }}
          />
        </AreaForm>
      </li>
    )
  return (
    <li className="grid gap-2">
      <button
        type="button"
        aria-label={`Edit ${area.name}`}
        className="pressable flex w-full items-center gap-3 rounded-card bg-paper p-2.5 pr-3 text-left ring-1 ring-line hover:bg-white"
        onClick={() => setDraft(draftOf(area))}
      >
        <span className="grid size-20 shrink-0 place-items-center rounded-[0.9rem] bg-radial-[at_50%_30%] from-[#eef6e6] to-[#d7e8c8] p-1.5">
          <YardPreview
            width={area.width_ft}
            depth={area.depth_ft}
            kind={area.kind}
            sun={area.sun}
            pots={area.pots}
            className="max-h-full w-full"
          />
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span className="font-display text-lg leading-tight font-semibold">{area.name}</span>
          <span className="text-sm text-ink-soft">{describe(area)}</span>
          <span className="text-xs font-bold text-leaf-deep">{count(area.pots.length, 'pot')}</span>
        </span>
        <ChevronIcon size={20} className="shrink-0 text-ink-soft" />
      </button>
      {area.room && (
        <Button size="sm" className="justify-self-start" onClick={() => setPlanting(true)}>
          <PlusIcon size={16} /> Add plants to {area.name}
        </Button>
      )}
      {planting && (
        <PlantPicker
          areaId={area.id}
          target={{ kind: 'several' }}
          onClose={() => setPlanting(false)}
          onAdded={() => {
            play('plant')
            setPlanting(false)
            onSaved(`Plants added to ${area.name}.`)
          }}
        />
      )}
    </li>
  )
}

function Hills({ night }: { night: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 400 90" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 size-full">
      <defs>
        <linearGradient id="setup-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={night ? '#2f2c63' : '#cfe9f7'} />
          <stop offset="1" stopColor={night ? '#545099' : '#eef6e6'} />
        </linearGradient>
      </defs>
      <rect width="400" height="90" fill="url(#setup-sky)" />
      {night ? <circle cx="338" cy="30" r="13" fill="#f3eee0" /> : <circle cx="338" cy="30" r="16" fill="#f7c84a" />}
      <path d="M0 62 C60 40 120 44 180 58 C240 72 300 46 400 52 V90 H0Z" fill="#a9d18c" />
      <path d="M0 74 C80 60 150 66 220 76 C290 86 340 70 400 72 V90 H0Z" fill="#7fb663" />
    </svg>
  )
}

function Areas({ garden, onSaved }: { garden: Garden; onSaved: (message: string) => void }) {
  const [adding, setAdding] = useState(false)
  const areas = garden.areas.filter(setUp)
  return (
    <section aria-label="Areas" className={`${panel} grid content-start gap-4 overflow-hidden`}>
      <div className="relative -mx-4 -mt-4 h-20 sm:-mx-5 sm:-mt-5">
        <Hills night={sunPhase(garden.latitude, garden.longitude, new Date()).phase === 'night'} />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold">Areas</h2>
          <p className="text-sm text-ink-soft">Each area is a yard on the farm, or a room in the cottage.</p>
        </div>
        {!adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <PlusIcon size={16} /> Add area
          </Button>
        )}
      </div>
      {adding && <NewArea onAdded={() => setAdding(false)} onCancel={() => setAdding(false)} />}
      {areas.length > 0 ? (
        <ul className="grid gap-2.5">
          {areas.map((area) => (
            <AreaCard key={area.id} area={area} onSaved={onSaved} />
          ))}
        </ul>
      ) : (
        !adding && (
          <p className="rounded-card bg-paper p-4 text-center text-ink-soft">No areas yet. Add your first one.</p>
        )
      )}
      {garden.areas.length > 0 && (
        <Link
          to="/"
          state={{ arrange: true }}
          className="pressable flex min-h-12 items-center justify-center gap-2 rounded-[0.875rem] bg-leaf-soft px-4 font-bold text-leaf-deep ring-1 ring-leaf/30"
        >
          <LayoutIcon size={18} />
          Arrange plants on the farm
        </Link>
      )}
    </section>
  )
}

function TopBar({ back }: { back: boolean }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-2 px-3 pt-[env(safe-area-inset-top)]">
        {back && (
          <Link
            to="/"
            className="pressable flex min-h-11 items-center gap-1 rounded-full pr-4 pl-2 font-bold text-ink-soft hover:bg-line"
          >
            <ChevronIcon size={20} className="rotate-180" />
            Garden
          </Link>
        )}
        <h1 className="flex-1 text-center text-xl font-semibold">{back ? 'Setup' : 'Garden Game'}</h1>
        {back && <span aria-hidden className="w-24" />}
      </div>
    </header>
  )
}

function Step({
  number,
  title,
  active,
  done,
  children,
}: {
  number: number
  title: string
  active: boolean
  done: boolean
  children?: ReactNode
}) {
  return (
    <li className={`${panel} grid gap-4 transition-opacity duration-300 ${active || done ? '' : 'opacity-55'}`}>
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className={
            'grid size-9 shrink-0 place-items-center rounded-full text-base font-extrabold ' +
            (done ? 'bg-leaf text-white' : active ? 'bg-coin text-ink' : 'bg-ink/10 text-ink-soft')
          }
        >
          {number}
        </span>
        <h3 className="text-xl font-semibold">
          <span className="sr-only">{number}. </span>
          {title}
        </h3>
      </div>
      {children}
    </li>
  )
}

function FirstRun({ garden }: { garden: Garden | null }) {
  const [area] = garden?.areas.filter(setUp) ?? []
  return (
    <div className="mx-auto grid max-w-xl gap-5 px-4 py-6">
      <div className="grid gap-2 px-1">
        <h2 className="text-[2rem] leading-tight font-semibold">Welcome</h2>
        <p className="text-ink-soft">
          Garden Game turns looking after your real plants into a small, cozy game: each day it tells you what your pots
          need and rewards you for doing it. Three steps and your garden is in.
        </p>
      </div>
      <ol aria-label="Steps" className="grid gap-4">
        <Step number={1} title="Where your garden is" active={!garden} done={!!garden}>
          {garden ? (
            <p className="text-ink-soft">{garden.name}. The weather will be read for this place.</p>
          ) : (
            <FirstGarden />
          )}
        </Step>
        <Step number={2} title="Your first area" active={!!garden && !area} done={!!area}>
          {garden &&
            (area ? (
              <p className="text-ink-soft">
                {area.name}, {describe(area)}.
              </p>
            ) : (
              <>
                <p className="text-ink-soft">
                  A balcony, a terrace or a bed in the yard. Give its size in feet and the way it faces.
                </p>
                <NewArea onAdded={() => {}} />
              </>
            ))}
        </Step>
        <Step number={3} title="Its plants" active={!!area} done={false}>
          {area && (
            <>
              <p className="text-ink-soft">
                Your area is a yard on the farm. Tap Arrange, then drag across free squares to plant there.
              </p>
              <Link
                to="/"
                className="pressable grid min-h-14 place-items-center rounded-[1.125rem] bg-linear-to-b from-[#4f9562] to-leaf-deep px-5 text-[1.0625rem] font-bold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_2px_0_#21452a,0_6px_14px_rgb(43_92_56/0.28)]"
              >
                Done, go to the garden
              </Link>
            </>
          )}
        </Step>
      </ol>
    </div>
  )
}

export function Setup({ garden }: { garden: Garden | null }) {
  const [welcome] = useState(() => !garden?.areas.length)
  const { state } = useLocation()
  const { toast, show } = useToast()
  return (
    <div className="min-h-dvh bg-paper bg-[radial-gradient(ellipse_at_top,#f3ead3,transparent_60%)] pb-[calc(env(safe-area-inset-bottom)+2rem)]">
      <TopBar back={!!garden && !welcome} />
      {!garden || welcome ? (
        <FirstRun garden={garden} />
      ) : (
        <div className="mx-auto max-w-6xl px-4 py-5 lg:py-8">
          <GardenDetails
            garden={garden}
            panel={panel}
            startEditing={state?.locate === true}
            onSaved={(message) => show(message)}
          >
            <Areas garden={garden} onSaved={(message) => show(message)} />
            <PairingPanel className={panel} />
            <NotificationsPanel className={panel} />
            <ControlsPanel className={panel} />
          </GardenDetails>
        </div>
      )}
      {toast}
    </div>
  )
}
