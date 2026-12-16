import type { ReactNode } from 'react'
import { useLessons } from '../api/queries'
import type { Lesson } from '../api/types'
import { DropIcon, JournalIcon, LeafIcon, PinIcon, RainCloudIcon } from '../components/icons'
import { ErrorText } from '../components/ui'
import { seasonTitle } from './seasonal'

const host = (source: string) => new URL(source).hostname.replace(/^www\./, '')

const MARKS: Record<Lesson['kind'], [ReactNode, string]> = {
  places: [<PinIcon key="places" size={18} />, 'bg-sun-soft text-wood'],
  pace: [<DropIcon key="pace" size={18} />, 'bg-water-soft text-water'],
  timing: [<LeafIcon key="timing" size={18} />, 'bg-leaf/12 text-leaf-deep'],
  looked: [<JournalIcon key="looked" size={18} />, 'bg-coin-soft text-wood'],
  weather: [<RainCloudIcon key="weather" size={18} />, 'bg-ink/[0.06] text-ink-soft'],
}

function LessonCard({ lesson, at }: { lesson: Lesson; at: number }) {
  const [icon, tint] = MARKS[lesson.kind]
  return (
    <li className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-card bg-cream p-3 shadow-chip ring-1 ring-line">
      <span className={`relative grid size-9 place-items-center rounded-full ring-1 ring-line ${tint}`}>
        {icon}
        <span className="tabular absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-wood text-[0.625rem] font-extrabold text-cream">
          {at}
        </span>
      </span>
      <p className="self-center font-bold text-pretty">{lesson.finding}</p>
      <ul className="col-start-2 grid gap-1 text-sm text-ink-soft">
        {lesson.numbers.map((number) => (
          <li key={number} className="tabular flex gap-2 before:mt-[0.55em] before:size-1 before:shrink-0 before:rounded-full before:bg-line">
            {number}
          </li>
        ))}
      </ul>
      {lesson.source && (
        <p className="col-start-2 text-xs text-ink-soft">
          Growing times from{' '}
          <a href={lesson.source} target="_blank" rel="noreferrer" className="font-bold underline underline-offset-2">
            {host(lesson.source)}
          </a>
        </p>
      )}
    </li>
  )
}

// Up to three things his own records showed in the season just gone, each with the counts behind it.
export function SeasonLessons() {
  const lessons = useLessons()
  const data = lessons.data
  const title = data && `Lessons from ${seasonTitle(data)}`
  return (
    <section aria-label={title ?? 'Season lessons'} className="grid gap-3">
      <h3 className="flex items-center gap-3 font-display text-lg font-semibold text-wood after:h-px after:flex-1 after:bg-line">
        {title ?? 'Season lessons'}
      </h3>
      {lessons.isError && <ErrorText error={lessons.error} />}
      {data && !data.lessons.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <JournalIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">Not enough to tell yet</p>
          <p className="text-sm text-pretty text-ink-soft">
            A lesson comes only from enough of your own records: six gaps between waterings in two places, a sown plant
            flowering or cropping off the books' timing, three problems looked at again, or a whole season of weather
            to set against the year before.
          </p>
        </div>
      )}
      {data && data.lessons.length > 0 && (
        <ol className="grid gap-2">
          {data.lessons.map((lesson, at) => (
            <LessonCard key={lesson.kind} lesson={lesson} at={at + 1} />
          ))}
        </ol>
      )}
    </section>
  )
}
