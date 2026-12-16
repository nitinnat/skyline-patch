import { useSyncExternalStore } from 'react'
import { api } from '../api/client'
import type { Tally, VisitorCount } from '../api/types'
import { bridge } from './bridge'

export const COUNT_MS = 10 * 60 * 1000

// A quiet count: for ten real minutes every visitor he walks up to is tallied. Ending it early, or the page closing,
// keeps what was counted, because each visitor is saved as it is counted.
export type QuietCount =
  | { mode: 'idle' }
  | { mode: 'counting'; id: number; startedAt: number; tally: Tally }
  | { mode: 'kept'; tally: Tally; saved: Promise<unknown> }

let count: QuietCount = { mode: 'idle' }
let ending: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()

const set = (next: QuietCount) => {
  count = next
  for (const listener of listeners) listener()
}

// Each save sends the whole tally, so one that fails is made good by the next.
const save = (id: number, tally: Tally) => api.keepCount(id, tally).catch(() => undefined)

export function beginCount({ id }: VisitorCount, now = Date.now()) {
  clearTimeout(ending)
  set({ mode: 'counting', id, startedAt: now, tally: {} })
  ending = setTimeout(endCount, COUNT_MS)
  bridge.emit('count-began', null)
}

export function endCount() {
  if (count.mode !== 'counting') return
  clearTimeout(ending)
  set({ mode: 'kept', tally: count.tally, saved: save(count.id, count.tally) })
}

export function settleCount() {
  if (count.mode === 'kept') set({ mode: 'idle' })
}

bridge.on('visitor-near', (key) => {
  if (count.mode !== 'counting') return
  set({ ...count, tally: { ...count.tally, [key]: (count.tally[key] ?? 0) + 1 } })
  void save(count.id, count.tally)
})

export const tallied = (tally: Tally) => Object.values(tally).reduce((sum, met) => sum + met, 0)

export const useQuietCount = () =>
  useSyncExternalStore(
    (change) => {
      listeners.add(change)
      return () => listeners.delete(change)
    },
    () => count,
  )
