import { useEffect, useState } from 'react'
import type { PantryJar } from '../api/types'
import { usePantry } from '../api/queries'
import { FruitIcon } from '../components/icons'
import { bridge } from '../farm/bridge'
import { WorldLabel } from '../farm/WorldLabel'
import { setPantry } from './pantry'

const madeOn = (day: string) => `Made ${new Date(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`

// Hands the pantry to the rooms that shelve it, and names a jar tapped on the shelves just above it.
export function PantryJars() {
  const { data } = usePantry()
  const [named, setNamed] = useState<PantryJar | null>(null)
  useEffect(() => {
    if (data) setPantry(data)
  }, [data])
  useEffect(() => bridge.on('jar-picked', setNamed), [])
  return named ? (
    <WorldLabel key={named.id} follow="jar-at" icon={<FruitIcon size={16} />} detail={named.made_real ? `${madeOn(named.made_on)}, made for real too` : madeOn(named.made_on)} onDone={() => setNamed(null)}>
      {named.name}
    </WorldLabel>
  ) : null
}
