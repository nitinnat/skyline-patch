import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, keys } from '../api/queries'
import type { Garden, GardenPatch, Place } from '../api/types'
import { Button, ErrorText, Field, NOT_BLANK } from '../components/ui'
import { OUTFIT_LABELS } from '../labels'
import { Chips } from './controls'
import { HeroPreview } from './HeroPreview'
import { PlaceSearch } from './PlaceSearch'
import { useGardenMutation } from './useGardenMutation'

const degrees = (value: number, positive: string, negative: string) =>
  `${Math.abs(value).toFixed(2)}° ${value < 0 ? negative : positive}`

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
        if (place)
          create.mutate({ name, latitude: place.latitude, longitude: place.longitude, timezone: place.timezone })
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

function GardenForm({ garden, onClose }: { garden: Garden; onClose: () => void }) {
  const [name, setName] = useState(garden.name)
  const [place, setPlace] = useState<Place>()
  const [outfit, setOutfit] = useState(garden.outfit)
  const [beard, setBeard] = useState(garden.beard)
  const save = useGardenMutation((body: GardenPatch) => api.updateGarden(body))
  return (
    <form
      aria-label="Garden details"
      className="grid gap-4 rounded-xl border-2 border-wood p-4"
      onSubmit={(event) => {
        event.preventDefault()
        const moved = place && { latitude: place.latitude, longitude: place.longitude, timezone: place.timezone }
        save.mutate({ name, outfit, beard, ...moved }, { onSuccess: onClose })
      }}
    >
      <Field
        label="Garden name"
        required
        pattern={NOT_BLANK}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <PlaceSearch
        place={place}
        current={`The weather is read at ${degrees(garden.latitude, 'N', 'S')}, ${degrees(garden.longitude, 'E', 'W')}. Search to move the garden.`}
        onPick={setPlace}
      />
      <div className="flex flex-wrap items-end gap-4">
        <HeroPreview outfit={outfit} beard={beard} />
        <div className="grid gap-4">
          <p className="text-sm">You in the game.</p>
          <Chips label="Outfit" options={OUTFIT_LABELS} value={outfit} onChange={setOutfit} />
          <label className="flex min-h-11 items-center gap-3 font-semibold">
            <input
              type="checkbox"
              className="size-5 accent-leaf"
              checked={beard}
              onChange={(event) => setBeard(event.target.checked)}
            />
            Beard
          </label>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" look="primary" disabled={save.isPending}>
          Save
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </div>
      <ErrorText error={save.error} />
    </form>
  )
}

export function GardenDetails({ garden }: { garden: Garden }) {
  const [editing, setEditing] = useState(false)
  if (editing) return <GardenForm garden={garden} onClose={() => setEditing(false)} />
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-wood/40 p-3">
      <div className="min-w-0">
        <h2 className="truncate text-lg font-semibold">{garden.name}</h2>
        <p className="text-sm">
          {OUTFIT_LABELS[garden.outfit]} outfit, {garden.beard ? 'with a beard' : 'clean-shaven'}
        </p>
      </div>
      <Button onClick={() => setEditing(true)}>Edit garden</Button>
    </div>
  )
}
