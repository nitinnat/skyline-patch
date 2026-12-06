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
const session = {
  asked() {
    try {
      return window.sessionStorage.getItem(KEY) !== null
    } catch {
      return false
    }
  },
  remember() {
    try {
      window.sessionStorage.setItem(KEY, '1')
    } catch {
      return
    }
  },
}

// The card asks once per browser session; after that the location lives in the weather sheet.
export function useLocationAsk() {
  const [asking, setAsking] = useState(() => !session.asked())
  useEffect(session.remember, [])
  return { asking, dismiss: () => setAsking(false) }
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
