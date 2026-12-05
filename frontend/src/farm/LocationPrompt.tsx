import { useState } from 'react'
import { useNavigate } from 'react-router'
import { CloseIcon } from '../components/icons'
import { Button, IconButton } from '../components/ui'

const PLACEHOLDER = { latitude: 40, longitude: -100 }
const PROMPT = "Set your garden's location so the weather and seasons match your balconies"

export function LocationPrompt({ latitude, longitude }: { latitude: number; longitude: number }) {
  const [dismissed, setDismissed] = useState(false)
  const navigate = useNavigate()
  if (dismissed || latitude !== PLACEHOLDER.latitude || longitude !== PLACEHOLDER.longitude) return null
  return (
    <div className="glass pointer-events-auto flex w-full max-w-xl items-center gap-3 rounded-[1.25rem] p-2.5 pl-4">
      <p className="flex-1 text-sm font-bold">{PROMPT}</p>
      <Button size="sm" look="primary" onClick={() => navigate('/setup', { state: { locate: true } })}>
        Set location
      </Button>
      <IconButton label="Dismiss" look="ghost" onClick={() => setDismissed(true)}>
        <CloseIcon size={18} />
      </IconButton>
    </div>
  )
}
