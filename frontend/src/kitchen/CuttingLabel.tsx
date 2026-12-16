import { useEffect, useState } from 'react'
import type { PropagationLog } from '../api/types'
import { LeafIcon } from '../components/icons'
import { bridge } from '../farm/bridge'
import { WorldLabel } from '../farm/WorldLabel'
import { onDay } from '../garden/Journal'

// Names a rooting jar tapped on the kitchen sill just above it: whose cutting, and the day it was taken.
export function CuttingLabel() {
  const [named, setNamed] = useState<PropagationLog | null>(null)
  useEffect(() => bridge.on('cutting-picked', setNamed), [])
  return named ? (
    <WorldLabel
      key={named.log_id}
      follow="jar-at"
      icon={<LeafIcon size={16} />}
      detail={`Taken ${onDay(named.on, { month: 'short', day: 'numeric' })}, rooting`}
      onDone={() => setNamed(null)}
    >
      {`${named.plant.name} cutting`}
    </WorldLabel>
  ) : null
}
