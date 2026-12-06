import { useState } from 'react'
import { api } from '../api/client'
import type { Garden, Place } from '../api/types'
import { type Cover, Sheet } from '../components/Sheet'
import { Button, ErrorText } from '../components/ui'
import { LocationEditor, placeFields } from '../setup/GardenDetails'
import { useGardenMutation } from '../setup/useGardenMutation'

export function LocationSheet({
  garden,
  onSaved,
  onClose,
  onCover,
}: {
  garden: Garden
  onSaved: () => void
  onClose: () => void
  onCover?: (cover: Cover) => void
}) {
  const [place, setPlace] = useState<Place>()
  const save = useGardenMutation(api.updateGarden)
  return (
    <Sheet title="Set your location" fit onClose={onClose} onCover={onCover}>
      <form
        aria-label="Garden location"
        className="grid gap-4"
        onSubmit={(event) => {
          event.preventDefault()
          if (place) save.mutate(placeFields(place), { onSuccess: onSaved })
        }}
      >
        <LocationEditor garden={garden} place={place} onPick={setPlace} />
        <Button type="submit" look="primary" size="lg" disabled={!place || save.isPending}>
          {save.isPending ? 'Saving...' : 'Save'}
        </Button>
        <ErrorText error={save.error} />
      </form>
    </Sheet>
  )
}
