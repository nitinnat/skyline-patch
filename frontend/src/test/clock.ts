import { act } from '@testing-library/react'
import { vi } from 'vitest'

// Fake timers that also run with real time, so requests and React's own scheduling carry on as usual, while a test
// jumps the clock over the app's waits instead of sleeping through them.
export const fakeClock = () => vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 5 })

// Runs the clock on by `ms` in short steps, each in its own act, so React renders and runs its effects between the
// timers that fire, as it would in real time.
export async function pass(ms: number, step = 50) {
  for (let left = ms; left > 0; left -= step) await act(() => vi.advanceTimersByTimeAsync(Math.min(step, left)))
}

// Runs the clock on a step at a time, up to `within` ms, until `find` sees what it is waiting for, and fails with what
// `find` last threw.
export async function settled<T>(find: () => T, within = 10_000, step = 250): Promise<T> {
  for (let waited = step; ; waited += step) {
    await pass(step)
    try {
      return find()
    } catch (error) {
      if (waited >= within) throw error
    }
  }
}
