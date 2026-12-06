import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, keys } from '../api/queries'
import type { Garden, GardenPatch, Place } from '../api/types'
import type { Outfit } from '../world/types'
import { CheckIcon, PinIcon } from '../components/icons'
import { Button, ErrorText, Field, NOT_BLANK, Toggle } from '../components/ui'
import { OUTFIT_LABELS } from '../labels'
import { Chips } from './controls'
import { HeroPreview } from './HeroPreview'
import { placeholderLocation } from '../farm/LocationPrompt'
import { coordinates, PlaceSearch, placeName, YOUR_LOCATION } from './PlaceSearch'
import { useGardenMutation } from './useGardenMutation'

type Look = { outfit: Outfit; beard: boolean }

export const placeFields = (place: Place) => ({
  latitude: place.latitude,
  longitude: place.longitude,
  timezone: place.timezone,
  place_name: placeName(place),
})

export function FirstGarden() {
  const [name, setName] = useState('')
  const [place, setPlace] = useState<Place>()
  const client = useQueryClient()
  const create = useMutation({
    mutationFn: api.createGarden,
    onSuccess: (garden) => {
      client.setQueryData(keys.garden, garden)
      return invalidateGarden(client)
    },
  })
  return (
    <form
      aria-label="Where your garden is"
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault()
        if (place) create.mutate({ name, ...placeFields(place) })
      }}
    >
      <Field
        label="Garden name"
        required
        pattern={NOT_BLANK}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <PlaceSearch place={place} onPick={setPlace} />
      <Button type="submit" look="primary" disabled={!place || create.isPending}>
        Create garden
      </Button>
      <ErrorText error={create.error} />
    </form>
  )
}

function GardenForm({
  garden,
  look,
  onLook,
  onSaved,
  onClose,
}: {
  garden: Garden
  look: Look
  onLook: (look: Look) => void
  onSaved: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(garden.name)
  const [place, setPlace] = useState<Place>()
  const save = useGardenMutation((body: GardenPatch) => api.updateGarden(body))
  return (
    <form
      aria-label="Garden details"
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault()
        const moved = place && placeFields(place)
        save.mutate({ name, ...look, ...moved }, { onSuccess: onSaved })
      }}
    >
      <div className="grid gap-4 rounded-card bg-paper p-3.5 ring-1 ring-line">
        <p className="font-display text-lg font-semibold">You in the game</p>
        <Chips
          label="Outfit"
          options={OUTFIT_LABELS}
          value={look.outfit}
          onChange={(outfit) => onLook({ ...look, outfit })}
        />
        <Toggle label="Beard" checked={look.beard} onChange={(beard) => onLook({ ...look, beard })} />
      </div>
      <Field
        label="Garden name"
        required
        pattern={NOT_BLANK}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <LocationEditor garden={garden} place={place} onPick={setPlace} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" look="primary" disabled={save.isPending}>
          {save.isPending ? 'Saving...' : 'Save'}
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
      <ErrorText error={save.error} />
    </form>
  )
}

const gardenCoordinates = (garden: Garden) => coordinates(garden.latitude, garden.longitude)

function Now({ garden }: { garden: Garden }) {
  const placeholder = placeholderLocation(garden.latitude, garden.longitude)
  const named = !placeholder && garden.place_name
  return (
    <p className="flex min-w-0 items-baseline gap-2 rounded-[0.875rem] bg-floor/60 px-3 py-2 text-sm text-ink-soft">
      <span className="text-xs font-extrabold tracking-wide text-wood uppercase">Now</span>
      <span className="min-w-0 truncate">
        {named && <strong className="font-extrabold text-ink">{garden.place_name} </strong>}
        <span className="tabular font-semibold">
          {gardenCoordinates(garden)}
          {placeholder && ' (placeholder)'}
        </span>
      </span>
    </p>
  )
}

export function LocationEditor({
  garden,
  place,
  onPick,
}: {
  garden: Garden
  place?: Place
  onPick: (place?: Place) => void
}) {
  return <PlaceSearch place={place} current={<Now garden={garden} />} onPick={onPick} />
}

function Where({ garden }: { garden: Garden }) {
  return garden.place_name ? (
    <>{garden.place_name}</>
  ) : (
    <>
      {YOUR_LOCATION} <span className="text-xs font-semibold">{gardenCoordinates(garden)}</span>
    </>
  )
}

export function GardenDetails({
  garden,
  panel,
  startEditing = false,
  onSaved,
  children,
}: {
  garden: Garden
  panel: string
  startEditing?: boolean
  onSaved: (message: string) => void
  children: ReactNode
}) {
  const [editing, setEditing] = useState(startEditing)
  const [saved, setSaved] = useState(false)
  const [look, setLook] = useState<Look>({ outfit: garden.outfit, beard: garden.beard })
  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(false), 4000)
    return () => clearTimeout(timer)
  }, [saved])
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-6">
      <section
        aria-label="Your garden"
        className={`${panel} grid grid-cols-1 gap-3 p-2.5 sm:p-3 lg:sticky lg:top-24 ${editing ? 'sticky top-[calc(4.5rem+env(safe-area-inset-top))] z-10' : ''}`}
      >
        <HeroPreview
          outfit={look.outfit}
          beard={look.beard}
          className={
            'w-full transition-[height] duration-300 ease-(--ease-out) motion-reduce:transition-none sm:h-80 ' +
            `lg:h-[min(34rem,calc(100dvh-15rem))] ${editing ? 'h-52' : 'h-72'}`
          }
        />
        <div className={`flex items-center gap-3 px-1.5 pb-0.5 ${editing ? 'max-sm:hidden' : ''}`}>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-xl leading-tight font-semibold">{garden.name}</h2>
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-soft">
              <PinIcon size={15} className="shrink-0" />
              <span className="truncate">
                <Where garden={garden} />
              </span>
            </p>
          </div>
          {saved && (
            <span
              role="status"
              className="flex items-center gap-1 rounded-full bg-leaf-soft px-2.5 py-1 text-sm font-bold text-leaf-deep"
            >
              <CheckIcon size={15} /> Saved
            </span>
          )}
          {!editing && (
            <Button size="sm" onClick={() => setEditing(true)}>
              Edit garden
            </Button>
          )}
        </div>
        {!editing && (
          <p className="px-1.5 pb-1 text-sm text-ink-soft">
            You in the game: {OUTFIT_LABELS[garden.outfit].toLowerCase()} outfit,{' '}
            {garden.beard ? 'with a beard' : 'clean-shaven'}.
          </p>
        )}
      </section>
      <div className="grid gap-4">
        {editing && (
          <div className={`${panel} animate-[card-in_280ms_var(--ease-out)_both] motion-reduce:animate-none`}>
            <GardenForm
              garden={garden}
              look={look}
              onLook={setLook}
              onSaved={() => {
                setEditing(false)
                setSaved(true)
                onSaved('Garden saved.')
              }}
              onClose={() => {
                setLook({ outfit: garden.outfit, beard: garden.beard })
                setEditing(false)
              }}
            />
          </div>
        )}
        {children}
      </div>
    </div>
  )
}
