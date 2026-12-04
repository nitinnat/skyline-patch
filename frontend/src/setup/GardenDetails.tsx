import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api/client'
import { invalidateGarden, keys } from '../api/queries'
import type { Garden, GardenPatch, Place } from '../api/types'
import { PinIcon } from '../components/icons'
import { Button, ErrorText, Field, NOT_BLANK, Toggle } from '../components/ui'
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
      className="grid gap-5"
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
      <div className="flex flex-wrap items-stretch gap-4 rounded-card bg-paper p-3 ring-1 ring-line">
        <HeroPreview outfit={outfit} beard={beard} />
        <div className="grid min-w-48 flex-1 content-center gap-4">
          <p className="font-display text-lg font-semibold">You in the game</p>
          <Chips label="Outfit" options={OUTFIT_LABELS} value={outfit} onChange={setOutfit} />
          <Toggle label="Beard" checked={beard} onChange={setBeard} />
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
    <div className="grid gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-xl font-semibold">{garden.name}</h2>
          <p className="flex items-center gap-1.5 text-sm text-ink-soft">
            <PinIcon size={16} />
            {degrees(garden.latitude, 'N', 'S')}, {degrees(garden.longitude, 'E', 'W')}
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing(true)}>
          Edit garden
        </Button>
      </div>
      <div className="flex items-center gap-4 rounded-card bg-paper p-3 ring-1 ring-line">
        <HeroPreview outfit={garden.outfit} beard={garden.beard} />
        <div className="grid gap-1">
          <p className="font-display text-lg font-semibold">You in the game</p>
          <p className="text-sm text-ink-soft">
            {OUTFIT_LABELS[garden.outfit]} outfit, {garden.beard ? 'with a beard' : 'clean-shaven'}
          </p>
        </div>
      </div>
    </div>
  )
}
