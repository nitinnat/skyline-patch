import { useState } from 'react'
import { usePhotos, useToday } from '../api/queries'
import type { AlbumPhoto, PhotoFilter } from '../api/types'
import { CameraIcon } from '../components/icons'
import { Button, ErrorText, Select } from '../components/ui'
import { dayWords, JournalSheet, onDay, Print, Viewer } from '../garden/Journal'

const EVERYTHING = 'Every plant and area'

const filterOf = (choice: string): PhotoFilter => {
  const [kind, id] = choice.split(':')
  return kind ? { [kind]: Number(id) } : {}
}

function byMonth(photos: AlbumPhoto[]) {
  const months: { month: string; photos: { photo: AlbumPhoto; index: number }[] }[] = []
  photos.forEach((photo, index) => {
    const month = onDay(photo.day, { month: 'long', year: 'numeric' })
    const last = months.at(-1)
    if (last?.month === month) last.photos.push({ photo, index })
    else months.push({ month, photos: [{ photo, index }] })
  })
  return months
}

const subject = (photo: AlbumPhoto) =>
  photo.batch ? `${photo.batch}, made for real` : (photo.plant?.name ?? photo.pot?.name ?? photo.area?.name ?? '')

// Every photo of the garden by month, newest first, the cleared plants' among them and the batches he made for real. A
// photo of a plant that still grows leads on to its journal.
export function PhotosPage() {
  const [choice, setChoice] = useState('')
  const pages = usePhotos(filterOf(choice))
  const today = useToday()
  const [viewing, setViewing] = useState<number | null>(null)
  const [journalOf, setJournalOf] = useState<number>()
  const growing = new Map(
    today.data?.areas.flatMap((area) =>
      area.pots.flatMap((pot) => pot.plants.map((plant) => [plant.id, { pot, plant }] as const)),
    ),
  )
  const journal = journalOf === undefined ? undefined : growing.get(journalOf)
  const photos = pages.data?.pages.flatMap((page) => page.photos) ?? []
  const [first] = pages.data?.pages ?? []
  const choices = first && {
    '': EVERYTHING,
    ...Object.fromEntries(first.plants.map((plant) => [`plant:${plant.id}`, plant.name])),
    ...Object.fromEntries(first.pots.map((pot) => [`pot:${pot.id}`, pot.name])),
    ...Object.fromEntries(first.areas.map((area) => [`area:${area.id}`, `All in ${area.name}`])),
  }
  return (
    <>
      {pages.isError && <ErrorText error={pages.error} />}
      {choices && (choice || photos.length > 0) && (
        <Select label="Show" value={choice} options={choices} onChange={setChoice} />
      )}
      {pages.isSuccess && !photos.length && (
        <div className="grid justify-items-center gap-2 rounded-card border-2 border-dashed border-line px-6 py-8 text-center">
          <span className="grid size-12 place-items-center rounded-full bg-cream text-wood ring-1 ring-line">
            <CameraIcon size={24} />
          </span>
          <p className="font-display text-lg font-semibold">No photos yet</p>
          <p className="text-sm text-pretty text-ink-soft">Add one from any plant's sheet or when you look in on it.</p>
        </div>
      )}
      {byMonth(photos).map(({ month, photos: shots }) => (
        <section key={month} aria-label={month} className="grid gap-3">
          <h3 className="flex items-center gap-3 font-display text-lg font-semibold text-wood after:h-px after:flex-1 after:bg-line">
            {month}
          </h3>
          <ul className="grid grid-cols-2 gap-x-5 gap-y-4 lg:grid-cols-3">
            {shots.map(({ photo, index }) => (
              <li key={photo.url} className="pt-2">
                <Print
                  id={photo.id}
                  src={photo.thumb_url}
                  label={`${photo.batch ? subject(photo) : (photo.plant?.name ?? photo.pot?.name ?? 'Photo')}, ${dayWords(photo.day)}`}
                  className="w-full"
                  onOpen={() => setViewing(index)}
                >
                  <span className="block truncate font-sans text-xs font-bold text-ink not-italic">
                    {subject(photo)}
                  </span>
                  {onDay(photo.day, { month: 'short', day: 'numeric' })}
                </Print>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {pages.hasNextPage && (
        <Button disabled={pages.isFetchingNextPage} onClick={() => pages.fetchNextPage()}>
          More photos
        </Button>
      )}
      {viewing !== null && (
        <Viewer
          title="Photos of the garden"
          photos={photos}
          start={viewing}
          detail={subject}
          action={({ plant }) =>
            plant &&
            growing.has(plant.id) && (
              <button
                type="button"
                className="pressable mx-auto mt-2 block min-h-11 rounded-full bg-white/10 px-4 text-sm font-bold"
                onClick={() => {
                  setJournalOf(plant.id)
                  setViewing(null)
                }}
              >
                Open the {plant.name}'s journal
              </button>
            )
          }
          onClose={() => setViewing(null)}
        />
      )}
      {journal && <JournalSheet {...journal} onClose={() => setJournalOf(undefined)} />}
    </>
  )
}
