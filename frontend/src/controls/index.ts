import { useEffect, useSyncExternalStore } from 'react'
import { actionOf, createBindings } from './bindings'

export const keyBindings = createBindings(() => window.localStorage)

export const useKeyBindings = () => useSyncExternalStore(keyBindings.subscribe, keyBindings.get)

export const actionFor = ({ key }: KeyboardEvent) => actionOf(keyBindings.get(), key)

const FIELDS = 'input, textarea, select, [contenteditable]'

// Esc closes a sheet by itself; a key bound to Close does the same, unless it is typed into a field.
export function useBackKey(on: boolean, back: () => void) {
  useEffect(() => {
    if (!on) return
    const key = (event: KeyboardEvent) => {
      if (
        event.key === 'Escape' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        actionFor(event) !== 'back' ||
        (event.target instanceof Element && event.target.closest(FIELDS))
      )
        return
      event.preventDefault()
      back()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [on, back])
}
