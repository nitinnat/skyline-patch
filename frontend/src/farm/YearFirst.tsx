import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type ReactNode, useEffect, useRef } from 'react'
import { api } from '../api/client'
import { keys, useFirsts } from '../api/queries'
import type { DueFirst } from '../api/types'
import { FruitIcon, SnowIcon, StageIcon } from '../components/icons'
import { previewSeason } from '../world/season'
import { bridge } from './bridge'
import type { Moment } from './rewards'
import { WorldLabel } from './WorldLabel'

// Late enough for the flourish to have filled the air over the yards.
const SNAP_MS = 1400

const capital = (word: string) => word[0].toUpperCase() + word.slice(1)

export function firstLine({ kind, on, name }: DueFirst) {
  if (kind === 'frost' || kind === 'snow') return `First ${kind} of the season`
  return `First ${kind} of ${on.slice(0, 4)}${name ? `: ${capital(name)}` : ''}`
}

const ICONS: Record<DueFirst['kind'], ReactNode> = {
  frost: <SnowIcon size={16} />,
  snow: <SnowIcon size={16} />,
  flower: <StageIcon stage="blooming" size={16} />,
  harvest: <FruitIcon size={16} />,
}

// Once the farm is showing, each recent first of the year the server lists is marked, and only once the server has
// remembered it does its moment join the reward queue, so it never plays twice on any device. A previewed season is
// not the garden's, so it marks nothing.
export function useYearFirsts(ready: boolean, add: (moment: Moment) => void) {
  const client = useQueryClient()
  const due = useFirsts().data?.due
  const asked = useRef(new Set<string>())
  const { mutate } = useMutation({
    mutationFn: (first: DueFirst) => api.markFirstSeen(first).then(() => first),
    onSuccess: (first) => add({ kind: 'first', first }),
    onError: (error, first) => console.error(`[year_first] ${first.kind}-${first.year} was not marked`, error),
    onSettled: () => client.invalidateQueries({ queryKey: keys.firsts }),
  })
  useEffect(() => {
    if (!ready || !due || previewSeason()) return
    for (const first of due) {
      const key = `${first.kind}-${first.year}`
      if (asked.current.has(key)) continue
      asked.current.add(key)
      mutate(first)
    }
  }, [ready, due, mutate])
}

// The first's flourish plays over the yards and its name floats over the cottage; once the air is full, a framed
// picture of the whole farm goes to the Album.
export function YearFirstMoment({
  first,
  onSnap,
  onDone,
}: {
  first: DueFirst
  onSnap: (shot: HTMLCanvasElement, caption: string) => void
  onDone: () => void
}) {
  const caption = firstLine(first)
  useEffect(() => {
    const timer = setTimeout(
      () =>
        bridge.emit('snap-postcard', (shot) => {
          if (shot) onSnap(shot, caption)
        }),
      SNAP_MS,
    )
    return () => clearTimeout(timer)
  }, [caption, onSnap])
  return (
    <WorldLabel follow="home-at" icon={ICONS[first.kind]} detail="A postcard for your Album" onDone={onDone}>
      {caption}
    </WorldLabel>
  )
}
