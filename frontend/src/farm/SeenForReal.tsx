import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api } from '../api/client'
import { privateUrl } from '../api/laptop'
import { keys } from '../api/queries'
import type { Sighting } from '../api/types'
import { CameraIcon, CheckIcon, CloseIcon } from '../components/icons'
import { play } from '../components/sound'
import { Button, ErrorText, Field, Select } from '../components/ui'
import { gardenDay } from '../world/season'
import { VISITORS } from '../world/visitors'

export const withSighting = (list: Sighting[], saved: Sighting) =>
  list.some(({ kind }) => kind === saved.kind)
    ? list.map((sighting) => (sighting.kind === saved.kind ? saved : sighting))
    : [...list, saved]

const NAMES = Object.fromEntries(VISITORS.map(({ key, name }) => [key, name]))

const onDay = (day: string) =>
  new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(day))

// The plate's mark for a kind he has seen in his real garden, kept apart from the farm's own meeting.
export function SeenForRealMark({ sighting }: { sighting: Sighting }) {
  const { real_count: count, real_last_seen_on: last, real_photo_url: photo } = sighting
  return (
    <div className="flex items-center gap-2 rounded-[0.8rem] bg-leaf-soft/70 p-1.5 pr-2.5 ring-1 ring-leaf/25">
      {photo && (
        <a href={privateUrl(photo)} target="_blank" rel="noreferrer" className="shrink-0">
          <img src={privateUrl(`${photo}?thumb=1`)} alt="Your photo" className="size-10 rounded-[0.55rem] object-cover" />
        </a>
      )}
      <div className="grid min-w-0 gap-0.5 pl-1">
        <p className="flex items-center gap-1 text-xs font-extrabold text-leaf-deep">
          <CheckIcon size={14} /> Seen for real
        </p>
        <p className="tabular text-[0.6875rem] font-semibold text-ink-soft">
          {count === 1 ? 'Once' : `${count} times`}
          {last && `, last ${onDay(last)}`}
        </p>
      </div>
    </div>
  )
}

function PhotoChoice({ photo, onPhoto }: { photo?: File; onPhoto: (photo?: File) => void }) {
  const [preview, setPreview] = useState<string>()
  useEffect(() => {
    if (!photo) return
    const url = URL.createObjectURL(photo)
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])
  if (photo && preview)
    return (
      <div className="flex items-center gap-2.5">
        <img src={preview} alt="Chosen photo" className="size-14 rounded-[0.8rem] object-cover ring-1 ring-line" />
        <Button look="ghost" size="sm" onClick={() => onPhoto()}>
          <CloseIcon size={16} /> Remove photo
        </Button>
      </div>
    )
  return (
    <label
      className={
        'pressable flex min-h-11 cursor-pointer items-center gap-2 justify-self-start rounded-full bg-cream py-1 pr-4 pl-1 ' +
        'text-sm font-bold shadow-chip ring-1 ring-line has-focus-visible:outline-3 has-focus-visible:outline-coin'
      }
    >
      <span className="grid size-9 place-items-center rounded-full bg-leaf-soft text-leaf-deep">
        <CameraIcon size={20} />
      </span>
      Add a photo (optional)
      <input
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Add a photo of it"
        className="sr-only"
        onChange={(event) => {
          onPhoto(event.target.files?.[0])
          event.target.value = ''
        }}
      />
    </label>
  )
}

// He logs wildlife from his real garden: which kind, the day, and a photo if he has one. It goes beside the farm's
// record, never into it.
export function SeenForRealForm({ timezone, onClose }: { timezone: string; onClose: (saved?: Sighting) => void }) {
  const client = useQueryClient()
  const today = gardenDay(timezone, new Date())
  const [kind, setKind] = useState(VISITORS[0].key)
  const [seenOn, setSeenOn] = useState(today)
  const [photo, setPhoto] = useState<File>()
  const save = useMutation({
    mutationFn: api.seenForReal,
    onSuccess: (saved) => {
      play('pick')
      client.setQueryData<Sighting[]>(keys.sightings, (list = []) => withSighting(list, saved))
      onClose(saved)
    },
    onError: () => play('deny'),
  })
  return (
    <form
      aria-label="Seen for real"
      className="grid gap-3 rounded-card bg-cream p-3 shadow-card ring-1 ring-line"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate({ kind, seenOn, photo })
      }}
    >
      <p className="text-sm text-pretty text-ink-soft">
        Saw one in your own garden? Note it here. It is marked as seen for real, apart from the farm.
      </p>
      <Select label="What you saw" value={kind} options={NAMES} onChange={setKind} />
      <Field label="Seen on" type="date" value={seenOn} max={today} required onChange={(event) => setSeenOn(event.target.value)} />
      <PhotoChoice photo={photo} onPhoto={setPhoto} />
      <ErrorText error={save.error} />
      <div className="flex justify-end gap-2">
        <Button look="ghost" size="sm" onClick={() => onClose()}>
          Cancel
        </Button>
        <Button look="primary" size="sm" type="submit" disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Save sighting'}
        </Button>
      </div>
    </form>
  )
}
