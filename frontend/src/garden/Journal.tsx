import { Dialog } from '@base-ui/react/dialog'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api/client'
import { privateUrl } from '../api/laptop'
import { keys, useJournal } from '../api/queries'
import type {
  CareThread,
  JournalPhoto,
  Kin,
  Milestone,
  Outcome,
  PropagationMethod,
  Stage,
  TodayPlant,
  TodayPot,
} from '../api/types'
import { CameraIcon, ChevronIcon, CloseIcon, DropIcon, FruitIcon, LeafIcon, PlayIcon, ShieldIcon, StageIcon } from '../components/icons'
import { PlantThumb } from '../components/PlantThumb'
import { Sheet } from '../components/Sheet'
import { ErrorText } from '../components/ui'
import { count, harvestTally, STAGE_LABELS, SYMPTOM_LABELS } from '../labels'
import type { SeasonNow } from '../world/season'
import { checkBackWords } from './LookCloser'
import { PhotoInput } from './PhotoInput'
import { TIME_LAPSE_MIN, TimeLapse } from './TimeLapse'

const TILTS = [-2, 1.5, -1, 2.5, -1.5, 1]

export const onDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' })
export const dayWords = (day: string) => onDay(day, { month: 'short', day: 'numeric', year: 'numeric' })

const REACHED: Record<Stage, string> = {
  seedling: 'New sprouts',
  growing: 'Started growing',
  blooming: 'Flowering',
  dormant: 'First rest',
}

function milestoneLook(milestone: Milestone): { title: string; tint: string; icon: ReactNode } {
  switch (milestone.kind) {
    case 'first_watered':
      return { title: 'First watering', tint: 'bg-water-soft', icon: <DropIcon size={22} /> }
    case 'first_flower':
      return { title: 'First flower', tint: 'bg-coin-soft text-berry', icon: <StageIcon stage="blooming" size={22} /> }
    case 'first_fruit':
      return { title: 'First fruit', tint: 'bg-berry/10 text-berry', icon: <FruitIcon size={22} /> }
    case 'first_harvest':
      return { title: 'First harvest', tint: 'bg-leaf-soft text-leaf-deep', icon: <LeafIcon size={22} /> }
    case 'stage':
      return {
        title: REACHED[milestone.stage],
        tint: 'bg-leaf-soft text-leaf-deep',
        icon: <StageIcon stage={milestone.stage} size={22} />,
      }
    case 'frost':
      return { title: 'Came through a frost', tint: 'bg-shield-soft', icon: <ShieldIcon size={22} /> }
    case 'waterings_50':
      return { title: '50 waterings', tint: 'bg-water-soft', icon: <DropIcon size={22} /> }
    case 'waterings_100':
      return { title: '100 waterings', tint: 'bg-water-soft', icon: <DropIcon size={22} /> }
    case 'year':
      return { title: 'A whole year together', tint: 'bg-rest-soft', icon: <LeafIcon size={22} /> }
  }
}

// Photos in a row taken at the same stage make one group, so a plant that rests and grows again starts a new one.
function byStage(photos: JournalPhoto[]) {
  const groups: { stage: Stage; photos: { photo: JournalPhoto; index: number }[] }[] = []
  photos.forEach((photo, index) => {
    const last = groups.at(-1)
    if (last?.stage === photo.stage) last.photos.push({ photo, index })
    else groups.push({ stage: photo.stage, photos: [{ photo, index }] })
  })
  return groups
}

// A photo drawn as a print taped into the book, each tilted its own way.
export function Print({
  id,
  src,
  label,
  className,
  onOpen,
  children,
}: {
  id: number
  src: string
  label: string
  className: string
  onOpen: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onOpen}
      style={{ rotate: `${TILTS[id % TILTS.length]}deg` }}
      className={
        `pressable relative block rounded-[0.3rem] bg-cream p-2 pb-1.5 shadow-card ring-1 ring-line ${className} ` +
        'before:absolute before:-top-2 before:left-1/2 before:h-4 before:w-11 before:-translate-x-1/2 ' +
        'before:rotate-[-4deg] before:rounded-[2px] before:bg-[#efd99a]/75'
      }
    >
      <img src={privateUrl(src)} alt="" loading="lazy" decoding="async" className="aspect-[4/5] w-full rounded-[0.15rem] bg-floor object-cover" />
      <span className="mt-1.5 block text-left font-display text-[0.8125rem] text-ink-soft italic">{children}</span>
    </button>
  )
}

function Strip({ photos, onOpen }: { photos: JournalPhoto[]; onOpen: (index: number) => void }) {
  return (
    <div className="-mx-5 flex snap-x snap-mandatory scroll-px-5 gap-7 overflow-x-auto px-5 pt-1 pb-4 [scrollbar-width:none] lg:mx-0 lg:grid lg:snap-none lg:gap-5 lg:overflow-visible lg:px-0">
      {byStage(photos).map(({ stage, photos: shots }) => (
        <section key={shots[0].photo.id} aria-label={STAGE_LABELS[stage]} className="grid shrink-0 content-start gap-3">
          <h5 className="flex items-center gap-1.5 text-xs font-extrabold tracking-[0.08em] text-leaf-deep uppercase">
            <StageIcon stage={stage} size={16} />
            {STAGE_LABELS[stage]}
          </h5>
          <ul className="flex gap-4 lg:grid lg:grid-cols-3">
            {shots.map(({ photo, index }) => (
              <li key={photo.id} className="shrink-0 snap-start pt-2">
                <Print
                  id={photo.id}
                  src={photo.url}
                  label={`Photo from ${dayWords(photo.day)}`}
                  className="w-36 lg:w-full"
                  onOpen={() => onOpen(index)}
                >
                  {dayWords(photo.day)}
                </Print>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

type Shot = Pick<JournalPhoto, 'id' | 'url' | 'day'>

export function Viewer<T extends Shot>({
  title,
  photos,
  start,
  detail,
  action,
  onClose,
}: {
  title: string
  photos: T[]
  start: number
  detail: (photo: T) => string
  action?: (photo: T) => ReactNode
  onClose: () => void
}) {
  const [open, setOpen] = useState(true)
  const [at, setAt] = useState(start)
  const list = useRef<HTMLUListElement>(null)
  const opened = useCallback(
    (node: HTMLUListElement | null) => {
      list.current = node
      if (node) node.scrollLeft = start * node.clientWidth
    },
    [start],
  )
  const step = (by: number) => list.current?.scrollBy({ left: by * list.current.clientWidth, behavior: 'smooth' })
  const photo = photos[at]
  const nav = 'pressable hidden size-12 place-items-center rounded-full bg-white/10 text-cream disabled:opacity-30 lg:grid'
  return (
    <Dialog.Root open={open} onOpenChange={setOpen} onOpenChangeComplete={(next) => next || onClose()}>
      <Dialog.Portal>
        <Dialog.Backdrop forceRender className="fixed inset-0 z-50 bg-[#120d0a] transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          onKeyDown={(event) => {
            if (event.key === 'ArrowRight') step(1)
            if (event.key === 'ArrowLeft') step(-1)
          }}
          className={
            'fixed inset-0 z-50 flex flex-col pt-[env(safe-area-inset-top)] pb-[calc(1rem+env(safe-area-inset-bottom))] text-cream outline-none ' +
            'transition-[opacity,scale] duration-250 ease-(--ease-out) data-ending-style:scale-[0.98] data-ending-style:opacity-0 ' +
            'data-ending-style:duration-150 data-starting-style:scale-[0.96] data-starting-style:opacity-0 motion-reduce:scale-100'
          }
        >
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <div className="flex items-center justify-between px-4 py-3">
            <p className="tabular text-sm font-bold text-cream/75">
              {at + 1} of {photos.length}
            </p>
            <Dialog.Close aria-label="Close photos" className="pressable grid size-11 place-items-center rounded-full bg-white/10">
              <CloseIcon size={20} />
            </Dialog.Close>
          </div>
          <div className="flex min-h-0 flex-1 items-center gap-3 lg:px-4">
            <button type="button" aria-label="Previous photo" className={nav} disabled={at === 0} onClick={() => step(-1)}>
              <ChevronIcon size={22} className="rotate-180" />
            </button>
            <ul
              ref={opened}
              onScroll={(event) => setAt(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}
              className="flex h-full min-w-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none]"
            >
              {photos.map((shot, index) => (
                <li
                  key={shot.id}
                  aria-label={`Photo ${index + 1} of ${photos.length}`}
                  aria-current={index === at || undefined}
                  className="flex w-full shrink-0 snap-center items-center justify-center px-4"
                >
                  <img src={privateUrl(shot.url)} alt="" loading="lazy" className="max-h-full max-w-full rounded-[0.6rem] object-contain shadow-float" />
                </li>
              ))}
            </ul>
            <button
              type="button"
              aria-label="Next photo"
              className={nav}
              disabled={at === photos.length - 1}
              onClick={() => step(1)}
            >
              <ChevronIcon size={22} />
            </button>
          </div>
          <p className="px-4 pt-3 text-center font-display text-lg italic">
            {dayWords(photo.day)}
            <span className="ml-2 font-sans text-sm font-bold text-cream/60 not-italic">{detail(photo)}</span>
          </p>
          {action?.(photo)}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

function Milestones({ milestones }: { milestones: Milestone[] }) {
  return (
    <section className="grid gap-3">
      <h4 className="font-display text-lg font-semibold">Milestones</h4>
      <ol className="grid gap-3 rounded-card bg-cream p-4 shadow-card ring-1 ring-line">
        {milestones.map((milestone, index) => {
          const { title, tint, icon } = milestoneLook(milestone)
          return (
            <li
              key={`${milestone.kind}-${milestone.stage}`}
              style={{ animationDelay: `${Math.min(index, 6) * 45}ms` }}
              className="flex animate-[card-in_320ms_var(--ease-out)_both] items-center gap-3 motion-reduce:animate-none"
            >
              <span className={`grid size-10 shrink-0 place-items-center rounded-full ${tint}`}>{icon}</span>
              <span className="flex-1 font-bold">{title}</span>
              <span className="font-display text-sm text-ink-soft italic">{dayWords(milestone.day)}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}

const TAKEN: Record<PropagationMethod, string> = { cutting: 'Cutting taken', division: 'Divided', seed: 'Seed saved' }

function Branch({ children }: { children: ReactNode }) {
  return <ul className="mt-1 ml-[0.3125rem] grid gap-1 border-l-2 border-leaf-soft pl-4">{children}</ul>
}

function Relative({ name, role, kin, children }: { name: string; role?: string; kin?: Kin; children?: ReactNode }) {
  return (
    <li className="grid">
      <span className="flex items-center gap-2.5">
        <span aria-hidden className={`size-3 shrink-0 rounded-full ${kin ? 'bg-leaf' : 'bg-wood'}`} />
        <span className="font-bold">{name}</span>
        {role && <span className="text-xs font-extrabold tracking-[0.08em] text-leaf-deep uppercase">{role}</span>}
      </span>
      {kin && (
        <span className="pl-5.5 font-display text-sm text-ink-soft italic">
          {TAKEN[kin.method]} {dayWords(kin.on)}
          {!kin.growing && ' · no longer growing'}
        </span>
      )}
      {children}
    </li>
  )
}

// One generation each way, only as he linked them: the plant this one grew from, this plant, and what grew from it.
function Family({ name, parent, children }: { name: string; parent?: Kin | null; children: Kin[] }) {
  const self = (
    <Relative name={name} role="This plant">
      {children.length > 0 && (
        <Branch>
          {children.map((kin) => (
            <Relative key={kin.plant_id} name={kin.name} kin={kin} />
          ))}
        </Branch>
      )}
    </Relative>
  )
  return (
    <section aria-label="Family" className="grid gap-3">
      <h4 className="font-display text-lg font-semibold">Family</h4>
      <ul className="rounded-card bg-cream p-4 shadow-card ring-1 ring-line">
        {parent ? (
          <Relative name={parent.name} role="Parent" kin={parent}>
            <Branch>{self}</Branch>
          </Relative>
        ) : (
          self
        )}
      </ul>
    </section>
  )
}

const OUTCOMES: Record<Outcome, { words: string; dot: string }> = {
  better: { words: 'Perking up', dot: 'bg-leaf' },
  same: { words: 'About the same', dot: 'bg-ink/30' },
  worse: { words: 'Not better yet', dot: 'bg-sun' },
}

function Threads({ threads }: { threads: CareThread[] }) {
  return (
    <section aria-label="Looking closer" className="grid gap-3">
      <h4 className="font-display text-lg font-semibold">Looking closer</h4>
      <ol className="grid gap-3">
        {[...threads].reverse().map((thread) => (
          <li
            key={`${thread.noticed_on}-${thread.symptom}`}
            className="grid gap-2.5 rounded-card bg-cream p-4 shadow-card ring-1 ring-line"
          >
            <p className="flex items-baseline justify-between gap-3">
              <span className="font-bold">Noticed {SYMPTOM_LABELS[thread.symptom].toLowerCase()}</span>
              <span className="shrink-0 font-display text-sm text-ink-soft italic">{dayWords(thread.noticed_on)}</span>
            </p>
            <p className="border-l-2 border-leaf-soft pl-3 text-sm leading-relaxed text-pretty text-ink-soft">
              {thread.tip}
            </p>
            {thread.outcome ? (
              <p className="flex items-center gap-2 text-sm font-bold">
                <span aria-hidden className={`size-2.5 rounded-full ${OUTCOMES[thread.outcome].dot}`} />
                <span className="flex-1">{OUTCOMES[thread.outcome].words}</span>
                {thread.outcome_on && (
                  <span className="font-display font-normal text-ink-soft italic">{dayWords(thread.outcome_on)}</span>
                )}
              </p>
            ) : (
              <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <span aria-hidden className="size-2.5 rounded-full border-2 border-dashed border-gem/60" />
                Checking back on {checkBackWords(thread.check_back_on)}
              </p>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

export function JournalSheet({
  pot,
  plant,
  season,
  onClose,
}: {
  pot: TodayPot
  plant: TodayPlant
  // The season on the farm, for a plant that stands out on it.
  season?: SeasonNow
  onClose: () => void
}) {
  const client = useQueryClient()
  const journal = useJournal(plant.id)
  const { mutate: markSeen } = useMutation({
    mutationFn: () => api.markJournalSeen(plant.id),
    onSuccess: () => client.invalidateQueries({ queryKey: keys.farm }),
  })
  // Strict Mode runs the effect twice in development, so the ref keeps a single request for this open.
  const sent = useRef(false)
  useEffect(() => {
    if (sent.current) return
    sent.current = true
    markSeen()
  }, [markSeen])
  const [viewing, setViewing] = useState<number | null>(null)
  const [lapsing, setLapsing] = useState(false)
  const facts = journal.data?.plant
  return (
    <Sheet
      title={`${plant.name}'s journal`}
      media={<PlantThumb plants={[plant]} size={pot.size} glaze={pot.id} season={season} className="size-[5.5rem]" />}
      subtitle={
        facts && (
          <div className="grid gap-0.5">
            <p className="text-sm font-semibold text-ink-soft">
              {facts.species} · {facts.yard}
            </p>
            {facts.since && (
              <p className="font-display text-[0.95rem] text-wood italic">With you since {onDay(facts.since, { month: 'long', year: 'numeric' })}</p>
            )}
          </div>
        )
      }
      full
      onClose={onClose}
    >
      <ErrorText error={journal.error} />
      {journal.isPending && (
        <div aria-hidden className="flex gap-4 pt-9">
          {[0, 1, 2].map((k) => (
            <div key={k} className="skeleton aspect-[4/5] w-36 shrink-0 rounded-[0.3rem]" />
          ))}
        </div>
      )}
      {journal.data && (
        <>
          <section aria-label="Photos" className="grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-display text-lg font-semibold">Photos</h4>
              {journal.data.photos.length >= TIME_LAPSE_MIN && (
                <button
                  type="button"
                  onClick={() => setLapsing(true)}
                  className="pressable flex min-h-11 items-center gap-2 rounded-full bg-cream py-1 pr-4 pl-1.5 text-sm font-extrabold shadow-chip ring-1 ring-line"
                >
                  <span className="grid size-8 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
                    <PlayIcon size={16} />
                  </span>
                  Play time-lapse
                </button>
              )}
            </div>
            {journal.data.photos.length ? (
              <Strip photos={journal.data.photos} onOpen={setViewing} />
            ) : (
              <div className="grid place-items-center gap-2.5 rounded-card border-2 border-dashed border-ink/12 bg-cream/70 px-6 py-8 text-center">
                <span className="grid size-12 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
                  <CameraIcon size={24} />
                </span>
                <p className="font-display text-lg text-ink-soft italic">No photos yet, add the first one</p>
              </div>
            )}
          </section>
          <div className="grid grid-cols-[auto_1fr] gap-x-2">
            <PhotoInput potId={pot.id} plantId={plant.id} />
          </div>
          {journal.data.milestones.length > 0 && <Milestones milestones={journal.data.milestones} />}
          {(journal.data.parent || !!journal.data.children?.length) && (
            <Family name={plant.name} parent={journal.data.parent} children={journal.data.children ?? []} />
          )}
          {journal.data.threads.length > 0 && <Threads threads={journal.data.threads} />}
          {!!journal.data.waterings?.length && (
            <section aria-label="Recent waterings" className="grid gap-2">
              <h4 className="font-display text-lg font-semibold">Recent waterings</h4>
              <ol className="grid gap-2 rounded-card bg-cream p-4 text-sm shadow-card ring-1 ring-line">
                {journal.data.waterings.map((day, index) => (
                  <li key={`${day}-${index}`} className="flex justify-between gap-3">
                    <span className="font-bold">Watered</span>
                    <time dateTime={day} className="text-ink-soft">
                      {onDay(day, { weekday: 'long', month: 'short', day: 'numeric' })}
                    </time>
                  </li>
                ))}
              </ol>
            </section>
          )}
          <p className="pt-1 text-center text-sm font-semibold text-ink-soft">
            {count(journal.data.totals.watered, 'watering')} · Sheltered {count(journal.data.totals.sheltered, 'time')} ·{' '}
            {count(journal.data.totals.photos, 'photo')}
            {journal.data.totals.harvests > 0 &&
              ` · ${harvestTally(journal.data.totals.harvests, journal.data.totals.picked)}`}
            {journal.data.totals.fed > 0 && ` · Fed ${count(journal.data.totals.fed, 'time')}`}
          </p>
          {viewing !== null && (
            <Viewer
              title={`Photos of ${plant.name}`}
              photos={journal.data.photos}
              start={viewing}
              detail={(photo) => STAGE_LABELS[photo.stage]}
              onClose={() => setViewing(null)}
            />
          )}
          {lapsing && (
            <TimeLapse title={`Time-lapse of ${plant.name}`} photos={journal.data.photos} onClose={() => setLapsing(false)} />
          )}
        </>
      )}
    </Sheet>
  )
}
