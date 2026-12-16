import { useEffect, useState } from 'react'
import type { Garden } from '../api/types'
import { CloseIcon } from '../components/icons'
import { Button, IconButton } from '../components/ui'

const PLACEHOLDER = { latitude: 40, longitude: -100 }
const PROMPT = "Set your garden's location so the weather and seasons match your balconies"
const KEY = 'garden.location-asked'

export const placeholderLocation = (latitude: number, longitude: number) =>
  latitude === PLACEHOLDER.latitude && longitude === PLACEHOLDER.longitude

export const gardenPlace = (garden: Garden) =>
  placeholderLocation(garden.latitude, garden.longitude) ? null : garden.place_name

// Storage that is blocked asks on every visit.
const flag = (storage: () => Storage, key: string) => ({
  get() {
    try {
      return storage().getItem(key) !== null
    } catch {
      return false
    }
  },
  set() {
    try {
      storage().setItem(key, '1')
    } catch {
      return
    }
  },
})
const asked = flag(() => window.sessionStorage, KEY)
const dismissed = flag(() => window.localStorage, 'garden.location-dismissed')

// The card asks once per browser session until it is dismissed; after that the location lives in the weather sheet.
export function useLocationAsk() {
  const [asking, setAsking] = useState(() => !asked.get() && !dismissed.get())
  useEffect(asked.set, [])
  return {
    asking,
    dismiss: () => {
      dismissed.set()
      setAsking(false)
    },
  }
}

export function LocationPrompt({ onSet, onDismiss }: { onSet: () => void; onDismiss: () => void }) {
  return (
    <div className="glass pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-[1.25rem] p-2.5 pl-4">
      <p className="flex-1 text-sm font-bold">{PROMPT}</p>
      <Button size="sm" look="primary" onClick={onSet}>
        Set location
      </Button>
      <IconButton label="Dismiss" look="ghost" onClick={onDismiss}>
        <CloseIcon size={18} />
      </IconButton>
    </div>
  )
}
